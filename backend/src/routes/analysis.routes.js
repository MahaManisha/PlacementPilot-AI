import express from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { evaluateStudentEligibility } from '../services/eligibility.service.js';
import { exportAnalysisToGoogleSheet } from '../services/sheets.service.js';
import { logAudit } from '../services/audit.service.js';
import { executeAutonomousWorkflow } from '../services/workflow.service.js';
import { isValidObjectId, parseObjectId } from '../utils/objectId.js';

const router = express.Router();
router.use(requireAuth);

function formatExecution(ex) {
  return {
    ...ex,
    criteria: ex.criteria
      ? {
          ...ex.criteria,
          eligibleDepartments: ex.criteria.eligibleDepartments
            ? JSON.parse(ex.criteria.eligibleDepartments)
            : null,
          requiredSkills: ex.criteria.requiredSkills
            ? JSON.parse(ex.criteria.requiredSkills)
            : null,
        }
      : undefined,
  };
}

router.get('/workflow/:id', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'workflow run ID');
    const run = await prisma.workflowRun.findUnique({ where: { id } });
    if (!run) throw new AppError('Workflow run not found.', 404);

    let completedStages = [];
    try {
      completedStages = JSON.parse(run.completedStages || '[]');
    } catch {
      completedStages = [];
    }

    res.json({
      workflowRun: {
        ...run,
        completedStages,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/workflow/:id/retry', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'workflow run ID');
    const run = await prisma.workflowRun.findUnique({ where: { id } });
    if (!run) throw new AppError('Workflow run not found.', 404);

    executeAutonomousWorkflow(run.id).catch((err) => {
      console.error('Workflow retry error:', err.message);
    });

    res.status(202).json({ message: 'Retrying workflow from last incomplete stage.', workflowRunId: run.id });
  } catch (err) {
    next(err);
  }
});

/**
 * List execution history (newest first).
 */
router.get('/executions', async (req, res, next) => {
  try {
    const companyId = req.query.companyId ? String(req.query.companyId).trim() : undefined;
    const where = companyId && isValidObjectId(companyId) ? { companyId } : {};

    const executions = await prisma.analysisExecution.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        company: { select: { id: true, name: true, jobRole: true, sourceType: true } },
        criteria: true,
        officer: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true, email: true } },
      },
    });

    res.json({ executions: executions.map(formatExecution) });
  } catch (err) {
    next(err);
  }
});

/**
 * Get full execution details + categorized results.
 */
