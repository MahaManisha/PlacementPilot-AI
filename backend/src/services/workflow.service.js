import { prisma } from '../config/prisma.js';
import { extractCriteriaWithGemini } from './gemini.service.js';
import { evaluateStudentEligibility } from './eligibility.service.js';
import { exportAnalysisToGoogleSheet, verifyExportedSheetTabs } from './sheets.service.js';
import { logAudit } from './audit.service.js';

function parseCompleted(raw) {
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function advanceStage(workflowRunId, currentStage, completedStageToAdd = null, extra = {}) {
  const existing = await prisma.workflowRun.findUnique({ where: { id: workflowRunId } });
  const completed = parseCompleted(existing?.completedStages);
  if (completedStageToAdd && !completed.includes(completedStageToAdd)) {
    completed.push(completedStageToAdd);
  }
  return prisma.workflowRun.update({
    where: { id: workflowRunId },
    data: {
      currentStage,
      completedStages: JSON.stringify(completed),
      failedStage: null,
      errorMessage: null,
      ...extra,
    },
  });
}

function hasAnySpecifiedCriterion(c) {
  if (!c) return false;
  const depts = c.eligibleDepartments ? JSON.parse(c.eligibleDepartments) : null;
  const skills = c.requiredSkills ? JSON.parse(c.requiredSkills) : null;
  return (
    c.minimumTenthPercentage !== null ||
    c.minimumTwelfthPercentage !== null ||
    c.minimumDiplomaPercentage !== null ||
    c.minimumCgpa !== null ||
    (Array.isArray(depts) && depts.length > 0) ||
    c.allowActiveArrears !== null ||
    c.maxBacklogHistory !== null ||
    (Array.isArray(skills) && skills.length > 0)
  );
}

/**
 * Executes the autonomous placement pipeline for a WorkflowRun, persisting each stage in MongoDB.
 * Safe to retry: skips stages whose artifacts already exist.
 */
export async function executeAutonomousWorkflow(workflowRunId, { modelOverride } = {}) {
  let activeStage = 'EXTRACTING_CRITERIA';

  try {
    const run = await prisma.workflowRun.findUnique({ where: { id: workflowRunId } });
    if (!run) return null;

    const company = await prisma.company.findUnique({
      where: { id: run.companyId },
      include: { criteria: true },
    });
    if (!company) throw new Error('Company record not found.');

    // Stage 1: Gemini Criteria Extraction (idempotent: skip if criteria already extracted)
    activeStage = 'EXTRACTING_CRITERIA';
    await advanceStage(workflowRunId, 'EXTRACTING_CRITERIA', 'SUBMITTING');

    let criteria = company.criteria;
    if (!criteria) {
      const extracted = await extractCriteriaWithGemini({
        companyName: company.name,
        rawRequirementsText: company.rawRequirementsText,
        modelOverride,
      });
      const n = extracted.normalized;
      criteria = await prisma.eligibilityCriteria.create({
        data: {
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
        officerId: run.officerId,
        action: 'CRITERIA_EXTRACTED_AI',
        entityType: 'EligibilityCriteria',
        entityId: criteria.id,
        details: {
          workflowRunId,
          mode: run.mode,
          companyId: company.id,
          companyName: company.name,
          model: extracted.model,
        },
      });
    }

    // Stage 2: Validate Extracted Criteria
    activeStage = 'VALIDATING_CRITERIA';
    await advanceStage(workflowRunId, 'VALIDATING_CRITERIA', 'EXTRACTING_CRITERIA');

    if (!hasAnySpecifiedCriterion(criteria)) {
      await prisma.workflowRun.update({
        where: { id: workflowRunId },
        data: {
          currentStage: 'NEEDS_CLARIFICATION',
          failedStage: 'VALIDATING_CRITERIA',
          errorMessage:
            'No explicit eligibility criteria were found in the submitted requirements. Please review and specify criteria manually.',
        },
      });
      return await prisma.workflowRun.findUnique({ where: { id: workflowRunId } });
    }

    // Stage 3: Deterministic Eligibility Evaluation
    activeStage = 'EVALUATING_STUDENTS';
    await advanceStage(workflowRunId, 'EVALUATING_STUDENTS', 'VALIDATING_CRITERIA');

    let executionId = run.executionId;
    if (!executionId) {
      const isAuto = run.mode === 'AUTOMATIC_MODE';

      if (isAuto && !criteria.isApproved) {
        criteria = await prisma.eligibilityCriteria.update({
          where: { id: criteria.id },
          data: { isApproved: true, approvedAt: new Date() },
        });
        await logAudit({
          officerId: run.officerId,
          action: 'AUTOMATIC_WORKFLOW_AUTHORIZED',
          entityType: 'WorkflowRun',
          entityId: workflowRunId,
          details: {
            mode: run.mode,
            companyId: company.id,
            companyName: company.name,
            criteriaId: criteria.id,
          },
        });
      }

      const students = await prisma.student.findMany({ orderBy: { registerNumber: 'asc' } });
      if (students.length === 0) {
        throw new Error('No student records exist in MongoDB Atlas.');
      }

      let eligibleCount = 0;
      let ineligibleCount = 0;
      let manualVerificationCount = 0;

      const evaluatedRows = students.map((student) => {
        const evaluation = evaluateStudentEligibility(student, criteria);
        if (evaluation.status === 'ELIGIBLE') eligibleCount += 1;
        else if (evaluation.status === 'INELIGIBLE') ineligibleCount += 1;
        else manualVerificationCount += 1;

        return {
          studentId: student.id,
          status: evaluation.status,
          reasons: JSON.stringify(evaluation.reasons),
          explanation: evaluation.explanation,
        };
      });

      const createdExecution = await prisma.analysisExecution.create({
        data: {
          companyId: company.id,
          criteriaId: criteria.id,
          officerId: run.officerId,
          status: isAuto ? 'APPROVED' : 'AWAITING_APPROVAL',
          totalProcessed: students.length,
          eligibleCount,
          ineligibleCount,
          manualVerificationCount,
          officerApproved: isAuto,
          approvedById: isAuto ? run.officerId : null,
          approvedAt: isAuto ? new Date() : null,
          completedAt: new Date(),
        },
      });

      await prisma.eligibilityResult.createMany({
        data: evaluatedRows.map((r) => ({ ...r, executionId: createdExecution.id })),
      });

      executionId = createdExecution.id;
      await prisma.workflowRun.update({
        where: { id: workflowRunId },
        data: { executionId },
      });

      await logAudit({
        officerId: run.officerId,
        action: 'ANALYSIS_EXECUTED',
        entityType: 'AnalysisExecution',
        entityId: executionId,
        details: {
          workflowRunId,
          mode: run.mode,
          companyId: company.id,
          companyName: company.name,
          totalProcessed: students.length,
          eligibleCount,
          ineligibleCount,
          manualVerificationCount,
        },
      });
    }

    // If MANUAL_APPROVAL_MODE, stop cleanly before sheet export
    if (run.mode !== 'AUTOMATIC_MODE') {
      await advanceStage(workflowRunId, 'COMPLETED', 'EVALUATING_STUDENTS', { executionId });
      return await prisma.workflowRun.findUnique({ where: { id: workflowRunId } });
    }

    // Stage 4: Automatic Google Sheet Generation (idempotent via exportAnalysisToGoogleSheet)
    activeStage = 'GENERATING_SHEET';
    await advanceStage(workflowRunId, 'GENERATING_SHEET', 'EVALUATING_STUDENTS', { executionId });

    const exported = await exportAnalysisToGoogleSheet({
      executionId,
      officerId: run.officerId,
      force: false,
    });

    // Stage 5: Verify Spreadsheet Tabs
    activeStage = 'VERIFYING_TABS';
    await advanceStage(workflowRunId, 'VERIFYING_TABS', 'GENERATING_SHEET', {
      executionId,
      spreadsheetId: exported.spreadsheetId,
      spreadsheetUrl: exported.spreadsheetUrl,
    });

    await verifyExportedSheetTabs(exported.spreadsheetId);

    // Stage 6: Completed
    await advanceStage(workflowRunId, 'COMPLETED', 'VERIFYING_TABS', {
      executionId,
      spreadsheetId: exported.spreadsheetId,
      spreadsheetUrl: exported.spreadsheetUrl,
    });

    await logAudit({
      officerId: run.officerId,
      action: 'AUTOMATIC_WORKFLOW_COMPLETED',
      entityType: 'WorkflowRun',
      entityId: workflowRunId,
      details: {
        mode: run.mode,
        companyId: company.id,
        executionId,
        spreadsheetId: exported.spreadsheetId,
        spreadsheetUrl: exported.spreadsheetUrl,
      },
    });

    return await prisma.workflowRun.findUnique({ where: { id: workflowRunId } });
  } catch (err) {
    await prisma.workflowRun
      .update({
        where: { id: workflowRunId },
        data: {
          currentStage: 'FAILED',
          failedStage: activeStage,
          errorMessage: err.message || 'Autonomous workflow failed.',
        },
      })
      .catch(() => {});
    return null;
  }
}
