/**
 * PlacementPilot AI — Google Apps Script Web App
 *
 * Bridges the PlacementPilot Node.js backend to Google Sheets using
 * SpreadsheetApp and DriveApp without Google Cloud Service Account JSON keys.
 *
 * Script Property Required (Project Settings -> Script Properties):
 *   APPS_SCRIPT_SECRET = <strong random secret matching backend/.env>
 */

var RESULT_HEADERS = [
  'Register Number',
  'Student Name',
  'Department',
  'Email',
  '10th %',
  '12th %',
  'Diploma %',
  'CGPA',
  'Active Arrears',
  'Historical Backlogs',
  'Skills',
  'Eligibility Status',
  'Decision Explanation',
];

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function constantTimeEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function verifySecret(providedSecret) {
  var expected = PropertiesService.getScriptProperties().getProperty('APPS_SCRIPT_SECRET');
  if (!expected || !String(expected).trim()) {
    console.error('APPS_SCRIPT_SECRET is not configured in Script Properties.');
    return {
      ok: false,
      error: 'APPS_SCRIPT_SECRET is not configured in Google Apps Script Properties.',
    };
  }
  if (!constantTimeEquals(String(providedSecret || '').trim(), String(expected).trim())) {
    console.warn('Rejected unauthorized request with invalid shared secret.');
    return { ok: false, error: 'Unauthorized: invalid Apps Script shared secret.' };
  }
  return { ok: true };
}

function parseSheetNameFromRange(rangeOrSheet) {
  var raw = String(rangeOrSheet || '').trim();
  if (!raw) return '';
  var bangIdx = raw.indexOf('!');
  var sheetPart = bangIdx >= 0 ? raw.slice(0, bangIdx) : raw;
  return sheetPart.replace(/^'+|'+$/g, '').trim();
}

function normalizeCellValue(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return val;
}

function handleHealth() {
  return {
    ok: true,
    service: 'PlacementPilot AI Apps Script Web App',
    timestamp: new Date().toISOString(),
  };
}

function handleReadMaster(params) {
  var spreadsheetId = String(params.spreadsheetId || '').trim();
  if (!spreadsheetId) {
    return { ok: false, error: 'Missing required parameter: spreadsheetId' };
  }

  var ss;
  try {
    ss = SpreadsheetApp.openById(spreadsheetId);
  } catch (err) {
    return {
      ok: false,
      error: 'Unable to open spreadsheet (' + spreadsheetId + '): ' + err.message,
    };
  }

  var requestedSheetName = parseSheetNameFromRange(params.sheetName || params.range);
  var sheet = requestedSheetName ? ss.getSheetByName(requestedSheetName) : ss.getSheets()[0];

  if (!sheet) {
    return {
      ok: false,
      error:
        'Worksheet "' +
        requestedSheetName +
        '" was not found in "' +
        ss.getName() +
        '". Available sheets: ' +
        ss.getSheets()
          .map(function (s) {
            return s.getName();
          })
          .join(', '),
    };
  }

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) {
    return {
      ok: true,
      spreadsheetId: spreadsheetId,
      spreadsheetTitle: ss.getName(),
      sheetName: sheet.getName(),
      totalRows: 0,
      rows: [],
    };
  }

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var cleanRows = values.map(function (row) {
    return row.map(normalizeCellValue);
  });

  console.log(
    'readMaster succeeded: spreadsheetId=' +
      spreadsheetId +
      ', sheet=' +
      sheet.getName() +
      ', rows=' +
      cleanRows.length
  );

  return {
    ok: true,
    spreadsheetId: spreadsheetId,
    spreadsheetTitle: ss.getName(),
    sheetName: sheet.getName(),
    totalRows: cleanRows.length,
    rows: cleanRows,
  };
}

function writeCategoryTab(sheet, records) {
  var rows = [RESULT_HEADERS];
  if (Array.isArray(records)) {
    for (var i = 0; i < records.length; i++) {
      var r = records[i] || {};
      rows.push([
        r.registerNumber || '',
        r.name || '',
        r.department || '',
        r.email || '',
        r.tenthPercentage !== null && r.tenthPercentage !== undefined ? r.tenthPercentage : '',
        r.twelfthPercentage !== null && r.twelfthPercentage !== undefined
          ? r.twelfthPercentage
          : '',
        r.diplomaPercentage !== null && r.diplomaPercentage !== undefined
          ? r.diplomaPercentage
          : '',
        r.cgpa !== null && r.cgpa !== undefined ? r.cgpa : '',
        r.activeArrears !== null && r.activeArrears !== undefined ? r.activeArrears : '',
        r.backlogHistory !== null && r.backlogHistory !== undefined ? r.backlogHistory : '',
        r.skills || '',
        r.status || '',
        r.explanation || '',
      ]);
    }
  }

  sheet.getRange(1, 1, rows.length, RESULT_HEADERS.length).setValues(rows);
  sheet.setFrozenRows(1);

  var headerRange = sheet.getRange(1, 1, 1, RESULT_HEADERS.length);
  headerRange.setBackground('#141E3D');
  headerRange.setFontColor('#FFFFFF');
  headerRange.setFontWeight('bold');

  for (var col = 1; col <= RESULT_HEADERS.length; col++) {
    sheet.autoResizeColumn(col);
  }
}