router.get('/executions/:id', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'execution ID');

    const execution = await prisma.analysisExecution.findUnique({
      where: { id },
      include: {
        company: true,
        criteria: true,
        officer: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true, email: true } },
        results: {
          include: { student: true },
        },
      },
    });

    if (!execution) throw new AppError('Analysis execution not found.', 404);

    const sortedResults = [...execution.results].sort((a, b) =>
      (a.student?.registerNumber || '').localeCompare(b.student?.registerNumber || '')
    );

    const formattedResults = sortedResults.map((r) => {
      let reasons = [];
      let skills = [];
      try {
        reasons = JSON.parse(r.reasons || '[]');
      } catch {
        reasons = [];
      }
      try {
        skills = JSON.parse(r.student.skills || '[]');
      } catch {
        skills = [];
      }

      return {
        id: r.id,
        status: r.status,
        reasons,
        explanation: r.explanation,
        evaluatedAt: r.evaluatedAt,
        student: {
          ...r.student,
          skills,
        },
      };
    });

    res.json({
      execution: formatExecution({ ...execution, results: undefined }),
      results: formattedResults,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Runs deterministic eligibility analysis for a company against all master student records.
 */
router.post('/run/:companyId', async (req, res, next) => {
  try {
    const companyId = parseObjectId(req.params.companyId, 'company ID');

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      include: { criteria: true },
    });

    if (!company) throw new AppError('Company not found.', 404);
    if (!company.criteria) {
      throw new AppError(
        'No eligibility criteria found for this company. Extract or define criteria first.',
        400
      );
    }

    if (!company.criteria.isApproved) {
      throw new AppError(
        'Placement officer must review and approve the extracted criteria before running analysis.',
        400
      );
    }

    const students = await prisma.student.findMany({
      orderBy: { registerNumber: 'asc' },
    });

    if (students.length === 0) {
      throw new AppError('No student records exist in the master database.', 400);
    }

    const execution = await prisma.analysisExecution.create({
      data: {
        companyId: company.id,
        criteriaId: company.criteria.id,
        officerId: req.officer.id,
        status: 'RUNNING',
        totalProcessed: students.length,
      },
    });

    try {
      let eligibleCount = 0;
      let ineligibleCount = 0;
      let manualVerificationCount = 0;

      const resultRows = students.map((student) => {
        const evaluation = evaluateStudentEligibility(student, company.criteria);
        if (evaluation.status === 'ELIGIBLE') eligibleCount += 1;
        else if (evaluation.status === 'INELIGIBLE') ineligibleCount += 1;
        else manualVerificationCount += 1;

        return {
          executionId: execution.id,
          studentId: student.id,
          status: evaluation.status,
          reasons: JSON.stringify(evaluation.reasons),
          explanation: evaluation.explanation,
        };
      });

      await prisma.$transaction([
        prisma.eligibilityResult.createMany({ data: resultRows }),
        prisma.analysisExecution.update({
          where: { id: execution.id },
          data: {
            status: 'AWAITING_APPROVAL',
            totalProcessed: students.length,
            eligibleCount,
            ineligibleCount,
            manualVerificationCount,
            completedAt: new Date(),
          },
        }),
      ]);

      const completed = await prisma.analysisExecution.findUnique({
        where: { id: execution.id },
        include: {
          company: { select: { id: true, name: true, jobRole: true } },
          criteria: true,
        },
      });

      await logAudit({
        officerId: req.officer.id,
        action: 'ANALYSIS_EXECUTED',
        entityType: 'AnalysisExecution',
        entityId: execution.id,
        details: {
          companyId: company.id,
          companyName: company.name,
          totalProcessed: students.length,
          eligibleCount,
          ineligibleCount,
          manualVerificationCount,
        },
      });

      res.status(201).json({ execution: formatExecution(completed) });
    } catch (innerErr) {
      await prisma.analysisExecution.update({
        where: { id: execution.id },
        data: {
          status: 'FAILED',
          errorMessage: innerErr.message,
          completedAt: new Date(),
        },
      });
      throw innerErr;
    }
  } catch (err) {
    next(err);
  }
});

/**
 * Placement officer approves analysis results before sharing/exporting.
 */
router.post('/executions/:id/approve', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'execution ID');

    const existing = await prisma.analysisExecution.findUnique({
      where: { id },
      include: { company: true },
    });
    if (!existing) throw new AppError('Analysis execution not found.', 404);
    if (existing.status === 'FAILED' || existing.status === 'RUNNING') {
      throw new AppError('Only completed analysis executions can be approved.', 400);
    }

    const updated = await prisma.analysisExecution.update({
      where: { id },
      data: {
        officerApproved: true,
        approvedById: req.officer.id,
        approvedAt: new Date(),
        status: existing.generatedSheetUrl ? 'SHEET_GENERATED' : 'APPROVED',
      },
      include: {
        company: { select: { id: true, name: true, jobRole: true } },
        approvedBy: { select: { id: true, name: true, email: true } },
      },
    });

    await logAudit({
      officerId: req.officer.id,
      action: 'RESULTS_APPROVED',
      entityType: 'AnalysisExecution',
      entityId: id,
      details: {
        companyName: existing.company.name,
        eligibleCount: existing.eligibleCount,
      },
    });

    res.json({ execution: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * Generates a new 3-tab Google Sheet for an approved execution.
 */
router.post('/executions/:id/export-sheet', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'execution ID');

    const result = await exportAnalysisToGoogleSheet({
      executionId: id,
      officerId: req.officer.id,
      force: Boolean(req.body?.force),
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
