import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { prisma } from '../src/config/prisma.js';
import {
  normalizeDepartment,
  parseSkillsInput,
  validateStudentRecord,
} from '../src/utils/studentValidation.js';
import { logAudit } from '../src/services/audit.service.js';

const require = createRequire(import.meta.url);
const ExcelJS = require('exceljs');

const DEFAULT_EXCEL_PATH = 'C:\\Users\\Maha Monisha\\Downloads\\Student Database.xlsx';

function normalizeHeaderName(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function extractCellValue(cell) {
  if (!cell || cell.value === null || cell.value === undefined) return null;
  const v = cell.value;
  if (typeof v === 'object') {
    if (v.result !== undefined) return v.result;
    if (v.text !== undefined) return v.text;
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
  }
  return v;
}

function extractCleanString(cell) {
  const raw = extractCellValue(cell);
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/\s+/g, ' ').trim();
}

function parseOptionalScore(cell) {
  const raw = extractCellValue(cell);
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : null;
  }
  const s = String(raw).trim();
  if (!s || /^(-|na|n\/a|null|none|nil|pass|tbd|awaited)$/i.test(s)) {
    return null;
  }
  const cleaned = s.replace(/%$/, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}

function parseArrearCount(cell) {
  const raw = extractCellValue(cell);
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.trunc(raw) : null;
  }
  const s = String(raw).trim();
  if (!s || /^(-|na|n\/a|null|tbd)$/i.test(s)) return null;
  if (/^(no|nil|none|zero)$/i.test(s)) return 0;
  const num = Number(s);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : null;
}

function findColumnMap(sheet) {
  let headerRowIdx = null;
  const colMap = {};

  for (let r = 1; r <= Math.min(10, sheet.rowCount); r++) {
    const row = sheet.getRow(r);
    const candidate = {};
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const h = normalizeHeaderName(extractCleanString(cell));
      if (h === 'REG.NO' || h === 'REG NO' || h === 'REGISTER NUMBER') candidate.registerNumber = colNumber;
      else if (h === 'STUDENT NAME' || h === 'NAME') candidate.name = colNumber;
      else if (h === 'DISCIPLINE' || h === 'DEPARTMENT') candidate.department = colNumber;
      else if (h === 'COLLEGE MAIL ID' || h === 'EMAIL') candidate.email = colNumber;
      else if (h === 'SSLC PERCENTAGE' || h === '10TH PERCENTAGE') candidate.tenthPercentage = colNumber;
      else if (h === 'HSC PERCENTAGE' || h === '12TH PERCENTAGE') candidate.twelfthPercentage = colNumber;
      else if (h === 'DIPLOMA PERCENTAGE') candidate.diplomaPercentage = colNumber;
      else if (h.startsWith('OVERALL CGPA')) candidate.cgpa = colNumber;
      else if (h.startsWith('HISTORY OF ARREARS')) candidate.backlogHistory = colNumber;
      else if (h.startsWith('STANDING ARREARS')) candidate.activeArrears = colNumber;
      else if (h === 'DOMAIN') candidate.domain = colNumber;
      else if (h === 'KEY SKILLS' || h === 'SKILLS') candidate.skills = colNumber;
    });

    if (candidate.registerNumber && candidate.name) {
      headerRowIdx = r;
      Object.assign(colMap, candidate);
      break;
    }
  }

  if (!headerRowIdx) {
    throw new Error('Could not locate header row containing REG.NO and STUDENT NAME in Sheet1.');
  }

  return { headerRowIdx, colMap };
}

function hasStudentChanged(existing, incoming) {
  const fields = [
    'name',
    'email',
    'department',
    'tenthPercentage',
    'twelfthPercentage',
    'diplomaPercentage',
    'cgpa',
    'activeArrears',
    'backlogHistory',
    'domain',
    'skills',
  ];
  return fields.some((f) => (existing[f] ?? null) !== (incoming[f] ?? null));
}

