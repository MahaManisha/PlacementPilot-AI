import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { google } from 'googleapis';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  normalizeDepartment,
  parseSkillsInput,
  validateStudentRecord,
} from '../utils/studentValidation.js';
import { logAudit } from './audit.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '../..');

const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];

export function extractSpreadsheetId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const urlMatch = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch) return urlMatch[1];
  return raw;
}

function loadServiceAccountCredentials() {
  if (env.googleServiceAccountJson) {
    try {
      const parsed = JSON.parse(env.googleServiceAccountJson);
      if (parsed.client_email && parsed.private_key) {
        return {
          mode: 'GOOGLE_SERVICE_ACCOUNT_JSON',
          credentials: parsed,
        };
      }
    } catch (err) {
      return { mode: 'INVALID_JSON', error: err.message, credentials: null };
    }
  }

  if (env.googleCredentialsPath) {
    const resolved = path.isAbsolute(env.googleCredentialsPath)
      ? env.googleCredentialsPath
      : path.resolve(BACKEND_ROOT, env.googleCredentialsPath);

    if (fs.existsSync(resolved)) {
      try {
        const raw = fs.readFileSync(resolved, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed.client_email && parsed.private_key) {
          return {
            mode: 'GOOGLE_CREDENTIALS_PATH',
            credentials: parsed,
          };
        }
      } catch (err) {
        return { mode: 'INVALID_FILE', error: err.message, credentials: null };
      }
    }
  }

  if (env.googleServiceAccountEmail && env.googleServiceAccountPrivateKey) {
    return {
      mode: 'ENV_EMAIL_KEY',
      credentials: {
        client_email: env.googleServiceAccountEmail,
        private_key: env.googleServiceAccountPrivateKey.replace(/\\n/g, '\n'),
      },
    };
  }

  return { mode: 'UNCONFIGURED', credentials: null };
}

export function getGoogleConfigStatus() {
  const loaded = loadServiceAccountCredentials();
  return {
    configured: Boolean(loaded.credentials),
    mode: loaded.mode,
    serviceAccountEmail: loaded.credentials?.client_email || null,
    error: loaded.error || null,
  };
}

function getGoogleAuthClient() {
  const loaded = loadServiceAccountCredentials();
  if (!loaded.credentials) {
    throw new AppError(
      'Google Sheets API credentials are not configured. Provide a Google Service Account key file (GOOGLE_CREDENTIALS_PATH) or credentials in backend/.env.',
      503
    );
  }

  return new google.auth.GoogleAuth({
    credentials: loaded.credentials,
    scopes: SCOPES,
  });
}

