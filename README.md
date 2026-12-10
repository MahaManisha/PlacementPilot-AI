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
- **Spreadsheets**: Google Apps Script Web App (`Code.gs` using `SpreadsheetApp` & `DriveApp`)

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
- `GOOGLE_APPS_SCRIPT_URL`: Deployed Google Apps Script Web App `/exec` URL
- `APPS_SCRIPT_SECRET`: Shared secret matching `APPS_SCRIPT_SECRET` in Apps Script Properties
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

## Google Apps Script Web App Setup (`Code.gs`)

PlacementPilot AI integrates with Google Sheets and Google Drive via an authenticated **Google Apps Script Web App** — no Google Cloud Service Account JSON credentials required.

1. Open [Google Apps Script](https://script.google.com/) and click **New project**.
2. Name the project `PlacementPilot Sheets Bridge`.
3. Replace the default `Code.gs` contents with [`google-apps-script/Code.gs`](google-apps-script/Code.gs).
4. Open **Project Settings → Script Properties → Add script property**:
   - **Property**: `APPS_SCRIPT_SECRET`
   - **Value**: A strong random secret string (e.g. generated with `openssl rand -hex 24`).
5. Click **Deploy → New deployment**:
   - **Select type**: Web app
   - **Execute as**: `Me`
   - **Who has access**: `Anyone` *(required so your Node.js backend can reach the endpoint; every request is verified using `APPS_SCRIPT_SECRET`)*
6. Authorize the requested `SpreadsheetApp` and `DriveApp` permissions when prompted and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
7. Set `GOOGLE_APPS_SCRIPT_URL`, `APPS_SCRIPT_SECRET` (same secret), and optionally `GOOGLE_MASTER_SHEET_ID` in `backend/.env`.
8. Ensure your **Master Student Google Spreadsheet** has a header row (`Register Number`, `Student Name`, `Department`, `Email`, `10th %`, `12th %`, `Diploma %`, `CGPA`, `Active Arrears`, `Historical Backlogs`, `Skills`), then connect it in **Student Management → Google Sheets Import**.
9. Optionally set `GOOGLE_SHARE_WITH_EMAIL` or `GOOGLE_SHARE_ANYONE_WITH_LINK=true` in `backend/.env` for generated company result spreadsheets.

---

## Security & Safety Design

- **No Secrets in Frontend**: All API keys (`GEMINI_API_KEY`, `APPS_SCRIPT_SECRET`, `GOOGLE_APPS_SCRIPT_URL`, `JWT_SECRET`) remain strictly on the backend.
- **Prompt Injection Defense**: Uploaded recruitment texts and PDFs are treated as untrusted data wrapped in `<UNTRUSTED_COMPANY_DOCUMENT>` delimiters with strict system instructions and Zod schema validation.
- **No AI Hallucinated Rules**: Gemini is instructed to emit `null` for unspecified criteria; deterministic backend logic handles all student eligibility evaluations.
- **Missing Data Protection**: Missing academic values are never treated as passing — they trigger `MANUAL_VERIFICATION`.
- **Human-in-the-Loop Gate**: Results cannot be exported to Google Sheets (`403 Forbidden`) until the placement officer explicitly approves the execution.
- **Audit Trail**: Every login, sheet import, AI extraction, criteria approval, analysis run, result approval, and Google Sheet export is logged in `AuditLog`.