async function main() {
  const args = process.argv.slice(2);
  const fileArg = args.find((a) => !a.startsWith('--'));
  const limitArg = args.find((a) => a.startsWith('--limit='));
  const updateConflicts = args.includes('--update-existing');

  const excelPath = path.resolve(fileArg || DEFAULT_EXCEL_PATH);
  const maxRows = limitArg ? Math.max(1, Number(limitArg.split('=')[1]) || 40) : 40;

  if (!fs.existsSync(excelPath)) {
    throw new Error(`Excel file not found: ${excelPath}`);
  }

  console.log(`Reading workbook: ${path.basename(excelPath)} (Sheet1, max ${maxRows} data rows)`);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(excelPath);

  const sheet = workbook.getWorksheet('Sheet1');
  if (!sheet) {
    throw new Error('Worksheet "Sheet1" not found in workbook.');
  }

  const { headerRowIdx, colMap } = findColumnMap(sheet);
  console.log(`Header row detected at row ${headerRowIdx}. Privacy filter active (12 placement columns only).`);

  const records = [];
  for (let r = headerRowIdx + 1; r <= sheet.rowCount && records.length < maxRows; r++) {
    const row = sheet.getRow(r);
    const regNo = extractCleanString(row.getCell(colMap.registerNumber)).toUpperCase();
    const name = extractCleanString(row.getCell(colMap.name));

    if (!regNo && !name) continue;

    const emailRaw = colMap.email ? extractCleanString(row.getCell(colMap.email)).toLowerCase() : '';
    const deptRaw = colMap.department ? extractCleanString(row.getCell(colMap.department)) : '';
    const domainRaw = colMap.domain ? extractCleanString(row.getCell(colMap.domain)) : '';
    const skillsRaw = colMap.skills ? extractCleanString(row.getCell(colMap.skills)) : '';

    const studentPayload = {
      registerNumber: regNo,
      name,
      email: emailRaw || null,
      department: normalizeDepartment(deptRaw),
      tenthPercentage: colMap.tenthPercentage ? parseOptionalScore(row.getCell(colMap.tenthPercentage)) : null,
      twelfthPercentage: colMap.twelfthPercentage ? parseOptionalScore(row.getCell(colMap.twelfthPercentage)) : null,
      diplomaPercentage: colMap.diplomaPercentage ? parseOptionalScore(row.getCell(colMap.diplomaPercentage)) : null,
      cgpa: colMap.cgpa ? parseOptionalScore(row.getCell(colMap.cgpa)) : null,
      activeArrears: colMap.activeArrears ? parseArrearCount(row.getCell(colMap.activeArrears)) : null,
      backlogHistory: colMap.backlogHistory ? parseArrearCount(row.getCell(colMap.backlogHistory)) : null,
      domain: domainRaw || null,
      skills: JSON.stringify(parseSkillsInput(skillsRaw)),
      source: 'EXCEL_IMPORT',
    };

    const validation = validateStudentRecord(studentPayload);
    records.push({
      excelRow: r,
      data: {
        ...studentPayload,
        validationStatus: validation.validationStatus,
        validationIssues: JSON.stringify(validation.validationIssues),
      },
      validationIssues: validation.validationIssues,
    });
  }

  let importedCount = 0;
  let updatedCount = 0;
  let skippedDuplicateCount = 0;
  let failedCount = 0;
  const conflicts = [];
  const failures = [];
  const manualVerificationList = [];
  const seenInFile = new Set();

  for (const item of records) {
    const reg = item.data.registerNumber;
    if (!reg || !item.data.name) {
      failedCount += 1;
      failures.push(`Excel row ${item.excelRow}: missing registerNumber or name`);
      continue;
    }

    if (seenInFile.has(reg)) {
      skippedDuplicateCount += 1;
      conflicts.push(`Duplicate register number inside Excel batch: ${reg} (row ${item.excelRow})`);
      continue;
    }
    seenInFile.add(reg);

    try {
      const existing = await prisma.student.findUnique({
        where: { registerNumber: reg },
      });

      if (!existing) {
        await prisma.student.create({ data: item.data });
        importedCount += 1;
      } else if (!hasStudentChanged(existing, item.data)) {
        skippedDuplicateCount += 1;
      } else if (updateConflicts) {
        await prisma.student.update({
          where: { registerNumber: reg },
          data: item.data,
        });
        updatedCount += 1;
        conflicts.push(`Updated existing record on conflict: ${reg}`);
      } else {
        skippedDuplicateCount += 1;
        conflicts.push(
          `Conflict detected for existing ${reg} (${existing.name}) — skipped to avoid overwriting genuine data`
        );
      }

      if (item.data.validationStatus !== 'VALID') {
        manualVerificationList.push({
          registerNumber: reg,
          status: item.data.validationStatus,
          issues: item.validationIssues,
        });
      }
    } catch (err) {
      failedCount += 1;
      failures.push(`${reg}: ${err.message}`);
    }
  }

  if (importedCount > 0 || updatedCount > 0) {
    await logAudit({
      action: 'EXCEL_STUDENTS_IMPORTED',
      entityType: 'Student',
      details: {
        sourceFile: path.basename(excelPath),
        totalRead: records.length,
        importedCount,
        updatedCount,
        skippedDuplicateCount,
        failedCount,
        manualVerificationCount: manualVerificationList.length,
      },
    });
  }

  console.log('\n=== IMPORT REPORT ===');
  console.log(`Total records read: ${records.length}`);
  console.log(`Successfully imported records: ${importedCount}`);
  console.log(`Updated existing records: ${updatedCount}`);
  console.log(`Skipped duplicate records: ${skippedDuplicateCount}`);
  console.log(`Failed records: ${failedCount}`);
  console.log(`Records requiring manual verification: ${manualVerificationList.length}`);

  if (conflicts.length > 0) {
    console.log('\nConflicts / Duplicate notices:', conflicts);
  }
  if (failures.length > 0) {
    console.log('\nFailures:', failures);
  }
  if (manualVerificationList.length > 0) {
    console.log('\nManual verification breakdown (registerNumber -> issues):');
    for (const m of manualVerificationList) {
      console.log(`  - ${m.registerNumber} [${m.status}]: ${m.issues.join(', ')}`);
    }
  }
}

main()
  .catch((err) => {
    console.error('IMPORT ERROR:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