function handleExportResults(body) {
  var companyName = String(body.companyName || '').trim();
  var jobRole = String(body.jobRole || '').trim();
  if (!companyName || !jobRole) {
    return { ok: false, error: 'Missing required fields: companyName and jobRole' };
  }

  var eligible = Array.isArray(body.eligible) ? body.eligible : [];
  var ineligible = Array.isArray(body.ineligible) ? body.ineligible : [];
  var manualVerification = Array.isArray(body.manualVerification) ? body.manualVerification : [];

  var dateStamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var title = 'PlacementPilot - ' + companyName + ' - ' + jobRole + ' - ' + dateStamp;

  var ss = SpreadsheetApp.create(title);
  var spreadsheetId = ss.getId();
  var spreadsheetUrl = ss.getUrl();

  var eligibleSheet = ss.getSheets()[0];
  eligibleSheet.setName('Eligible Students');
  writeCategoryTab(eligibleSheet, eligible);

  var ineligibleSheet = ss.insertSheet('Ineligible Students');
  writeCategoryTab(ineligibleSheet, ineligible);

  var manualSheet = ss.insertSheet('Manual Verification');
  writeCategoryTab(manualSheet, manualVerification);

  var warnings = [];
  var shareWithEmail = String(body.shareWithEmail || '').trim();
  var shareRole = String(body.shareRole || 'writer').toLowerCase();
  var shareAnyoneWithLink = body.shareAnyoneWithLink === true;

  try {
    var file = DriveApp.getFileById(spreadsheetId);
    if (shareWithEmail) {
      if (shareRole === 'reader' || shareRole === 'viewer') {
        file.addViewer(shareWithEmail);
      } else {
        file.addEditor(shareWithEmail);
      }
    }
    if (shareAnyoneWithLink) {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    }
  } catch (shareErr) {
    warnings.push('Drive sharing warning: ' + shareErr.message);
  }

  console.log(
    'exportResults succeeded: spreadsheetId=' +
      spreadsheetId +
      ', eligible=' +
      eligible.length +
      ', ineligible=' +
      ineligible.length +
      ', manual=' +
      manualVerification.length
  );

  return {
    ok: true,
    spreadsheetId: spreadsheetId,
    spreadsheetUrl: spreadsheetUrl,
    title: title,
    tabs: ['Eligible Students', 'Ineligible Students', 'Manual Verification'],
    counts: {
      eligible: eligible.length,
      ineligible: ineligible.length,
      manualVerification: manualVerification.length,
    },
    warnings: warnings,
  };
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var auth = verifySecret(params.secret);
    if (!auth.ok) return jsonResponse(auth);

    var action = String(params.action || 'health').trim();
    if (action === 'health') {
      return jsonResponse(handleHealth());
    }
    if (action === 'readMaster') {
      return jsonResponse(handleReadMaster(params));
    }

    return jsonResponse({ ok: false, error: 'Unsupported GET action: ' + action });
  } catch (err) {
    console.error('doGet error: ' + err.message);
    return jsonResponse({ ok: false, error: err.message || 'Internal Apps Script error' });
  }
}

function doPost(e) {
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);

    var auth = verifySecret(body.secret);
    if (!auth.ok) return jsonResponse(auth);

    var action = String(body.action || '').trim();
    if (action === 'health') {
      return jsonResponse(handleHealth());
    }
    if (action === 'readMaster') {
      return jsonResponse(handleReadMaster(body));
    }
    if (action === 'exportResults') {
      return jsonResponse(handleExportResults(body));
    }

    return jsonResponse({ ok: false, error: 'Unsupported POST action: ' + action });
  } catch (err) {
    console.error('doPost error: ' + err.message);
    return jsonResponse({ ok: false, error: err.message || 'Internal Apps Script error' });
  }
}
