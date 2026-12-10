# PlacementPilot AI

**Autonomous Placement Eligibility & Management Agent**  
Built for the **Vlinder AI Agent Hackathon – Beyond the Chat Box**.

Repository: [https://github.com/MahaManisha/PlacementPilot-AI.git](https://github.com/MahaManisha/PlacementPilot-AI.git)

---

## Overview

PlacementPilot AI automates campus placement eligibility workflows for college placement officers. Whenever a company shares recruitment requirements (as pasted text or a text-based PDF), the agent extracts structured criteria using Google Gemini AI, allows the placement officer to review and approve those criteria, runs a deterministic backend eligibility engine across the master student database, enforces human-in-the-loop approval before data sharing, and exports categorized results into a brand-new 3-tab Google Spreadsheet with full execution audit logs.

### End-to-End Autonomous Workflow

```text
Master Student DB (MongoDB Atlas + Google Sheets Sync)
        │
        ▼
Company Intake (Text / PDF Document Upload)
        │
        ▼
Gemini AI Criteria Extraction (Untrusted Input Guard + Strict Zod Schema)
        │
        ▼
Placement Officer Review & Criteria Approval
        │
        ▼
Deterministic Eligibility Engine
  ├── ELIGIBLE
  ├── INELIGIBLE (with exact failure reasons)
  └── MANUAL_VERIFICATION (missing / ambiguous records)
        │
        ▼
Human-in-the-Loop Result Approval Gate
        │
        ▼
Google Sheets Export (3 Tabs: Eligible / Ineligible / Manual Verification)
        │
        ▼
Execution History & Immutable Audit Log
```

---

## Technology Stack

- **Frontend**: React 18, Vite, Tailwind CSS, Lucide React, Recharts, React Router
- **Backend**: Node.js, Express.js, Zod, Multer, `pdf-parse`, JWT (`jsonwebtoken`), `bcryptjs`, Helmet
- **Database**: MongoDB Atlas with Prisma ORM (`@prisma/client` v5.22)
- **AI**: Google Gemini API (`@google/genai`, configurable free-tier model, default `gemini-3.5-flash-lite`)
- **Spreadsheets**: Google Sheets API v4 & Google Drive API v3 (`googleapis`)

---

## Project Structure

```text
PlacementPilot AI/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── prisma/
│   │   ├── schema.prisma         # PlacementOfficer, Student, Company, EligibilityCriteria,
│   │   │                         # AnalysisExecution, EligibilityResult, AuditLog, AppSetting
│   │   └── seed.js               # Initializes the default placement officer account
│   └── src/
│       ├── index.js              # Express API entry point
│       ├── config/
│       │   ├── env.js
│       │   └── prisma.js
│       ├── middleware/
│       │   ├── auth.js
│       │   ├── errorHandler.js
│       │   └── upload.js
│       ├── routes/
│       │   ├── auth.routes.js
│       │   ├── dashboard.routes.js
│       │   ├── students.routes.js
│       │   ├── companies.routes.js
│       │   ├── analysis.routes.js
│       │   └── audit.routes.js
│       ├── services/
│       │   ├── audit.service.js
│       │   ├── eligibility.service.js
│       │   ├── gemini.service.js
│       │   ├── pdf.service.js
│       │   └── sheets.service.js
│       ├── utils/
│       │   └── studentValidation.js
│       └── validators/
│           └── schemas.js
└── frontend/
    ├── package.json
    ├── index.html
    ├── vite.config.js
    ├── tailwind.config.js
    └── src/
        ├── App.jsx
        ├── index.css
        ├── api/client.js
        ├── context/AuthContext.jsx
        ├── components/
        │   ├── Layout.jsx
        │   ├── Modal.jsx
        │   ├── StatCard.jsx
        │   └── StatusBadge.jsx
        └── pages/
            ├── Login.jsx
            ├── Dashboard.jsx
            ├── Students.jsx
            ├── Companies.jsx
            ├── Analysis.jsx
            ├── Results.jsx
            └── History.jsx
```

---

## Quick Start

### 1. Install Dependencies

```bash
npm run install:all
```

### 2. Configure Environment Variables

Copy `backend/.env.example` to `backend/.env` and fill in your credentials:

```bash
cp backend/.env.example backend/.env
```

Key variables in `backend/.env`:
- `DATABASE_URL`: MongoDB Atlas connection string (`mongodb+srv://placementpilot_user:<PASSWORD>@cluster0.gse3wum.mongodb.net/placementpilot?retryWrites=true&w=majority&appName=Cluster0`)
- `JWT_SECRET`: Secret key for signing officer JWT sessions
- `GEMINI_API_KEY`: Your Google Gemini API key from [Google AI Studio](https://aistudio.google.com/)
- `GEMINI_MODEL`: Configurable Gemini model (default `gemini-3.5-flash-lite`)
- `GOOGLE_CREDENTIALS_PATH`: Path to your Google Service Account JSON key file (e.g. `./google-credentials.json`)
- `GOOGLE_MASTER_SHEET_ID`: Default Master Student Google Sheet ID (can also be connected from the UI)

### 3. Connect MongoDB Atlas & Initialize Officer Account

1. In MongoDB Atlas (`Cluster0` · `cluster0.gse3wum.mongodb.net`), ensure database user `placementpilot_user` has read/write access to database `placementpilot` and your IP is allowed under **Network Access**.
2. Set `DATABASE_URL` in `backend/.env` with your Atlas SRV connection string (including database name `/placementpilot`).
3. Generate the Prisma client, sync indexes/collections, and seed the default Placement Officer account:

```bash
npm --prefix backend run db:generate
npm run db:push
npm run db:seed
```

The seed script creates the default Placement Officer account (`officer@placementpilot.edu` / `PlacementAdmin@2026`) without any synthetic student or company records.

### 4. Run Backend & Frontend

In two terminals:

```bash
# Terminal 1 (Backend on http://localhost:5000)
npm run dev:backend

# Terminal 2 (Frontend on http://localhost:5173)
npm run dev:frontend
```

---

## Google Cloud & Google Sheets Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Enable both **Google Sheets API** and **Google Drive API**.
3. Navigate to **IAM & Admin → Service Accounts** and create a Service Account (e.g., `placementpilot-sheets`).
4. Create a JSON key for the service account and save it to `backend/google-credentials.json` (never commit this file; it is git-ignored).
5. Create your **Master Student Google Spreadsheet** with a sheet named `Students` and columns:
   `Register Number | Name | Email | Department | 10th % | 12th % | Diploma % | CGPA | Active Arrears | Backlog History | Skills`
6. Click **Share** on your Master Google Sheet and share it (**Viewer** access) with the service account's `client_email` (e.g. `placementpilot-sheets@your-project.iam.gserviceaccount.com`).
7. In PlacementPilot AI → **Student Management → Google Sheets Import**, paste your Master Sheet URL or ID and click **Import Students Now**.
8. Optionally set `GOOGLE_SHARE_WITH_EMAIL=you@domain.com` in `backend/.env` so newly generated company result spreadsheets are automatically shared with your personal/officer Google account.

---

## Security & Safety Design

- **No Secrets in Frontend**: All API keys (`GEMINI_API_KEY`, service account keys, `JWT_SECRET`) remain strictly on the backend.
- **Prompt Injection Defense**: Uploaded recruitment texts and PDFs are treated as untrusted data wrapped in `<UNTRUSTED_COMPANY_DOCUMENT>` delimiters with strict system instructions and Zod schema validation.
- **No AI Hallucinated Rules**: Gemini is instructed to emit `null` for unspecified criteria; deterministic backend logic handles all student eligibility evaluations.
- **Missing Data Protection**: Missing academic values are never treated as passing — they trigger `MANUAL_VERIFICATION`.
- **Human-in-the-Loop Gate**: Results cannot be exported to Google Sheets (`403 Forbidden`) until the placement officer explicitly approves the execution.
- **Audit Trail**: Every login, sheet import, AI extraction, criteria approval, analysis run, result approval, and Google Sheet export is logged in `AuditLog`.
