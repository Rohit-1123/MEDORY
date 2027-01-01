<p align="center"><img src="frontend/public/favicon.svg" width="72" alt=""></p>
<h1 align="center">MEDORY</h1>
<p align="center">Medical-history software for hospitals, with privacy built in.</p>

Hospital staff find a patient in seconds and see their whole history on one timeline: consultations, prescriptions, lab
reports, admissions and documents. Only the patient's care team can open the clinical record, and patients can always
see who looked.

![A patient's profile and medical timeline](docs/screenshots/workspace.png)

## What it does

- **Find a patient** by Patient ID, name, phone or ABHA (India's national health ID).
- **Keep the full history.** Every edit saves the previous version, and deleted records can be restored.
- **Limit who sees what.** Staff need to be on the patient's care team. Emergency access takes a written reason, expires
  on its own and is reviewed by an administrator.
- **Give patients control.** They read their own record, manage consent, and share chosen parts with an outside doctor
  using a temporary code.
- **Protect the data.** Diagnoses, notes, lab results and files are encrypted, staff use two-step sign-in, and the audit log shows if
  anyone has tampered with it.

## Screenshots

All patients shown are fictional sample data.

| Staff home | Not on the care team |
|---|---|
| ![Patient search, worklist and today's activity](docs/screenshots/dashboard.png) | ![Clinical record restricted, with an emergency access button](docs/screenshots/restricted.png) |
| **Audit log** | **Outside doctor with a share code** |
| ![Audit log with a passed integrity check](docs/screenshots/audit.png) | ![Records shared by the patient for 24 hours](docs/screenshots/shared.png) |

**Patients, on their phone**

<p>
  <img src="docs/screenshots/patient-home.png" width="32%" alt="Patient's health overview">
  <img src="docs/screenshots/patient-history.png" width="32%" alt="Patient's medical history">
  <img src="docs/screenshots/patient-privacy.png" width="32%" alt="Who can see the record and who has looked at it">
</p>

## Run it locally

You need Python 3.12 or newer and Node.js 22 or newer.

```bash
python -m venv backend/.venv
backend/.venv/Scripts/pip install -r backend/requirements-dev.txt   # macOS/Linux: backend/.venv/bin/pip
npm --prefix frontend install
npm run dev
```

Open http://localhost:5173, choose **Find a Patient**, then **Skip sign-in** to explore with sample patients. No database
setup is needed: local development uses a SQLite file.

## Roles

| Role | Access |
|---|---|
| Administrator | Staff accounts, audit log, emergency-access reviews, restoring and erasing records |
| Doctor | Reads, writes and deletes records of care-team patients; assigns care teams; emergency access |
| Nurse | Reads and writes records of care-team patients; emergency access |
| Receptionist | Registers patients and assigns care teams; sees no clinical data |
| Patient | Reads their own record; manages consent and sharing |

## Built with

| Part | Technology |
|---|---|
| Frontend | React, TypeScript, Tailwind CSS, Vite |
| Backend | Python, FastAPI, SQLAlchemy, Alembic |
| Database | PostgreSQL in production, SQLite for development |
| Hosting | Free: Render runs the app, Neon hosts the database (`render.yaml` sets it up) |

```
backend/app/       API, security rules and data models
backend/tests/     Test suite (SQLite or PostgreSQL)
frontend/src/      Staff workspace, patient portal and shared-record view
```

Run the tests from the `backend` folder with `.venv/Scripts/python -m pytest` (macOS/Linux: `.venv/bin/python -m pytest`).

## More

- [Setup and operations guide](docs/GUIDE.md): deployment, settings, backups and database tables
- [Security and privacy](SECURITY.md): what is protected, how, and the limits. **Read it before using real patient data.**
