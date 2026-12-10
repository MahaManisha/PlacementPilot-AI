import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',

  jwtSecret: process.env.JWT_SECRET || 'placementpilot-local-dev-secret-key-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',

  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),

  googleAppsScriptUrl: (process.env.GOOGLE_APPS_SCRIPT_URL || '').trim(),
  appsScriptSecret: (process.env.APPS_SCRIPT_SECRET || '').trim(),

  googleMasterSheetId: (process.env.GOOGLE_MASTER_SHEET_ID || '').trim(),
  googleMasterSheetRange: (process.env.GOOGLE_MASTER_SHEET_RANGE || 'Students!A:K').trim(),
  googleShareWithEmail: (process.env.GOOGLE_SHARE_WITH_EMAIL || '').trim(),
  googleShareRole: (process.env.GOOGLE_SHARE_ROLE || 'writer').trim(),
  googleShareAnyoneWithLink: process.env.GOOGLE_SHARE_ANYONE_WITH_LINK === 'true',

  workflowMode: (process.env.WORKFLOW_MODE || 'AUTOMATIC_MODE').trim(),
};
