import { z } from 'zod';

const nullablePercentage = z
  .union([z.number().min(0).max(100), z.null()])
  .optional()
  .transform((v) => (v === undefined ? null : v));

const nullableCgpa = z
  .union([z.number().min(0).max(10), z.null()])
  .optional()
  .transform((v) => (v === undefined ? null : v));

const nullableNonNegInt = z
  .union([z.number().int().min(0), z.null()])
  .optional()
  .transform((v) => (v === undefined ? null : v));

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const registerOfficerSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(100),
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const studentInputSchema = z.object({
  registerNumber: z.string().trim().min(2, 'Register number is required').max(40),
  name: z.string().trim().min(2, 'Student name is required').max(120),
  email: z.union([z.string().trim().email(), z.literal(''), z.null()]).optional(),
  department: z.union([z.string().trim().max(30), z.null()]).optional(),
  tenthPercentage: nullablePercentage,
  twelfthPercentage: nullablePercentage,
  diplomaPercentage: nullablePercentage,
  cgpa: nullableCgpa,
  activeArrears: nullableNonNegInt,
  backlogHistory: nullableNonNegInt,
  domain: z.union([z.string().trim().max(100), z.null()]).optional(),
  skills: z.union([z.array(z.string().trim()), z.string(), z.null()]).optional(),
});

export const studentUpdateSchema = studentInputSchema.partial();

export const geminiCriteriaSchema = z.object({
  company: z.string().trim().min(1),
  minimum_tenth_percentage: nullablePercentage,
  minimum_twelfth_percentage: nullablePercentage,
  minimum_diploma_percentage: nullablePercentage,
  minimum_cgpa: nullableCgpa,
  eligible_departments: z
    .union([z.array(z.string().trim().min(1)), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v.map((d) => d.toUpperCase()) : null)),
  allow_active_arrears: z
    .union([z.boolean(), z.null()])
    .optional()
    .transform((v) => (v === undefined ? null : v)),
  max_backlog_history: nullableNonNegInt,
  required_skills: z
    .union([z.array(z.string().trim().min(1)), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const criteriaUpdateSchema = z.object({
  minimumTenthPercentage: nullablePercentage,
  minimumTwelfthPercentage: nullablePercentage,
  minimumDiplomaPercentage: nullablePercentage,
  minimumCgpa: nullableCgpa,
  eligibleDepartments: z
    .union([z.array(z.string().trim().min(1)), z.null()])
    .optional(),
  allowActiveArrears: z.union([z.boolean(), z.null()]).optional(),
  maxBacklogHistory: nullableNonNegInt,
  requiredSkills: z
    .union([z.array(z.string().trim().min(1)), z.null()])
    .optional(),
  isApproved: z.boolean().optional(),
});

export const sheetConnectSchema = z.object({
  spreadsheetId: z.string().trim().min(10, 'Valid Google Spreadsheet ID or URL is required'),
  range: z.string().trim().min(1).max(80).default('Students!A:K'),
});
