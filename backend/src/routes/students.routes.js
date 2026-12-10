import express from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  studentInputSchema,
  studentUpdateSchema,
  sheetConnectSchema,
} from '../validators/schemas.js';
import {
  validateStudentRecord,
  normalizeDepartment,
  parseSkillsInput,
} from '../utils/studentValidation.js';
import { logAudit } from '../services/audit.service.js';
import { parseObjectId } from '../utils/objectId.js';
import {
  extractSpreadsheetId,
  getMasterSheetConfig,
  saveMasterSheetConfig,
  previewMasterSheetSync,
  resolveMasterSheetConflicts,
  importMasterStudentsFromSheet,
  getGoogleConfigStatus,
} from '../services/sheets.service.js';

const router = express.Router();
router.use(requireAuth);

function formatStudent(student) {
  let skills = [];
  let validationIssues = [];
  try {
    skills = JSON.parse(student.skills || '[]');
  } catch {
    skills = [];
  }
  try {
    validationIssues = JSON.parse(student.validationIssues || '[]');
  } catch {
    validationIssues = [];
  }
  return {
    ...student,
    skills,
    validationIssues,
  };
}

router.get('/', async (req, res, next) => {
  try {
    const {
      search = '',
      department = '',
      validationStatus = '',
      arrears = '',
      page = '1',
      limit = '25',
    } = req.query;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(200, Math.max(1, Number(limit) || 25));

    const where = {};

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { registerNumber: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    if (department && String(department).trim() && department !== 'ALL') {
      where.department = String(department).trim().toUpperCase();
    }

    if (validationStatus && String(validationStatus).trim() && validationStatus !== 'ALL') {
      where.validationStatus = String(validationStatus).trim().toUpperCase();
    }

    if (arrears === 'NONE') {
      where.activeArrears = 0;
    } else if (arrears === 'HAS_ARREARS') {
      where.activeArrears = { gt: 0 };
    } else if (arrears === 'UNKNOWN') {
      where.activeArrears = null;
    }

    const [total, students, allSummary, departmentsRaw] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        orderBy: { registerNumber: 'asc' },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
      }),
      prisma.student.groupBy({
        by: ['validationStatus'],
        _count: { _all: true },
      }),
      prisma.student.findMany({
        where: { department: { not: null } },
        select: { department: true },
        distinct: ['department'],
        orderBy: { department: 'asc' },
      }),
    ]);

    const summaryMap = { VALID: 0, INCOMPLETE: 0, INVALID: 0 };
    for (const row of allSummary) {
      summaryMap[row.validationStatus] = row._count._all;
    }

    res.json({
      students: students.map(formatStudent),
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
      summary: {
        total: summaryMap.VALID + summaryMap.INCOMPLETE + summaryMap.INVALID,
        valid: summaryMap.VALID,
        incomplete: summaryMap.INCOMPLETE,
        invalid: summaryMap.INVALID,
      },
      departments: departmentsRaw.map((d) => d.department).filter(Boolean),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/sheets/config', async (req, res, next) => {
  try {
    const config = await getMasterSheetConfig();
    const googleStatus = getGoogleConfigStatus();
    res.json({
      ...config,
      googleConfigured: googleStatus.configured,
      authMode: googleStatus.mode,
      hasWebAppUrl: googleStatus.hasWebAppUrl,
      hasSecret: googleStatus.hasSecret,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/sheets/connect', async (req, res, next) => {
  try {
    const parsed = sheetConnectSchema.parse(req.body);
    const spreadsheetId = extractSpreadsheetId(parsed.spreadsheetId);
    if (!spreadsheetId) {
      throw new AppError('Could not extract a valid Google Spreadsheet ID.', 400);
    }

    await saveMasterSheetConfig({ spreadsheetId, range: parsed.range });

    await logAudit({
      officerId: req.officer.id,
      action: 'MASTER_SHEET_CONNECTED',
      entityType: 'AppSetting',
      entityId: spreadsheetId,
      details: { spreadsheetId, range: parsed.range },
    });

    res.json({
      message: 'Master Google Sheet configuration saved.',
      spreadsheetId,
      range: parsed.range,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/sheets/preview', async (req, res, next) => {
  try {
    const bodySpreadsheetId = req.body?.spreadsheetId
      ? extractSpreadsheetId(req.body.spreadsheetId)
      : null;
    const bodyRange = req.body?.range ? String(req.body.range).trim() : null;

    const preview = await previewMasterSheetSync({
      spreadsheetId: bodySpreadsheetId,
      range: bodyRange,
      officerId: req.officer.id,
    });

    res.json(preview);
  } catch (err) {
    next(err);
  }
});

router.post('/sheets/resolve-conflicts', async (req, res, next) => {
  try {
    if (req.officer?.role !== 'PLACEMENT_OFFICER') {
      throw new AppError('Only authorized placement officers can resolve sync conflicts.', 403);
    }

    const bodySpreadsheetId = req.body?.spreadsheetId
      ? extractSpreadsheetId(req.body.spreadsheetId)
      : null;
    const bodyRange = req.body?.range ? String(req.body.range).trim() : null;

    const result = await resolveMasterSheetConflicts({
      spreadsheetId: bodySpreadsheetId,
      range: bodyRange,
      officerId: req.officer.id,
      officerName: req.officer.name,
      resolutionPolicy: req.body?.resolutionPolicy || 'RETAIN_MONGODB',
      confirm: req.body?.confirm === true,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/sheets/import', async (req, res, next) => {
  try {
    const bodySpreadsheetId = req.body?.spreadsheetId
      ? extractSpreadsheetId(req.body.spreadsheetId)
      : null;
    const bodyRange = req.body?.range ? String(req.body.range).trim() : null;

    const result = await importMasterStudentsFromSheet({
      spreadsheetId: bodySpreadsheetId,
      range: bodyRange,
      officerId: req.officer.id,
      overwriteConflicts: Boolean(req.body?.overwriteConflicts),
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/revalidate-all', async (req, res, next) => {
  try {
    const students = await prisma.student.findMany();
    let updated = 0;

    for (const s of students) {
      const validation = validateStudentRecord(s);
      await prisma.student.update({
        where: { id: s.id },
        data: {
          validationStatus: validation.validationStatus,
          validationIssues: JSON.stringify(validation.validationIssues),
        },
      });
      updated += 1;
    }

    await logAudit({
      officerId: req.officer.id,
      action: 'STUDENTS_REVALIDATED',
      entityType: 'Student',
      details: { count: updated },
    });

    res.json({ message: `Validated ${updated} student records.`, count: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'student ID');

    const student = await prisma.student.findUnique({ where: { id } });
    if (!student) throw new AppError('Student not found.', 404);

    res.json({ student: formatStudent(student) });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = studentInputSchema.parse(req.body);
    const normalizedDept = normalizeDepartment(data.department);
    const skills = parseSkillsInput(data.skills);

    const payload = {
      registerNumber: data.registerNumber.trim().toUpperCase(),
      name: data.name.trim(),
      email: data.email ? data.email.trim().toLowerCase() : null,
      department: normalizedDept,
      tenthPercentage: data.tenthPercentage ?? null,
      twelfthPercentage: data.twelfthPercentage ?? null,
      diplomaPercentage: data.diplomaPercentage ?? null,
      cgpa: data.cgpa ?? null,
      activeArrears: data.activeArrears ?? null,
      backlogHistory: data.backlogHistory ?? null,
      domain: data.domain ? data.domain.trim() : null,
      skills: JSON.stringify(skills),
      source: 'MANUAL',
    };

    const validation = validateStudentRecord(payload);
    const created = await prisma.student.create({
      data: {
        ...payload,
        validationStatus: validation.validationStatus,
        validationIssues: JSON.stringify(validation.validationIssues),
      },
    });

    await logAudit({
      officerId: req.officer.id,
      action: 'STUDENT_CREATED',
      entityType: 'Student',
      entityId: created.id,
      details: { registerNumber: created.registerNumber, validationStatus: created.validationStatus },
    });

    res.status(201).json({ student: formatStudent(created) });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'student ID');

    const existing = await prisma.student.findUnique({ where: { id } });
    if (!existing) throw new AppError('Student not found.', 404);

    const data = studentUpdateSchema.parse(req.body);

    const merged = {
      registerNumber:
        data.registerNumber !== undefined
          ? data.registerNumber.trim().toUpperCase()
          : existing.registerNumber,
      name: data.name !== undefined ? data.name.trim() : existing.name,
      email:
        data.email !== undefined
          ? data.email
            ? data.email.trim().toLowerCase()
            : null
          : existing.email,
      department:
        data.department !== undefined
          ? normalizeDepartment(data.department)
          : existing.department,
      tenthPercentage:
        data.tenthPercentage !== undefined ? data.tenthPercentage : existing.tenthPercentage,
      twelfthPercentage:
        data.twelfthPercentage !== undefined ? data.twelfthPercentage : existing.twelfthPercentage,
      diplomaPercentage:
        data.diplomaPercentage !== undefined ? data.diplomaPercentage : existing.diplomaPercentage,
      cgpa: data.cgpa !== undefined ? data.cgpa : existing.cgpa,
      activeArrears:
        data.activeArrears !== undefined ? data.activeArrears : existing.activeArrears,
      backlogHistory:
        data.backlogHistory !== undefined ? data.backlogHistory : existing.backlogHistory,
      domain:
        data.domain !== undefined ? (data.domain ? data.domain.trim() : null) : existing.domain,
      skills:
        data.skills !== undefined
          ? JSON.stringify(parseSkillsInput(data.skills))
          : existing.skills,
    };

    const validation = validateStudentRecord(merged);
    const updated = await prisma.student.update({
      where: { id },
      data: {
        ...merged,
        validationStatus: validation.validationStatus,
        validationIssues: JSON.stringify(validation.validationIssues),
      },
    });

    await logAudit({
      officerId: req.officer.id,
      action: 'STUDENT_UPDATED',
      entityType: 'Student',
      entityId: updated.id,
      details: { registerNumber: updated.registerNumber, validationStatus: updated.validationStatus },
    });

    res.json({ student: formatStudent(updated) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'student ID');

    const existing = await prisma.student.findUnique({ where: { id } });
    if (!existing) throw new AppError('Student not found.', 404);

    await prisma.student.delete({ where: { id } });

    await logAudit({
      officerId: req.officer.id,
      action: 'STUDENT_DELETED',
      entityType: 'Student',
      entityId: id,
      details: { registerNumber: existing.registerNumber },
    });

    res.json({ message: 'Student deleted.' });
  } catch (err) {
    next(err);
  }
});

export default router;
