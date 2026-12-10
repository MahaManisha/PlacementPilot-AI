import express from 'express';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { getGoogleConfigStatus, getMasterSheetConfig } from '../services/sheets.service.js';

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const [
      totalStudents,
      validationGroups,
      deptRows,
      totalCompanies,
      executions,
      recentAudits,
      masterSheetConfig,
    ] = await Promise.all([
      prisma.student.count(),
      prisma.student.groupBy({
        by: ['validationStatus'],
        _count: { _all: true },
      }),
      prisma.student.groupBy({
        by: ['department'],
        _count: { _all: true },
        _avg: { cgpa: true },
      }),
      prisma.company.count(),
      prisma.analysisExecution.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          company: { select: { id: true, name: true, jobRole: true } },
          officer: { select: { id: true, name: true } },
        },
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          officer: { select: { id: true, name: true } },
        },
      }),
      getMasterSheetConfig(),
    ]);

    const validationCounts = { VALID: 0, INCOMPLETE: 0, INVALID: 0 };
    for (const g of validationGroups) {
      validationCounts[g.validationStatus] = g._count._all;
    }

    // Only count approved, completed executions for dashboard metrics & company-wise charts
    const completedExecutions = executions.filter(
      (ex) =>
        ex.officerApproved === true &&
        (ex.status === 'APPROVED' || ex.status === 'SHEET_GENERATED') &&
        ex.completedAt !== null
    );

    // Aggregate latest completed execution per company for company-wise statistics
    const latestByCompany = new Map();
    for (const ex of completedExecutions) {
      if (!latestByCompany.has(ex.companyId)) {
        latestByCompany.set(ex.companyId, ex);
      }
    }

    const companyStats = Array.from(latestByCompany.values()).map((ex) => ({
      executionId: ex.id,
      companyId: ex.companyId,
      companyName: ex.company.name,
      jobRole: ex.company.jobRole,
      eligible: ex.eligibleCount,
      ineligible: ex.ineligibleCount,
      manualVerification: ex.manualVerificationCount,
      totalProcessed: ex.totalProcessed,
      status: ex.status,
      officerApproved: ex.officerApproved,
      generatedSheetUrl: ex.generatedSheetUrl,
      completedAt: ex.completedAt,
    }));

    let totalEligibleAcrossRuns = 0;
    let totalIneligibleAcrossRuns = 0;
    let totalManualAcrossRuns = 0;
    for (const c of companyStats) {
      totalEligibleAcrossRuns += c.eligible;
      totalIneligibleAcrossRuns += c.ineligible;
      totalManualAcrossRuns += c.manualVerification;
    }

    const departmentDistribution = deptRows
      .filter((d) => d._count._all > 0)
      .map((d) => ({
        department: d.department || 'UNASSIGNED',
        count: d._count._all,
        avgCgpa: d._avg.cgpa !== null && d._avg.cgpa !== undefined
          ? Math.round(d._avg.cgpa * 100) / 100
          : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const googleStatus = getGoogleConfigStatus();

    const safeParseDetails = (raw) => {
      if (!raw) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    };

    res.json({
      kpis: {
        totalStudents,
        validStudents: validationCounts.VALID,
        incompleteStudents: validationCounts.INCOMPLETE + validationCounts.INVALID,
        totalCompanies,
        companiesProcessed: latestByCompany.size,
        totalExecutions: completedExecutions.length,
        sheetsGenerated: completedExecutions.filter((e) => Boolean(e.generatedSheetUrl)).length,
        eligibleCount: totalEligibleAcrossRuns,
        ineligibleCount: totalIneligibleAcrossRuns,
        manualVerificationCount: totalManualAcrossRuns,
      },
      companyStats,
      departmentDistribution,
      recentExecutions: completedExecutions.slice(0, 6),
      recentActivities: recentAudits.map((a) => ({
        ...a,
        details: safeParseDetails(a.details),
      })),
      integrations: {
        geminiConfigured: Boolean(env.geminiApiKey),
        geminiModel: env.geminiModel,
        googleSheetsConfigured: googleStatus.configured,
        googleServiceAccountEmail: googleStatus.serviceAccountEmail,
        masterSheetConnected: Boolean(masterSheetConfig.spreadsheetId),
        masterSheetId: masterSheetConfig.spreadsheetId || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
