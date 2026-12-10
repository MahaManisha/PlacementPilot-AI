import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  normalizeDepartment,
  parseSkillsInput,
  validateStudentRecord,
} from '../utils/studentValidation.js';
import { logAudit } from './audit.service.js';

export function extractSpreadsheetId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const urlMatch = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch) return urlMatch[1];
  return raw;
}

export function getGoogleConfigStatus() {
  const hasUrl = Boolean(env.googleAppsScriptUrl);
  const hasSecret = Boolean(env.appsScriptSecret);
  const configured = hasUrl && hasSecret;
  return {
    configured,
    mode: configured ? 'APPS_SCRIPT_WEB_APP' : 'UNCONFIGURED',
    hasWebAppUrl: hasUrl,
    hasSecret,
  };
}

function assertAppsScriptConfigured() {
  if (!env.googleAppsScriptUrl || !env.appsScriptSecret) {
    throw new AppError(
      'Google Apps Script integration is not configured. Set GOOGLE_APPS_SCRIPT_URL and APPS_SCRIPT_SECRET in backend/.env.',
      503
    );
  }
  if (!/^https:\/\/script\.google\.com\//i.test(env.googleAppsScriptUrl)) {
    throw new AppError(
      'GOOGLE_APPS_SCRIPT_URL must be a valid https://script.google.com/... Web App URL.',
      400
    );
  }
}

async function parseAppsScriptResponse(response, actionLabel) {
  const text = await response.text();
  if (!text) {
    throw new AppError(
      `Google Apps Script returned an empty response for ${actionLabel} (HTTP ${response.status}).`,
      502
    );
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    const looksLikeHtml = /<html|<!doctype/i.test(text);
    throw new AppError(
      looksLikeHtml
        ? `Google Apps Script returned an HTML page instead of JSON for ${actionLabel}. Ensure the Web App is deployed with "Who has access: Anyone" and GOOGLE_APPS_SCRIPT_URL ends with /exec.`
        : `Google Apps Script returned non-JSON output for ${actionLabel}.`,
      502
    );
  }

  if (!response.ok || data.ok !== true) {
    throw new AppError(
      `Google Apps Script ${actionLabel} failed: ${data.error || `HTTP ${response.status}`}`,
      data.error && /unauthorized/i.test(data.error) ? 502 : 502
    );
  }

  return data;
}

async function callAppsScriptGet({ action, params = {} }) {
  assertAppsScriptConfigured();

  const url = new URL(env.googleAppsScriptUrl);
  url.searchParams.set('action', action);
  url.searchParams.set('secret', env.appsScriptSecret);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      url.searchParams.set(k, String(v).trim());
    }
  }

  let response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
    });
  } catch (err) {
    throw new AppError(`Failed to reach Google Apps Script Web App: ${err.message}`, 502);
  }

  return parseAppsScriptResponse(response, action);
}

async function callAppsScriptPost({ action, body = {} }) {
  assertAppsScriptConfigured();

  let response;
  try {
    response = await fetch(env.googleAppsScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'follow',
      body: JSON.stringify({
        action,
        secret: env.appsScriptSecret,
        ...body,
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    throw new AppError(`Failed to reach Google Apps Script Web App: ${err.message}`, 502);
  }

  return parseAppsScriptResponse(response, action);
}

export async function getMasterSheetConfig() {
  const [idSetting, rangeSetting] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: 'MASTER_SHEET_ID' } }),
    prisma.appSetting.findUnique({ where: { key: 'MASTER_SHEET_RANGE' } }),
  ]);

  return {
    spreadsheetId: env.googleMasterSheetId || idSetting?.value || '',
    range: rangeSetting?.value || env.googleMasterSheetRange || 'Students!A:K',
  };
}

export async function saveMasterSheetConfig({ spreadsheetId, range }) {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  const cleanRange = String(range || 'Students!A:K').trim();

  await prisma.$transaction([
    prisma.appSetting.upsert({
      where: { key: 'MASTER_SHEET_ID' },
      update: { value: cleanId },
      create: { key: 'MASTER_SHEET_ID', value: cleanId },
    }),
    prisma.appSetting.upsert({
      where: { key: 'MASTER_SHEET_RANGE' },
      update: { value: cleanRange },
      create: { key: 'MASTER_SHEET_RANGE', value: cleanRange },
    }),
  ]);

  return { spreadsheetId: cleanId, range: cleanRange };
}