export async function getMasterSheetConfig() {
  const [idSetting, rangeSetting] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: 'MASTER_SHEET_ID' } }),
    prisma.appSetting.findUnique({ where: { key: 'MASTER_SHEET_RANGE' } }),
  ]);

  return {
    spreadsheetId: idSetting?.value || env.googleMasterSheetId || '',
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
  if (!s || /^(-|na|n\/a|null|none|tbd)$/i.test(s)) return null;
  const cleaned = s.replace(/%$/, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseOptionalInt(val) {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s || /^(-|na|n\/a|null|none|tbd)$/i.test(s)) return null;
  const num = Number(s);
  return Number.isInteger(num) ? num : Number.isFinite(num) ? Math.trunc(num) : null;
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

  const registerNumber = get([
    'registernumber',
    'regno',
    'register',
    'rollno',
    'rollnumber',
    'studentid',
    'id',
  ]).toUpperCase();
  const name = get(['studentname', 'name', 'fullname']);
  const email = get(['email', 'emailaddress', 'mail']).toLowerCase() || null;
  const department = normalizeDepartment(get(['department', 'dept', 'branch', 'stream']));
  const tenthPercentage = parseOptionalFloat(
    get(['10th', '10thpercentage', 'tenth', 'tenthpercentage', 'sslc', 'class10'])
  );
  const twelfthPercentage = parseOptionalFloat(
    get(['12th', '12thpercentage', 'twelfth', 'twelfthpercentage', 'hsc', 'class12'])
  );
  const diplomaPercentage = parseOptionalFloat(
    get(['diploma', 'diplomapercentage', 'diplomamarks'])
  );
  const cgpa = parseOptionalFloat(get(['cgpa', 'gpa', 'overallcgpa']));
  const activeArrears = parseOptionalInt(
    get(['activearrears', 'arrears', 'standingarrears', 'currentarrears', 'activebacklogs'])
  );
  const backlogHistory = parseOptionalInt(
    get(['backloghistory', 'historyofarrears', 'totalbacklogs', 'pastarrears'])
  );
  const skillsRaw = get(['skills', 'technicalskills', 'keyskills']);
  const skills = parseSkillsInput(skillsRaw);

  return {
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
    skills: JSON.stringify(skills),
  };
}

/**
 * Reads student records from the connected Master Google Sheet without modifying it.
 */
export async function importMasterStudentsFromSheet({ spreadsheetId, range, officerId }) {
  const saved = await getMasterSheetConfig();
  const targetId = extractSpreadsheetId(spreadsheetId || saved.spreadsheetId);
  const targetRange = range || saved.range || 'Students!A:K';

  if (!targetId) {
    throw new AppError('No Master Google Sheet ID is configured. Connect a spreadsheet first.', 400);
  }

  const auth = getGoogleAuthClient();
  const sheets = google.sheets({ version: 'v4', auth });

  let response;
  try {
    response = await sheets.spreadsheets.values.get({
      spreadsheetId: targetId,
      range: targetRange,
    });
  } catch (err) {
    throw new AppError(
      `Failed to read Master Google Sheet (${targetId}): ${err.message}. Ensure the sheet exists, the range "${targetRange}" is valid, and it is shared with the service account email.`,
      502
    );
  }

  const rows = response.data?.values || [];
  if (rows.length < 2) {
    throw new AppError(
      'Master Google Sheet returned no student data rows (expected a header row plus student rows).',
      400
    );
  }

  const headers = rows[0].map(normalizeHeader);
  const dataRows = rows.slice(1);

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const skippedReasons = [];

  for (let idx = 0; idx < dataRows.length; idx++) {
    const row = dataRows[idx];
    if (!row || row.every((cell) => !String(cell || '').trim())) {
      continue; // Skip blank rows
    }

    const mapped = mapRowToStudent(headers, row);
    if (!mapped.registerNumber || !mapped.name) {
      skippedCount += 1;
      skippedReasons.push(`Row ${idx + 2}: missing register number or name`);
      continue;
    }

    const validation = validateStudentRecord(mapped);
    const existing = await prisma.student.findUnique({
      where: { registerNumber: mapped.registerNumber },
    });

    const data = {
      ...mapped,
      source: 'GOOGLE_SHEETS',
      validationStatus: validation.validationStatus,
      validationIssues: JSON.stringify(validation.validationIssues),
    };

    if (existing) {
      await prisma.student.update({
        where: { id: existing.id },
        data,
      });
      updatedCount += 1;
    } else {
      await prisma.student.create({ data });
      createdCount += 1;
    }
  }

  // Persist the successfully read sheet config
  await saveMasterSheetConfig({ spreadsheetId: targetId, range: targetRange });

  await logAudit({
    officerId,
    action: 'MASTER_SHEET_IMPORTED',
    entityType: 'Student',
    entityId: targetId,
    details: {
      spreadsheetId: targetId,
      range: targetRange,
      createdCount,
      updatedCount,
      skippedCount,
    },
  });

  return {
    message: `Imported students from Google Sheet (${createdCount} created, ${updatedCount} updated, ${skippedCount} skipped).`,
    spreadsheetId: targetId,
    range: targetRange,
    createdCount,
    updatedCount,
    skippedCount,
    skippedReasons: skippedReasons.slice(0, 10),
  };
}

function buildResultRows(results) {
  const headers = [
    'Register Number',
    'Student Name',
    'Email',
    'Department',
    '10th %',
    '12th %',
    'Diploma %',
    'CGPA',
    'Active Arrears',
    'Backlog History',
    'Skills',
    'Eligibility Status',
    'Decision Reason',
  ];

  const rows = results.map((r) => {
    const s = r.student;
    const skills = parseSkillsInput(s.skills).join(', ');
    return [
      s.registerNumber,
      s.name,
      s.email || '',
      s.department || '',
      s.tenthPercentage ?? '',
      s.twelfthPercentage ?? '',
      s.diplomaPercentage ?? '',
      s.cgpa ?? '',
      s.activeArrears ?? '',
      s.backlogHistory ?? '',
      skills,
      r.status,
      r.explanation,
    ];
  });

  return [headers, ...rows];
}

/**
 * Creates a brand-new Google Spreadsheet with 3 tabs for an approved analysis execution.
 */
export async function exportAnalysisToGoogleSheet({ executionId, officerId }) {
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

  execution.results.sort((a, b) =>
    (a.student?.registerNumber || '').localeCompare(b.student?.registerNumber || '')
  );

  if (!execution.officerApproved) {
    throw new AppError(
      'Placement officer approval is required before generating or sharing a Google Sheet.',
      403
    );
  }

  const auth = getGoogleAuthClient();
  const sheets = google.sheets({ version: 'v4', auth });
  const drive = google.drive({ version: 'v3', auth });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const title = `PlacementPilot - ${execution.company.name} (${execution.company.jobRole}) - ${dateStamp}`;

  let createdSpreadsheet;
  try {
    createdSpreadsheet = await sheets.spreadsheets.create({
      requestBody: {
        properties: { title },
        sheets: [
          { properties: { title: 'Eligible Students', gridProperties: { frozenRowCount: 1 } } },
          { properties: { title: 'Ineligible Students', gridProperties: { frozenRowCount: 1 } } },
          { properties: { title: 'Manual Verification', gridProperties: { frozenRowCount: 1 } } },
        ],
      },
    });
  } catch (err) {
    throw new AppError(`Failed to create Google Spreadsheet: ${err.message}`, 502);
  }

  const spreadsheetId = createdSpreadsheet.data.spreadsheetId;
  const spreadsheetUrl = createdSpreadsheet.data.spreadsheetUrl;
  const sheetIds = (createdSpreadsheet.data.sheets || []).map((s) => s.properties.sheetId);

  const eligibleRows = buildResultRows(
    execution.results.filter((r) => r.status === 'ELIGIBLE')
  );
  const ineligibleRows = buildResultRows(
    execution.results.filter((r) => r.status === 'INELIGIBLE')
  );
  const manualRows = buildResultRows(
    execution.results.filter((r) => r.status === 'MANUAL_VERIFICATION')
  );

  try {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: "'Eligible Students'!A1", values: eligibleRows },
          { range: "'Ineligible Students'!A1", values: ineligibleRows },
          { range: "'Manual Verification'!A1", values: manualRows },
        ],
      },
    });

    // Format headers (dark navy background + bold white text) and auto-resize columns
    const styleRequests = sheetIds.flatMap((sheetId) => [
      {
        repeatCell: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.08, green: 0.12, blue: 0.24 },
              textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat)',
        },
      },
      {
        autoResizeDimensions: {
          dimensions: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 13 },
        },
      },
    ]);

    if (styleRequests.length > 0) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: styleRequests },
      });
    }
  } catch (err) {
    throw new AppError(
      `Spreadsheet created (${spreadsheetId}) but failed while writing rows: ${err.message}`,
      502
    );
  }

  // Optional sharing permissions via Google Drive API
  const sharedWarnings = [];
  if (env.googleShareWithEmail) {
    try {
      await drive.permissions.create({
        fileId: spreadsheetId,
        requestBody: {
          type: 'user',
          role: env.googleShareRole || 'writer',
          emailAddress: env.googleShareWithEmail,
        },
        sendNotificationEmail: false,
      });
    } catch (err) {
      sharedWarnings.push(`Could not share with ${env.googleShareWithEmail}: ${err.message}`);
    }
  }

  if (env.googleShareAnyoneWithLink) {
    try {
      await drive.permissions.create({
        fileId: spreadsheetId,
        requestBody: {
          type: 'anyone',
          role: 'reader',
        },
      });
    } catch (err) {
      sharedWarnings.push(`Could not enable link sharing: ${err.message}`);
    }
  }

  const updatedExecution = await prisma.analysisExecution.update({
    where: { id: executionId },
    data: {
      generatedSheetId: spreadsheetId,
      generatedSheetUrl: spreadsheetUrl,
      status: 'SHEET_GENERATED',
    },
  });

  await logAudit({
    officerId,
    action: 'GOOGLE_SHEET_GENERATED',
    entityType: 'AnalysisExecution',
    entityId: executionId,
    details: {
      company: execution.company.name,
      spreadsheetId,
      spreadsheetUrl,
      eligibleCount: eligibleRows.length - 1,
      ineligibleCount: ineligibleRows.length - 1,
      manualCount: manualRows.length - 1,
      sharedWarnings,
    },
  });

  return {
    execution: updatedExecution,
    spreadsheetId,
    spreadsheetUrl,
    counts: {
      eligible: eligibleRows.length - 1,
      ineligible: ineligibleRows.length - 1,
      manualVerification: manualRows.length - 1,
    },
    warnings: sharedWarnings,
  };
}
