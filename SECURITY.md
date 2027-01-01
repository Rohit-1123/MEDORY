# Security & privacy

What MEDORY protects, how, and what it does **not** do. Read this before putting real patient data in.

## Implemented

| Area | Control |
|---|---|
| Authentication | Individual staff accounts; passwords hashed with scrypt (salted, memory-hard); 12+ character policy with a common-password block; generic login errors and constant-time-ish verification so emails can't be enumerated. |
| Patient access | Patient ID **+ date of birth + last 4 phone digits**; failures return one message that never confirms an ID exists; patients can only ever read their own record. |
| Brute force | Per-account and per-IP throttling stored in the database: 5 failures → 15 minute lock (configurable). |
| Sessions | Random 256-bit token in an `HttpOnly`, `Secure`, `SameSite=Lax` `__Host-` cookie; only its SHA-256 is stored; new token on every login; idle timeout (30 min staff, 10 min patients) and 12 h absolute limit; deactivation, role change and password reset end sessions immediately. |
| CSRF | Per-session token required on every write, plus `Origin` validation. |
| Authorization (what) | Role-based, least privilege, enforced on the server for every endpoint. `receptionist`: registration and demographics only; `nurse`: clinical read/write, no deletion; `doctor`: clinical incl. deletion; `admin`: everything plus users and audit. Roles without clinical access get clinical fields blanked in API responses. |
| Care-team access (whose) | A role alone never opens a patient's clinical record. Doctors, nurses and admins see clinical data only for patients they hold an active **access grant** for: assigned to the care team by the front desk, a doctor or an admin (nobody can add themselves), or automatically when a clinician registers the patient. Assignments expire (30 days by default) and can be removed. Without one, staff get demographics only, cross-patient lists (recent records, dashboard feed) are filtered to their own patients, and every refusal is audited (`access.denied`). Set `CARE_TEAM_REQUIRED=false` only for a single-practitioner clinic. |
| Break-glass | In an emergency, a doctor or nurse can open a record they aren't assigned to by giving a reason (15+ characters). Access lasts 60 minutes (`BREAK_GLASS_MINUTES`), is audited (`access.break_glass`), and lands in the administrator's emergency-access review queue (justified / concern). Reviewers can't review their own access. |
| Two-step sign-in | TOTP authenticator apps (RFC 6238) for staff, **required in production** (`REQUIRE_MFA`). No session exists until the code is checked; codes can't be replayed; wrong codes count toward lockout and re-entering the password does not reset that. Secrets are encrypted at rest. An admin can reset a lost authenticator. |
| Encryption at rest | AES-256-GCM at the application layer, keyed by `DATA_ENCRYPTION_KEY`: clinical free text (allergies, conditions, medications, address, diagnoses, symptoms, notes, lab results, admission reasons, document descriptions, data-request messages, break-glass reasons, MFA secrets) and **every uploaded file**. A stolen database dump, backup or storage bucket is unreadable without the key. The server refuses to start in production without it. |
| Documents | Never public. Streamed through an authorised endpoint (also from R2: files are encrypted, so the app always decrypts and streams them; there are no direct bucket links); magic-byte type validation, size limit, server-generated storage keys, `nosniff`, `no-store`. |
| Audit log | Tamper-evident: an HMAC hash chain means editing, inserting or deleting any entry breaks it (`GET /api/admin/audit/verify`), and a database trigger enforces append-only on PostgreSQL. Records sign-ins (incl. failures), patient/record/document views, searches (count only), every change, user administration. Stores identifiers only: never clinical content or the text of a search. Reviewable by admins in the app. |
| Transport & headers | HTTPS enforced with HSTS in production; strict CSP, `X-Frame-Options`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, COOP/CORP; API responses `no-store`; API docs disabled in production. |
| Privacy | Privacy policy and terms pages; a single essential cookie, no analytics or trackers; patients can download all their data (including consents, shares and their access history) and request correction/deletion; data-minimised staff views (masked phone in lists). |
| Consent ledger | Append-only record of each purpose (`treatment`, `external_sharing`): who granted or withdrew it, when, and which privacy-notice version (`PRIVACY_NOTICE_VERSION`) they were shown. Registration records treatment consent. Patients change consent themselves; staff can record a decision made on paper, under their own name. Withdrawing is as easy as granting. Withdrawing treatment consent is recorded and shown, but doesn't erase records the hospital must keep by law. |
| Sharing with outside clinicians | The patient creates a share code (`XXXX-XXXX-XXXX`, 60 random bits) that lasts 1 hour to 7 days (`SHARE_MAX_HOURS`) and covers only the record types they pick, plus files attached to those records. The outside clinician needs no account. They see clinical summary fields only, with no phone, address or Patient ID. Only a keyed hash of the code is stored. Attempts are throttled per IP, and every open, file view and failed attempt is audited. The patient can revoke a share at any time; withdrawing sharing consent revokes them all at once. |
| Transparency | Patients see their current care team (including emergency access) and a full history of who viewed or changed their record: named staff member and role, share-link opens, emergency access flagged, and failed sign-ins to their account. |
| Record integrity & retention | Clinical records and files are never destroyed by clinical staff. Deleting hides them everywhere (one global query rule, so nothing can forget the filter), with a required reason; administrators can list and restore them. Every edit, delete and restore keeps the full previous version, encrypted, with who, when and why (amendment history, visible to the care team and the patient). Permanently erasing a patient needs a reason (registered in error, retention ended, legal order with reference), is blocked while the retention period runs (`RETENTION_YEARS`, default 10, counted from the last activity), and removes everything, including soft-deleted rows and files. |
| ABHA | ABHA number (14 digits) and address are validated, stored encrypted, and indexed by a keyed hash for exact-match search and duplicate prevention. They're masked on screen and never included in a share. |
| Demo mode | "Skip sign-in" is a server-side switch (`DEMO_MODE`), **on only in development by default and off in production**. When off, the endpoint does not exist and the demo account is deactivated at startup. It grants full admin access to *sample* data: never enable it on a system holding real patient data. |
| Registration | Self-registration only creates an inactive, front-desk-level account awaiting administrator approval; rate-limited (5/hour/IP); identical response whether or not the email exists; can be closed with `ALLOW_REGISTRATION=false`. |
| Secrets | Nothing in the repo; first admin created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` and forced to change the password at first sign-in. Container runs as a non-root user. |

## Kept out of the public repository

`.gitignore` and `.dockerignore` exclude everything that is secret, personal or machine-specific:

- **Secrets:** `.env` and `.env.*` (including the `.env.example` template), keys and certificates (`*.pem`, `*.key`, `*.p12`, `id_rsa*`), credential/token files.
- **Patient data:** SQLite/DB files, `local_storage/`, `uploads/`, database dumps and backups (`*.sql`, `*.dump`, `*.bak`), spreadsheets/CSVs, and patient export files.
- **Build and environment output:** `node_modules/`, `dist/`, virtualenvs, caches, coverage and logs.
- **Local tooling:** IDE folders and `.claude/`.

Set real values (admin password, R2 keys) only in the Render dashboard or a local `.env`, never in a commit. If a secret is ever committed, rotate it immediately; deleting the file from a later commit does not remove it from history.

## Not implemented (know the gaps)

- **Patients have no second factor yet.** Patient sign-in is knowledge-based (ID + DOB + phone digits); SMS/email OTP needs a messaging provider (planned). Because patients create share codes, an attacker who learns those three facts could share the record; adding patient OTP closes this.
- **Share codes are bearer secrets.** Whoever holds a code can open it until it expires or is revoked, so patients should send codes only over a channel they trust. Codes aren't bound to a named recipient's identity; ABDM/HIE consent-manager integration is a later step.
- **Names, phone numbers and dates of birth are not encrypted**: they are needed for search and patient sign-in. Medicine names and record titles are also stored in plain text.
- **Key management is one environment variable.** There is no automatic key rotation, and the key lives with the app. Use your host's secret store, keep an offline copy, and restrict who can read it. Losing it makes encrypted data unrecoverable.
- **The audit chain proves integrity, not completeness at the tail:** someone with database access could cut entries off the end. Record the `head` value from *verify* outside the system regularly (for example, in a weekly email) to close that gap.
- **No self-service password reset** (an administrator resets it), and no email sending at all.
- **Documents in PostgreSQL** are convenient for small volumes; switch to R2 when files grow (set the `R2_*` variables).
- **No automatic purge.** The retention report lists patients past `RETENTION_YEARS`, but erasure is always a deliberate admin action, and soft-deleted rows stay until their patient is erased. Legal holds (e.g. medico-legal cases) aren't modelled: check before erasing.
- **No live ABDM connection.** ABHA numbers and addresses are stored, validated and searchable, but not yet verified with the National Health Authority (that needs registration as an ABDM health-information provider: milestones M1–M3).
- Rate limiting is per account/IP for sign-in only; put a WAF/CDN in front for volumetric protection.
- Backups, disaster recovery and monitoring are your responsibility (use a paid Postgres plan with backups).

## Compliance

This software **does not by itself make you compliant** with HIPAA, GDPR, India's DPDP Act or medical-records rules, and it has had **no independent security review or penetration test**. The policy pages are templates. Before using real patient data: have counsel review the privacy policy and terms, set your organisation name and privacy contact (`VITE_ORG_NAME`, `VITE_PRIVACY_EMAIL`), sign data-processing agreements with your hosting providers, define retention periods, and run a security assessment.

## Operating checklist

1. Deploy over HTTPS only (Render does this). Never set `COOKIE_SECURE=false` outside local development.
2. Sign in as the bootstrap admin, change the password, set up two-step sign-in, create named accounts per person, and stop using the shared admin account.
3. Copy `DATA_ENCRYPTION_KEY` into a password manager or other offline store **before** entering any real data.
4. Give each person the lowest role that fits their job; deactivate accounts when people leave. Assign care teams at admission or appointment, and remove assignments at discharge. **Upgrading an existing install:** every active doctor and nurse gets a 30-day transition assignment to every existing patient (labelled "System: upgrade to care-team access"), so nobody is locked out on day one. Assign real care teams within those 30 days and remove transition entries you don't need.
5. Review emergency (break-glass) access daily, review **Admin → Audit log** regularly (filter “Failures only”, run verify), and act on **Patient requests**.
6. Keep dependencies patched (`pip install -U -r backend/requirements.txt`, `npm audit`).
7. Enable database backups and test a restore (with the encryption key).

Report a vulnerability privately to the maintainer rather than opening a public issue.
