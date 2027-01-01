# MEDORY: setup and operations guide

Staff find a patient by Patient ID, name, phone or ABHA and see an organised timeline of consultations, prescriptions,
lab reports, admissions and documents. Clinical records are visible only to the patient's care team (or through audited
emergency access); patients see their own record, control consent and sharing, and see everyone who looked.

One app, one container: FastAPI serves the API (`/api/*`) and the built React frontend (everything else) from the same
origin, backed by PostgreSQL. **Read [SECURITY.md](../SECURITY.md) before using real patient data.**

## Deploy on Render + Neon (free tiers, about 10 minutes)

1. **Database.** Create a project at [neon.tech](https://neon.tech) and copy its connection string
   (`postgresql://…neon.tech/neondb?sslmode=require`).
2. **Code.** Push this repo to GitHub, with the branch you want to run merged into `master`.
3. **Service.** Render → **New → Blueprint** → choose the repo. [`render.yaml`](../render.yaml) creates the web service and
   asks for two values: `DATABASE_URL` (the Neon string) and `ADMIN_EMAIL` (your email).
4. **Secrets.** When the deploy is live, open the service → **Environment** and copy:
   - `ADMIN_PASSWORD`: generated; your first sign-in.
   - `DATA_ENCRYPTION_KEY`: generated; **store it in a password manager now**. Without it, encrypted records can't be
     recovered, even from database backups.
5. **First sign-in.** Visit your URL → *Staff sign in* with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. You'll set your own
   password, then scan a QR code with an authenticator app (two-step sign-in is required in production).
6. **Team.** **Admin → Staff accounts → Add staff account** for each person (they set their own password and
   authenticator on first sign-in). Set `ALLOW_REGISTRATION=false` if you don't want account requests.

HTTPS, secure cookies, database migrations (run on every start), the health check (`/api/health`) and file storage
(encrypted, in PostgreSQL) are automatic. The free plans are for evaluation: for real patient data use paid plans with
backups, and sign the hosting agreements listed in SECURITY.md.

**Upgrading an existing deployment:** add `DATA_ENCRYPTION_KEY` (32+ random characters:
`python -c "import secrets; print(secrets.token_urlsafe(32))"`) under Environment **before** deploying, and keep a copy.
On start-up the migrations encrypt existing data; staff are asked to set up an authenticator; existing doctors and nurses
keep access to existing patients for 30 days while you assign care teams.

**Self-hosting with Docker:** create a `.env` file next to `docker-compose.yml`, set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and
`DATA_ENCRYPTION_KEY`, then `docker compose up --build` → http://localhost:8000 (put HTTPS in front for real use).

### Settings (Render → Environment)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. Without it (local dev) the app uses `backend/medory.db` (SQLite). |
| `DATA_ENCRYPTION_KEY` | **Required in production.** Encrypts clinical fields and files and keys the audit chain. Never change or lose it. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First administrator, created only when there are no users yet. |
| `REQUIRE_MFA` (on in production) | Staff must use an authenticator app (TOTP). |
| `CARE_TEAM_REQUIRED` (true), `CARE_ASSIGNMENT_DAYS` (30), `BREAK_GLASS_MINUTES` (60) | Care-team access and emergency access. |
| `RETENTION_YEARS` (10) | How long records are kept after a patient's last activity before an administrator may erase them. |
| `PRIVACY_NOTICE_VERSION` (2026-10), `SHARE_MAX_HOURS` (168) | Recorded with each consent; longest a patient share code can last. |
| `ALLOW_REGISTRATION` (true) | Lets people request a staff account (inactive until an admin approves). |
| `DEMO_MODE` (on locally, **off in production**) | "Skip sign-in" with sample data. Never with real patient data. |
| `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | Store (encrypted) files in a private Cloudflare R2 bucket instead of PostgreSQL. |
| `VITE_ORG_NAME`, `VITE_PRIVACY_EMAIL` | Organisation and privacy contact on the privacy page (rebuild required). |
| `STAFF_IDLE_MINUTES` (30), `PATIENT_IDLE_MINUTES` (10), `SESSION_ABSOLUTE_HOURS` (12) | Session limits. |
| `MAX_FAILED_LOGINS` (5), `LOCKOUT_MINUTES` (15) | Brute-force lockout. |
| `MAX_UPLOAD_SIZE_MB` (20), `APP_TIMEZONE` (Asia/Kolkata) | Uploads, and what "today" means on the dashboard. |

## Where the data lives

| Setup | Database | How to open it |
|---|---|---|
| Local development (`npm run dev`) | SQLite file **`backend/medory.db`**, created on first start | [DB Browser for SQLite](https://sqlitebrowser.org), or `sqlite3 backend/medory.db` |
| Render + Neon (production) | Neon PostgreSQL; the address is `DATABASE_URL` in Render → Environment | Neon console → your project → **Tables** / **SQL Editor**, or `psql "<DATABASE_URL>"` |
| Docker Compose | PostgreSQL container, data in the `pgdata` volume | `docker compose exec db psql -U medory medory` |

- **Uploaded files** are in the `stored_objects` table of the same database (or in the R2 bucket when `R2_*` is set).
- **Clinical fields and files are encrypted** (`enc1:…` / `MEDENC1…`): opening the database shows ciphertext by design.
  Read records through the app, where access is checked and logged. Names, phone numbers and dates of birth are plain.
- **Backups:** Neon has point-in-time restore on its plans; for SQLite, stop the app and copy `medory.db`. A backup is
  only useful together with `DATA_ENCRYPTION_KEY`.
- **Don't edit tables by hand:** the audit log is hash-chained (and append-only on PostgreSQL); changes outside the app
  show up as a broken chain under **Admin → Audit log → Verify**.

| Table | Holds |
|---|---|
| `patients` | Demographics, ABHA (encrypted + lookup hash), allergies/conditions/medications (encrypted) |
| `medical_records` + `consultations`, `prescriptions`/`medicines`, `lab_reports`, `admissions` | The timeline; soft-deleted rows have `deleted_at` set |
| `record_versions` | Amendment history: the record before each edit, delete or restore |
| `documents`, `stored_objects` | File metadata and the encrypted file bytes |
| `users`, `auth_sessions`, `auth_throttle` | Staff accounts (TOTP secrets encrypted), sessions, lockouts |
| `access_grants` | Care-team assignments and emergency (break-glass) access, with admin reviews |
| `consent_events`, `share_links` | Consent ledger; patient share codes (stored as keyed hashes only) |
| `audit_logs` | Who did what to whose record, hash-chained |
| `data_requests` | Patient correction / deletion requests |

## Roles

| Role | Can do |
|---|---|
| Administrator | Staff accounts, audit log and integrity check, emergency-access reviews, patient requests, deleted items, retention and erasure. Sees clinical records only when on the care team. |
| Doctor | Clinical read/write/delete for care-team patients; assigns care teams; emergency access |
| Nurse | Clinical read/write for care-team patients (no deletion); emergency access |
| Receptionist | Registers patients, edits contact details and ABHA, assigns care teams; **no clinical data** |
| Patient | Reads their own record and its history; consent, share codes, "who looked"; downloads their data; requests corrections |

## Run locally

```bash
python -m venv backend/.venv
backend/.venv/Scripts/pip install -r backend/requirements-dev.txt     # macOS/Linux: backend/.venv/bin/pip
npm --prefix frontend install
cd backend && python -m app.seed && cd ..   # optional: demo patients + demo staff (passwords printed once)
npm run dev        # API on :8000 and the app on http://localhost:5173 (Ctrl+C stops both)
```

In development the sign-in pages show **Skip sign-in** (demo mode); the first admin is `admin@medory.local` with a random
password printed in the API log (or set `ADMIN_EMAIL` / `ADMIN_PASSWORD` before the first start). If the app says it
can't reach the server, `npm run dev` isn't running: start it and reload.

## Project structure

```
MEDORY/
├── render.yaml                 Render blueprint (production service + generated secrets)
├── Dockerfile                  Builds the React app, then a FastAPI image that serves it (non-root, health check)
├── docker-compose.yml          The production image + PostgreSQL, for local trials or self-hosting
├── package.json, scripts/dev.mjs   `npm run dev`: API + frontend together
├── backend/
│   ├── requirements.txt        Python dependencies (requirements-dev.txt adds pytest)
│   ├── alembic.ini, migrations/versions/0001…0007   Database schema history, applied on every start
│   ├── medory.db               Local development database (git-ignored)
│   ├── app/
│   │   ├── main.py             App start-up: key check, migrations, security headers, error format, serves the frontend
│   │   ├── config.py           Every setting / environment variable
│   │   ├── database.py         Database engine and sessions
│   │   ├── models/             Tables (soft-delete rule lives in models/__init__.py)
│   │   ├── security/           The privacy core
│   │   │   ├── deps.py         Sign-in, CSRF, MFA gate and the care-team check on every patient endpoint
│   │   │   ├── access.py       Care-team / emergency grants
│   │   │   ├── crypto.py       AES-256-GCM encryption, key handling
│   │   │   ├── audit.py        Hash-chained audit log and verification
│   │   │   ├── mfa.py          TOTP two-step sign-in
│   │   │   ├── principal.py    Roles and permissions
│   │   │   └── sessions.py, passwords.py, throttle.py, bootstrap.py
│   │   ├── routers/            API endpoints: auth, patients, records, documents, care, consents, me (patient), share, admin
│   │   ├── services/           Business rules: patients (ABHA, retention), records (versions, soft delete), consent & sharing
│   │   ├── schemas/            Request/response validation
│   │   ├── storage/            File storage: database or S3/R2
│   │   ├── demo.py, seed.py    Sample data (development only)
│   └── tests/                  147 tests; run on SQLite or PostgreSQL
└── frontend/
    ├── package.json, vite.config.ts
    └── src/
        ├── App.tsx             All routes (staff, patient, /share)
        ├── services/api.ts     Every API call; services/auth.tsx sign-in state and route guards
        ├── pages/staff/        Dashboard, Patients, PatientWorkspace, RecordPage, EditPatient, Admin, Profile, Login
        ├── pages/patient/      Patient portal: Home, History, Reports, Privacy (consent, sharing, who looked)
        ├── pages/Shared.tsx    Outside doctor's view with a share code
        ├── components/         CareAccess (care team, emergency access, consent), TwoStep, RecordHistory, forms…
        └── types/index.ts      Shared data types
```

```bash
cd backend && pytest                                   # backend tests (SQLite)
MEDORY_TEST_DATABASE_URL=postgresql://user:pass@host/empty_test_db pytest   # same suite on PostgreSQL (wipes that DB)
npm --prefix frontend run build && npm --prefix frontend run lint
```

## API notes

Errors are always `{"error": "CODE", "message": "..."}`. Sign-in sets an HttpOnly session cookie; writes need the
`X-CSRF-Token` returned by `GET /api/auth/me`. Interactive docs live at `/api/docs` in development only.

Patient IDs (`MED-YYYY-XXXXXX`) come from a counter that never decrements, so IDs are never reused.
