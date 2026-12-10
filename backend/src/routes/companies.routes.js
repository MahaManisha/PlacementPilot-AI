import express from 'express';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { pdfUpload } from '../middleware/upload.js';
import { AppError } from '../middleware/errorHandler.js';
import { criteriaUpdateSchema } from '../validators/schemas.js';
import { extractTextFromPdfBuffer } from '../services/pdf.service.js';
import { extractCriteriaWithGemini } from '../services/gemini.service.js';
import { logAudit } from '../services/audit.service.js';
import { executeAutonomousWorkflow } from '../services/workflow.service.js';
import { parseObjectId } from '../utils/objectId.js';

const router = express.Router();
router.use(requireAuth);

function formatCriteria(c) {
  if (!c) return null;
  const parseArr = (val) => {
    if (!val) return null;
    try {
      return JSON.parse(val);
    } catch {
      return null;
    }
  };

  return {
    ...c,
    eligibleDepartments: parseArr(c.eligibleDepartments),
    requiredSkills: parseArr(c.requiredSkills),
    rawAiOutput: c.rawAiOutput ? JSON.parse(c.rawAiOutput) : null,
  };
}

function formatCompany(company) {
  return {
    ...company,
    criteria: formatCriteria(company.criteria),
  };
}

router.get('/', async (_req, res, next) => {
  try {
    const companies = await prisma.company.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        criteria: true,
        executions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    res.json({
      companies: companies.map((c) => ({
        ...formatCompany(c),
        latestExecution: c.executions[0] || null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/ai-config', async (_req, res) => {
  res.json({
    geminiConfigured: Boolean(env.geminiApiKey),
    defaultModel: env.geminiModel,
    defaultWorkflowMode: env.workflowMode,
  });
});

/**
 * One-click autonomous placement workflow:
 * Creates company, persists WorkflowRun, and executes Gemini -> Validation -> Analysis -> Sheet Export.
 */
router.post('/auto-process', pdfUpload.single('pdf'), async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const jobRole = String(req.body?.jobRole || '').trim();
    const pastedText = String(req.body?.rawRequirementsText || '').trim();
    const requestedMode = String(req.body?.workflowMode || env.workflowMode || 'AUTOMATIC_MODE').trim();
    const mode = requestedMode === 'MANUAL_APPROVAL_MODE' ? 'MANUAL_APPROVAL_MODE' : 'AUTOMATIC_MODE';
    const modelOverride = req.body?.model ? String(req.body.model).trim() : undefined;

    if (!name) throw new AppError('Company name is required.', 400);
    if (!jobRole) throw new AppError('Job role is required.', 400);

    let pdfText = '';
    let pdfFileName = null;
    if (req.file) {
      const parsed = await extractTextFromPdfBuffer(req.file.buffer);
      pdfText = parsed.text;
      pdfFileName = req.file.originalname;
    }

    const combinedText = [pastedText, pdfText].filter(Boolean).join('\n\n--- PDF Document Content ---\n\n');
    if (!combinedText) {
      throw new AppError(
        'Please paste recruitment requirements or upload a text-based PDF document.',
        400
      );
    }

    const sourceType =
      pastedText && pdfText ? 'TEXT_AND_PDF' : pdfText ? 'PDF' : 'TEXT';

    const company = await prisma.company.create({
      data: {
        name,
        jobRole,
        rawRequirementsText: combinedText,
        sourceType,
        pdfFileName,
        createdById: req.officer.id,
      },
    });

    const workflowRun = await prisma.workflowRun.create({
      data: {
        companyId: company.id,
        officerId: req.officer.id,
        mode,
        currentStage: 'SUBMITTING',
        completedStages: JSON.stringify(['SUBMITTING']),
      },
    });

    await logAudit({
      officerId: req.officer.id,
      action: 'COMPANY_CREATED',
      entityType: 'Company',
      entityId: company.id,
      details: { name, jobRole, sourceType, pdfFileName, workflowRunId: workflowRun.id, mode },
    });

    // Fire-and-forget async orchestration; client polls GET /api/analysis/workflow/:id
    executeAutonomousWorkflow(workflowRun.id, { modelOverride }).catch((err) => {
      console.error('Background workflow error:', err.message);
    });

    res.status(202).json({
      company,
      workflowRun: {
        ...workflowRun,
        completedStages: ['SUBMITTING'],
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/auto-rerun', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'company ID');

    const company = await prisma.company.findUnique({
      where: { id },
      include: { criteria: true },
    });

    if (!company) {
      throw new AppError('Company not found.', 404);
    }

    if (!company.criteria || !company.criteria.isApproved) {
      throw new AppError(
        'Criteria must be extracted and approved before running automatic analysis.',
        400
      );
    }

    const initialCompleted = ['SUBMITTING', 'EXTRACTING_CRITERIA', 'VALIDATING_CRITERIA'];

    const workflowRun = await prisma.workflowRun.create({
      data: {
        companyId: company.id,
        officerId: req.officer.id,
        mode: 'AUTOMATIC_MODE',
        currentStage: 'EVALUATING_STUDENTS',
        completedStages: JSON.stringify(initialCompleted),
      },
    });

    await logAudit({
      officerId: req.officer.id,
      action: 'AUTOMATIC_RERUN_STARTED',
      entityType: 'Company',
      entityId: company.id,
      details: {
        companyName: company.name,
        jobRole: company.jobRole,
        criteriaId: company.criteria.id,
        workflowRunId: workflowRun.id,
      },
    });

    executeAutonomousWorkflow(workflowRun.id).catch((err) => {
      console.error('Background rerun workflow error:', err.message);
    });

    res.status(202).json({
      company,
      workflowRun: {
        ...workflowRun,
        completedStages: initialCompleted,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'company ID');

    const company = await prisma.company.findUnique({
      where: { id },
      include: {
        criteria: true,
        executions: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
      },
    });

    if (!company) throw new AppError('Company not found.', 404);
    res.json({ company: formatCompany(company) });
  } catch (err) {
    next(err);
  }
});

/**
 * Creates a company drive from pasted text and/or an uploaded text-based PDF.
 */
router.post('/', pdfUpload.single('pdf'), async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const jobRole = String(req.body?.jobRole || '').trim();
    const pastedText = String(req.body?.rawRequirementsText || '').trim();

    if (!name) throw new AppError('Company name is required.', 400);
    if (!jobRole) throw new AppError('Job role is required.', 400);

    let pdfText = '';
    let pdfFileName = null;
    if (req.file) {
      const parsed = await extractTextFromPdfBuffer(req.file.buffer);
      pdfText = parsed.text;
      pdfFileName = req.file.originalname;
    }

    const combinedText = [pastedText, pdfText].filter(Boolean).join('\n\n--- PDF Document Content ---\n\n');
    if (!combinedText) {
      throw new AppError(
        'Please paste recruitment requirements or upload a text-based PDF document.',
        400
      );
    }

    const sourceType =
      pastedText && pdfText ? 'TEXT_AND_PDF' : pdfText ? 'PDF' : 'TEXT';

    const company = await prisma.company.create({
      data: {
        name,
        jobRole,
        rawRequirementsText: combinedText,
        sourceType,
        pdfFileName,
        createdById: req.officer.id,
      },
      include: { criteria: true },
    });

    await logAudit({
      officerId: req.officer.id,
      action: 'COMPANY_CREATED',
      entityType: 'Company',
      entityId: company.id,
      details: { name, jobRole, sourceType, pdfFileName },
    });

    res.status(201).json({ company: formatCompany(company) });
  } catch (err) {
    next(err);
  }
});

/**
 * Triggers Gemini AI extraction for a company's recruitment requirements.
 */
router.post('/:id/extract', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'company ID');

    const company = await prisma.company.findUnique({ where: { id } });
    if (!company) throw new AppError('Company not found.', 404);

    const modelOverride = req.body?.model ? String(req.body.model).trim() : undefined;

    const extracted = await extractCriteriaWithGemini({
      companyName: company.name,
      rawRequirementsText: company.rawRequirementsText,
      modelOverride,
    });

    const n = extracted.normalized;
    const criteria = await prisma.eligibilityCriteria.upsert({
      where: { companyId: company.id },
      update: {
        minimumTenthPercentage: n.minimumTenthPercentage,
        minimumTwelfthPercentage: n.minimumTwelfthPercentage,
        minimumDiplomaPercentage: n.minimumDiplomaPercentage,
        minimumCgpa: n.minimumCgpa,
        eligibleDepartments: n.eligibleDepartments ? JSON.stringify(n.eligibleDepartments) : null,
        allowActiveArrears: n.allowActiveArrears,
        maxBacklogHistory: n.maxBacklogHistory,
        requiredSkills: n.requiredSkills ? JSON.stringify(n.requiredSkills) : null,
        rawAiOutput: JSON.stringify(extracted.rawOutput),
        extractionModel: extracted.model,
        extractionStatus: 'EXTRACTED',
        isApproved: false,
        approvedAt: null,
      },
      create: {
        companyId: company.id,
        minimumTenthPercentage: n.minimumTenthPercentage,
        minimumTwelfthPercentage: n.minimumTwelfthPercentage,
        minimumDiplomaPercentage: n.minimumDiplomaPercentage,
        minimumCgpa: n.minimumCgpa,
        eligibleDepartments: n.eligibleDepartments ? JSON.stringify(n.eligibleDepartments) : null,
        allowActiveArrears: n.allowActiveArrears,
        maxBacklogHistory: n.maxBacklogHistory,
        requiredSkills: n.requiredSkills ? JSON.stringify(n.requiredSkills) : null,
        rawAiOutput: JSON.stringify(extracted.rawOutput),
        extractionModel: extracted.model,
        extractionStatus: 'EXTRACTED',
        isApproved: false,
      },
    });

    await logAudit({
      officerId: req.officer.id,
      action: 'CRITERIA_EXTRACTED_AI',
      entityType: 'EligibilityCriteria',
      entityId: criteria.id,
      details: {
        companyId: company.id,
        companyName: company.name,
        model: extracted.model,
        extracted: extracted.rawOutput,
      },
    });

    res.json({
      criteria: formatCriteria(criteria),
      aiOutput: extracted.rawOutput,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Allows the placement officer to manually create, edit, or approve criteria.
 */
router.put('/:id/criteria', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'company ID');

    const company = await prisma.company.findUnique({
      where: { id },
      include: { criteria: true },
    });
    if (!company) throw new AppError('Company not found.', 404);

    const data = criteriaUpdateSchema.parse(req.body);
    const eligibleDepts =
      data.eligibleDepartments && data.eligibleDepartments.length > 0
        ? JSON.stringify(data.eligibleDepartments.map((d) => d.toUpperCase()))
        : null;
    const reqSkills =
      data.requiredSkills && data.requiredSkills.length > 0
        ? JSON.stringify(data.requiredSkills)
        : null;

    const isApproved = data.isApproved ?? false;
    const criteria = await prisma.eligibilityCriteria.upsert({
      where: { companyId: company.id },
      update: {
        minimumTenthPercentage: data.minimumTenthPercentage ?? null,
        minimumTwelfthPercentage: data.minimumTwelfthPercentage ?? null,
        minimumDiplomaPercentage: data.minimumDiplomaPercentage ?? null,
        minimumCgpa: data.minimumCgpa ?? null,
        eligibleDepartments: eligibleDepts,
        allowActiveArrears: data.allowActiveArrears ?? null,
        maxBacklogHistory: data.maxBacklogHistory ?? null,
        requiredSkills: reqSkills,
        extractionStatus: company.criteria?.extractionStatus || 'MANUAL',
        isApproved,
        approvedAt: isApproved ? new Date() : null,
      },
      create: {
        companyId: company.id,
        minimumTenthPercentage: data.minimumTenthPercentage ?? null,
        minimumTwelfthPercentage: data.minimumTwelfthPercentage ?? null,
        minimumDiplomaPercentage: data.minimumDiplomaPercentage ?? null,
        minimumCgpa: data.minimumCgpa ?? null,
        eligibleDepartments: eligibleDepts,
        allowActiveArrears: data.allowActiveArrears ?? null,
        maxBacklogHistory: data.maxBacklogHistory ?? null,
        requiredSkills: reqSkills,
        extractionStatus: 'MANUAL',
        isApproved,
        approvedAt: isApproved ? new Date() : null,
      },
    });

    await logAudit({
      officerId: req.officer.id,
      action: isApproved ? 'CRITERIA_APPROVED' : 'CRITERIA_UPDATED',
      entityType: 'EligibilityCriteria',
      entityId: criteria.id,
      details: {
        companyId: company.id,
        companyName: company.name,
        isApproved,
      },
    });

    res.json({ criteria: formatCriteria(criteria) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'company ID');

    const company = await prisma.company.findUnique({ where: { id } });
    if (!company) throw new AppError('Company not found.', 404);

    await prisma.company.delete({ where: { id } });

    await logAudit({
      officerId: req.officer.id,
      action: 'COMPANY_DELETED',
      entityType: 'Company',
      entityId: id,
      details: { name: company.name },
    });

    res.json({ message: 'Company drive deleted.' });
  } catch (err) {
    next(err);
  }
});

export default router;