function normalizeHeader(h) {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function parseOptionalFloat(val) {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s || /^(-|na|n\/a|null|none|nil|pass|tbd)$/i.test(s)) return null;
  const cleaned = s.replace(/%$/, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}

function parseOptionalInt(val) {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s || /^(-|na|n\/a|null|tbd)$/i.test(s)) return null;
  if (/^(no|nil|none|zero)$/i.test(s)) return 0;
  const num = Number(s);
  return Number.isInteger(num) ? num : Number.isFinite(num) ? Math.trunc(num) : null;
}

const REGNO_ALIASES = ['registernumber', 'regno', 'register', 'rollno', 'rollnumber', 'studentid', 'id'];
const NAME_ALIASES = ['studentname', 'name', 'fullname'];

function validateSheetHeaders(headers) {
  const hasReg = headers.some((h) => REGNO_ALIASES.includes(h));
  const hasName = headers.some((h) => NAME_ALIASES.includes(h));
  if (!hasReg || !hasName) {
    throw new AppError(
      'Invalid Master Google Sheet column mapping: header row must include Register Number (e.g. "Register Number" or "REG.NO") and Student Name (e.g. "Student Name" or "Name").',
      400
    );
  }
}

const COMPARE_FIELDS = [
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

function computeFieldDiffs(existing, incoming, rawMeta = {}) {
  const diffs = [];
  for (const field of COMPARE_FIELDS) {
    const mongoVal = existing[field] ?? null;
    const sheetVal = incoming[field] ?? null;
    if (mongoVal !== sheetVal) {
      const diff = {
        field,
        mongoValue: mongoVal,
        sheetValue: sheetVal,
      };
      if (field === 'tenthPercentage') {
        diff.rawSheetValue = rawMeta.rawTenthValue ?? null;
        diff.passingYear = rawMeta.sslcYearOfPassing ?? null;
      }
      diffs.push(diff);
    }
  }
  return diffs;
}

const RESOLVED_CONFLICTS_KEY = 'MASTER_SHEET_RESOLVED_CONFLICTS';

async function loadResolvedConflictsMap() {
  const setting = await prisma.appSetting.findUnique({
    where: { key: RESOLVED_CONFLICTS_KEY },
  });
  if (!setting?.value) return {};
  try {
    const parsed = JSON.parse(setting.value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function saveResolvedConflictsMap(map) {
  await prisma.appSetting.upsert({
    where: { key: RESOLVED_CONFLICTS_KEY },
    update: { value: JSON.stringify(map) },
    create: { key: RESOLVED_CONFLICTS_KEY, value: JSON.stringify(map) },
  });
}

function conflictEntryKey(spreadsheetId, registerNumber, field) {
  return `${spreadsheetId}::${registerNumber}::${field}`;
}

function mapRowToStudent(headers, row) {
  const get = (aliases) => {
    for (let i = 0; i < headers.length; i++) {
      if (aliases.includes(headers[i])) {
        return row[i] !== undefined ? String(row[i]).trim() : '';
      }
    }
    return '';
  };

  const registerNumber = get(REGNO_ALIASES).toUpperCase();
  const name = get(NAME_ALIASES);
  const email = get(['email', 'emailaddress', 'collegemailid', 'mail']).toLowerCase() || null;
  const department = normalizeDepartment(get(['department', 'dept', 'discipline', 'branch', 'stream']));
  const rawTenthValue = get(['10th', '10thpercentage', 'tenth', 'tenthpercentage', 'sslc', 'sslcpercentage', 'class10']);
  const tenthPercentage = parseOptionalFloat(rawTenthValue);
  const sslcYearRaw = get(['sslcyearofpassing', '10thyearofpassing', 'tenthyearofpassing']);
  const sslcYearOfPassing = parseOptionalInt(sslcYearRaw);
  const twelfthPercentage = parseOptionalFloat(
    get(['12th', '12thpercentage', 'twelfth', 'twelfthpercentage', 'hsc', 'hscpercentage', 'class12'])
  );
  const diplomaPercentage = parseOptionalFloat(
    get(['diploma', 'diplomapercentage', 'diplomamarks'])
  );
  const cgpa = parseOptionalFloat(get(['cgpa', 'gpa', 'overallcgpa', 'overallcgpaupto5thsem']));
  const activeArrears = parseOptionalInt(
    get(['activearrears', 'arrears', 'standingarrears', 'standingarrearsnos', 'currentarrears', 'activebacklogs'])
  );
  const backlogHistory = parseOptionalInt(
    get(['backloghistory', 'historicalbacklogs', 'historyofarrears', 'historyofarrearsnos', 'totalbacklogs', 'pastarrears'])
  );
  const domain = get(['domain', 'specialization']) || null;
  const skillsRaw = get(['skills', 'technicalskills', 'keyskills']);
  const skills = parseSkillsInput(skillsRaw);

  return {
    data: {
      registerNumber,
      name,
      email,
      department,
      tenthPercentage,
      twelfthPercentage,
      diplomaPercentage,
      cgpa,
      activeArrears,
      backlogHistory,
      domain,
      skills: JSON.stringify(skills),
    },
    rawMeta: {
      rawTenthValue: rawTenthValue || null,
      sslcYearOfPassing,
    },
  };
}

/**
 * Reads Master Google Sheet read-only and classifies rows against MongoDB Atlas without writing.
 */
async function analyzeMasterSheetSync({ spreadsheetId, range }) {
  const saved = await getMasterSheetConfig();
  const targetId = extractSpreadsheetId(spreadsheetId || saved.spreadsheetId);
  const targetRange = range || saved.range || 'Sheet1!A:AZ';

  if (!targetId) {
    throw new AppError('No Master Google Sheet ID is configured. Connect a spreadsheet first.', 400);
  }

  console.info('[Sheets] Calling Apps Script readMaster:', {
    spreadsheetIdLength: targetId.length,
    range: targetRange,
  });

  let sheetData;
  try {
    sheetData = await callAppsScriptGet({
      action: 'readMaster',
      params: {
        spreadsheetId: targetId,
        range: targetRange,
      },
    });
  } catch (err) {
    console.error('[Sheets] Apps Script readMaster failed:', {
      spreadsheetIdLength: targetId.length,
      range: targetRange,
      error: err.message,
    });
    throw err;
  }

  const rows = sheetData.rows || [];
  if (rows.length < 2) {
    throw new AppError(
      'Master Google Sheet returned no student data rows (expected a header row plus student rows).',
      400
    );
  }

  const headers = rows[0].map(normalizeHeader);
  validateSheetHeaders(headers);
  const dataRows = rows.slice(1);

  const [existingStudents, resolvedMap] = await Promise.all([
    prisma.student.findMany(),
    loadResolvedConflictsMap(),
  ]);
  const existingByReg = new Map(existingStudents.map((s) => [s.registerNumber, s]));

  const newRecords = [];
  const unchangedRecords = [];
  const conflictingRecords = [];
  const duplicateInSheet = [];
  const failedRows = [];
  const seenRegNos = new Set();

  for (let idx = 0; idx < dataRows.length; idx++) {
    const row = dataRows[idx];
    if (!row || row.every((cell) => !String(cell || '').trim())) {
      continue;
    }

    const { data: mapped, rawMeta } = mapRowToStudent(headers, row);
    if (!mapped.registerNumber || !mapped.name) {
      failedRows.push({ rowNumber: idx + 2, reason: 'Missing register number or student name' });
      continue;
    }

    if (seenRegNos.has(mapped.registerNumber)) {
      duplicateInSheet.push({
        rowNumber: idx + 2,
        registerNumber: mapped.registerNumber,
      });
      continue;
    }
    seenRegNos.add(mapped.registerNumber);

    const validation = validateStudentRecord(mapped);
    const incomingData = {
      ...mapped,
      source: 'GOOGLE_SHEETS',
      validationStatus: validation.validationStatus,
      validationIssues: JSON.stringify(validation.validationIssues),
    };

    const existing = existingByReg.get(mapped.registerNumber);
    if (!existing) {
      newRecords.push({
        rowNumber: idx + 2,
        registerNumber: mapped.registerNumber,
        name: mapped.name,
        department: mapped.department,
        validationStatus: validation.validationStatus,
        validationIssues: validation.validationIssues,
        data: incomingData,
      });
    } else {
      const diffs = computeFieldDiffs(existing, incomingData, rawMeta);
      if (diffs.length === 0) {
        unchangedRecords.push({
          rowNumber: idx + 2,
          registerNumber: mapped.registerNumber,
          name: mapped.name,
        });
      } else {
        let allDiffsResolved = true;
        let latestResolution = null;

        for (const d of diffs) {
          const entry = resolvedMap[conflictEntryKey(targetId, mapped.registerNumber, d.field)];
          const matchesCurrentState =
            entry &&
            entry.resolutionPolicy === 'RETAIN_MONGODB' &&
            (entry.mongoValue ?? null) === (d.mongoValue ?? null) &&
            (entry.sheetValue ?? null) === (d.sheetValue ?? null) &&
            (entry.rawSheetValue ?? null) === (d.rawSheetValue ?? null);

          if (!matchesCurrentState) {
            allDiffsResolved = false;
            break;
          }
          latestResolution = entry;
        }

        conflictingRecords.push({
          rowNumber: idx + 2,
          existingId: existing.id,
          registerNumber: mapped.registerNumber,
          name: mapped.name,
          department: mapped.department,
          validationStatus: validation.validationStatus,
          resolved: allDiffsResolved,
          resolutionPolicy: allDiffsResolved ? latestResolution?.resolutionPolicy : null,
          resolvedAt: allDiffsResolved ? latestResolution?.resolvedAt : null,
          resolvedByName: allDiffsResolved ? latestResolution?.resolvedByName : null,
          diffs,
          data: incomingData,
        });
      }
    }
  }

  return {
    spreadsheetId: targetId,
    spreadsheetTitle: sheetData.spreadsheetTitle || null,
    sheetName: sheetData.sheetName || null,
    range: targetRange,
    totalDataRows:
      newRecords.length +
      unchangedRecords.length +
      conflictingRecords.length +
      duplicateInSheet.length +
      failedRows.length,
    newRecords,
    unchangedRecords,
    conflictingRecords,
    duplicateInSheet,
    failedRows,
  };
}

/**
 * Dry-run preview of Master Google Sheet synchronization against MongoDB Atlas.
 */
export async function previewMasterSheetSync({ spreadsheetId, range, officerId }) {
  const analysis = await analyzeMasterSheetSync({ spreadsheetId, range });
  const resolvedCount = analysis.conflictingRecords.filter((c) => c.resolved).length;
  const unresolvedCount = analysis.conflictingRecords.length - resolvedCount;

  await logAudit({
    officerId,
    action: 'MASTER_SHEET_PREVIEWED',
    entityType: 'Student',
    entityId: analysis.spreadsheetId,
    details: {
      spreadsheetId: analysis.spreadsheetId,
      spreadsheetTitle: analysis.spreadsheetTitle,
      sheetName: analysis.sheetName,
      newCount: analysis.newRecords.length,
      unchangedCount: analysis.unchangedRecords.length,
      conflictCount: analysis.conflictingRecords.length,
      unresolvedConflictCount: unresolvedCount,
      resolvedConflictCount: resolvedCount,
      duplicateInSheetCount: analysis.duplicateInSheet.length,
      failedCount: analysis.failedRows.length,
    },
  });

  return {
    spreadsheetId: analysis.spreadsheetId,
    spreadsheetTitle: analysis.spreadsheetTitle,
    sheetName: analysis.sheetName,
    range: analysis.range,
    summary: {
      totalRows: analysis.totalDataRows,
      newCount: analysis.newRecords.length,
      unchangedCount: analysis.unchangedRecords.length,
      conflictCount: analysis.conflictingRecords.length,
      unresolvedConflictCount: unresolvedCount,
      resolvedConflictCount: resolvedCount,
      duplicateInSheetCount: analysis.duplicateInSheet.length,
      failedCount: analysis.failedRows.length,
    },
    newRecords: analysis.newRecords.map((r) => ({
      rowNumber: r.rowNumber,
      registerNumber: r.registerNumber,
      name: r.name,
      department: r.department,
      validationStatus: r.validationStatus,
    })),
    conflictingRecords: analysis.conflictingRecords.map((c) => ({
      rowNumber: c.rowNumber,
      registerNumber: c.registerNumber,
      name: c.name,
      resolved: c.resolved,
      resolutionPolicy: c.resolutionPolicy,
      resolvedAt: c.resolvedAt,
      resolvedByName: c.resolvedByName,
      diffs: c.diffs,
    })),
    duplicateInSheet: analysis.duplicateInSheet,
    failedRows: analysis.failedRows,
  };
}

/**
 * Records an authorized placement officer's decision to retain existing MongoDB values for Master Sheet conflicts.
 * Idempotent: repeated calls when all current conflicts are already resolved create no duplicate audit logs.
 */
export async function resolveMasterSheetConflicts({
  spreadsheetId,
  range,
  officerId,
  officerName,
  resolutionPolicy = 'RETAIN_MONGODB',
  confirm = false,
}) {
  if (confirm !== true) {
    throw new AppError(
      'Explicit placement officer confirmation (confirm: true) is required to resolve conflicts.',
      400
    );
  }

  if (resolutionPolicy !== 'RETAIN_MONGODB') {
    throw new AppError(
      'Only RETAIN_MONGODB is permitted through this conflict resolution workflow.',
      400
    );
  }

  const analysis = await analyzeMasterSheetSync({ spreadsheetId, range });
  const unresolved = analysis.conflictingRecords.filter((c) => !c.resolved);

  if (unresolved.length === 0) {
    return {
      alreadyResolved: true,
      resolutionPolicy: 'RETAIN_MONGODB',
      spreadsheetId: analysis.spreadsheetId,
      resolvedCount: 0,
      totalResolvedCount: analysis.conflictingRecords.length,
      affectedRegisterNumbers: [],
      message:
        analysis.conflictingRecords.length === 0
          ? 'No conflicts exist between MongoDB Atlas and the Master Sheet.'
          : `All ${analysis.conflictingRecords.length} conflicts are already resolved under RETAIN_MONGODB.`,
    };
  }

  const resolvedMap = await loadResolvedConflictsMap();
  const resolvedAt = new Date().toISOString();
  const affectedRegisterNumbers = [];
  const preservedRawValues = [];

  for (const conflict of unresolved) {
    affectedRegisterNumbers.push(conflict.registerNumber);
    for (const d of conflict.diffs) {
      const key = conflictEntryKey(analysis.spreadsheetId, conflict.registerNumber, d.field);
      resolvedMap[key] = {
        resolutionPolicy: 'RETAIN_MONGODB',
        spreadsheetId: analysis.spreadsheetId,
        registerNumber: conflict.registerNumber,
        field: d.field,
        mongoValue: d.mongoValue ?? null,
        sheetValue: d.sheetValue ?? null,
        rawSheetValue: d.rawSheetValue ?? null,
        passingYear: d.passingYear ?? null,
        resolvedById: officerId,
        resolvedByName: officerName,
        resolvedAt,
      };
      preservedRawValues.push({
        registerNumber: conflict.registerNumber,
        field: d.field,
        mongoValue: d.mongoValue ?? null,
        rawSheetValue: d.rawSheetValue ?? null,
        passingYear: d.passingYear ?? null,
      });
    }
  }

  await saveResolvedConflictsMap(resolvedMap);

  await logAudit({
    officerId,
    action: 'MASTER_SHEET_CONFLICTS_RESOLVED',
    entityType: 'Student',
    entityId: analysis.spreadsheetId,
    details: {
      resolutionPolicy: 'RETAIN_MONGODB',
      spreadsheetId: analysis.spreadsheetId,
      spreadsheetTitle: analysis.spreadsheetTitle,
      sheetName: analysis.sheetName,
      conflictCount: affectedRegisterNumbers.length,
      affectedRegisterNumbers,
      preservedRawValues,
      officerId,
      resolvedAt,
    },
  });

  return {
    alreadyResolved: false,
    resolutionPolicy: 'RETAIN_MONGODB',
    spreadsheetId: analysis.spreadsheetId,
    resolvedCount: affectedRegisterNumbers.length,
    totalResolvedCount: analysis.conflictingRecords.length,
    affectedRegisterNumbers,
    resolvedAt,
    message: `Resolved ${affectedRegisterNumbers.length} conflict(s) by retaining existing MongoDB values.`,
  };
}

/**
 * Synchronizes student records from the connected Master Google Sheet without duplicating or silently overwriting.
 */
export async function importMasterStudentsFromSheet({
  spreadsheetId,
  range,
  officerId,
  overwriteConflicts = false,
}) {
  const analysis = await analyzeMasterSheetSync({ spreadsheetId, range });

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = analysis.unchangedRecords.length + analysis.duplicateInSheet.length;
  let failedCount = analysis.failedRows.length;
  const conflicts = [];
  const failures = analysis.failedRows.map((f) => `Row ${f.rowNumber}: ${f.reason}`);

  for (const item of analysis.newRecords) {
    try {
      await prisma.student.create({ data: item.data });
      createdCount += 1;
    } catch (err) {
      failedCount += 1;
      failures.push(`Row ${item.rowNumber} (${item.registerNumber}): ${err.message}`);
    }
  }

  for (const item of analysis.conflictingRecords) {
    if (overwriteConflicts === true) {
      try {
        await prisma.student.update({
          where: { id: item.existingId },
          data: item.data,
        });
        updatedCount += 1;
        conflicts.push(`Updated existing ${item.registerNumber} (${item.diffs.map((d) => d.field).join(', ')})`);
      } catch (err) {
        failedCount += 1;
        failures.push(`Row ${item.rowNumber} (${item.registerNumber}): ${err.message}`);
      }
    } else {
      skippedCount += 1;
      conflicts.push(`Preserved existing ${item.registerNumber} (${item.diffs.map((d) => d.field).join(', ')} conflict skipped)`);
    }
  }

  await saveMasterSheetConfig({
    spreadsheetId: analysis.spreadsheetId,
    range: analysis.range,
  });

  await logAudit({
    officerId,
    action: 'MASTER_SHEET_IMPORTED',
    entityType: 'Student',
    entityId: analysis.spreadsheetId,
    details: {
      spreadsheetId: analysis.spreadsheetId,
      spreadsheetTitle: analysis.spreadsheetTitle,
      sheetName: analysis.sheetName,
      range: analysis.range,
      overwriteConflicts: Boolean(overwriteConflicts),
      createdCount,
      updatedCount,
      skippedCount,
      failedCount,
    },
  });

  return {
    message: `Google Sheet sync complete: ${createdCount} imported, ${updatedCount} updated, ${skippedCount} skipped/preserved, ${failedCount} failed.`,
    spreadsheetId: analysis.spreadsheetId,
    spreadsheetTitle: analysis.spreadsheetTitle,
    sheetName: analysis.sheetName,
    range: analysis.range,
    createdCount,
    updatedCount,
    skippedCount,
    failedCount,
    conflicts: conflicts.slice(0, 20),
    skippedReasons: analysis.duplicateInSheet
      .slice(0, 10)
      .map((d) => `Row ${d.rowNumber}: duplicate register number ${d.registerNumber} in sheet`),
    failures: failures.slice(0, 10),
  };
}

function serializeResultRecord(r) {
  const s = r.student;
  return {
    registerNumber: s.registerNumber,
    name: s.name,
    department: s.department || '',
    email: s.email || '',
    tenthPercentage: s.tenthPercentage,
    twelfthPercentage: s.twelfthPercentage,
    diplomaPercentage: s.diplomaPercentage,
    cgpa: s.cgpa,
    activeArrears: s.activeArrears,
    backlogHistory: s.backlogHistory,
    skills: parseSkillsInput(s.skills).join(', '),
    status: r.status,
    explanation: r.explanation,
  };
}

/**
 * Exports an officer-approved analysis execution to a new 3-tab Google Sheet via Apps Script Web App.
 */
export async function exportAnalysisToGoogleSheet({ executionId, officerId, force = false }) {
  const execution = await prisma.analysisExecution.findUnique({
    where: { id: executionId },
    include: {
      company: true,
      results: {
        include: { student: true },
      },
    },
  });

  if (!execution) {
    throw new AppError('Analysis execution not found.', 404);
  }

  if (!execution.officerApproved) {
    throw new AppError(
      'Placement officer approval is required before generating or sharing a Google Sheet.',
      403
    );
  }

  if (execution.generatedSheetId && execution.generatedSheetUrl && !force) {
    return {
      alreadyExported: true,
      execution,
      spreadsheetId: execution.generatedSheetId,
      spreadsheetUrl: execution.generatedSheetUrl,
      counts: {
        eligible: execution.eligibleCount,
        ineligible: execution.ineligibleCount,
        manualVerification: execution.manualVerificationCount,
      },
      warnings: [],
    };
  }

  execution.results.sort((a, b) =>
    (a.student?.registerNumber || '').localeCompare(b.student?.registerNumber || '')
  );

  const eligible = execution.results
    .filter((r) => r.status === 'ELIGIBLE')
    .map(serializeResultRecord);
  const ineligible = execution.results
    .filter((r) => r.status === 'INELIGIBLE')
    .map(serializeResultRecord);
  const manualVerification = execution.results
    .filter((r) => r.status === 'MANUAL_VERIFICATION')
    .map(serializeResultRecord);

  const exported = await callAppsScriptPost({
    action: 'exportResults',
    body: {
      companyName: execution.company.name,
      jobRole: execution.company.jobRole,
      eligible,
      ineligible,
      manualVerification,
      shareWithEmail: env.googleShareWithEmail || '',
      shareRole: env.googleShareRole || 'writer',
      shareAnyoneWithLink: env.googleShareAnyoneWithLink,
    },
  });

  const masterConfig = await getMasterSheetConfig();
  if (masterConfig.spreadsheetId && exported.spreadsheetId === masterConfig.spreadsheetId) {
    throw new AppError('Safety check failed: exported spreadsheet ID matched Master Sheet ID.', 500);
  }

  const exportedAt = new Date();
  const updatedExecution = await prisma.analysisExecution.update({
    where: { id: executionId },
    data: {
      generatedSheetId: exported.spreadsheetId,
      generatedSheetUrl: exported.spreadsheetUrl,
      sheetGeneratedAt: exportedAt,
      status: 'SHEET_GENERATED',
    },
  });

  await logAudit({
    officerId,
    action: 'GOOGLE_SHEET_GENERATED',
    entityType: 'AnalysisExecution',
    entityId: executionId,
    details: {
      companyId: execution.companyId,
      analysisId: executionId,
      company: execution.company.name,
      jobRole: execution.company.jobRole,
      spreadsheetId: exported.spreadsheetId,
      spreadsheetUrl: exported.spreadsheetUrl,
      sheetGeneratedAt: exportedAt.toISOString(),
      eligibleCount: eligible.length,
      ineligibleCount: ineligible.length,
      manualCount: manualVerification.length,
      warnings: exported.warnings || [],
    },
  });

  return {
    alreadyExported: false,
    execution: updatedExecution,
    spreadsheetId: exported.spreadsheetId,
    spreadsheetUrl: exported.spreadsheetUrl,
    counts: {
      eligible: eligible.length,
      ineligible: ineligible.length,
      manualVerification: manualVerification.length,
    },
    warnings: exported.warnings || [],
  };
}

/**
 * Verifies that all 3 required result tabs exist and are readable in the exported Google Spreadsheet.
 */
export async function verifyExportedSheetTabs(spreadsheetId) {
  const tabs = ['Eligible Students', 'Ineligible Students', 'Manual Verification'];
  const verifiedTabs = [];
  for (const tab of tabs) {
    const res = await callAppsScriptGet({
      action: 'readMaster',
      params: { spreadsheetId, range: tab },
    });
    verifiedTabs.push({ tab, totalRows: res.totalRows || 0 });
  }
  return verifiedTabs;
}
