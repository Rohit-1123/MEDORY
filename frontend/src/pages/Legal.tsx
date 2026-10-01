import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Logo } from '../components/Logo'

// Set at build time (VITE_ORG_NAME / VITE_PRIVACY_EMAIL) so each deployment names its own operator.
const ORG = import.meta.env.VITE_ORG_NAME || 'the operating hospital or clinic'
const CONTACT = import.meta.env.VITE_PRIVACY_EMAIL || 'the privacy contact at the hospital front desk'

function Shell({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-white">
      <div className="mx-auto max-w-2xl px-5 py-8">
        <Link to="/" aria-label="MEDORY home"><Logo /></Link>
        <h1 className="mt-8 text-[30px] font-bold text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">Last updated {updated}</p>
        <div className="mt-6 space-y-6 text-[16px] leading-relaxed text-slate-800 [&_h2]:mb-2 [&_h2]:mt-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1">
          {children}
        </div>
        <p className="mt-10 border-t border-slate-200 pt-4 text-[13px] text-slate-500">
          <Link to="/privacy" className="underline">Privacy</Link> · <Link to="/terms" className="underline">Terms</Link> · <Link to="/" className="underline">Home</Link>
        </p>
      </div>
    </div>
  )
}

export function Privacy() {
  return (
    <Shell title="Privacy policy" updated="29 September 2026">
      <p>MEDORY is a medical-record system run by {ORG} (the “operator”). This page explains what is kept, who can see it and what you can ask us to do. It is written in plain language on purpose.</p>

      <section><h2>What we keep</h2>
        <ul>
          <li><strong>Identity and contact:</strong> name, date of birth, gender, phone, address, emergency contact.</li>
          <li><strong>Health information:</strong> blood group, allergies, conditions, medicines, consultations, prescriptions, lab results, admissions, and files such as scans or reports.</li>
          <li><strong>Staff accounts:</strong> name, work email and a salted, hashed password (never the password itself).</li>
          <li><strong>Access log:</strong> who opened or changed which record, when, and from which network address.</li>
        </ul>
      </section>

      <section><h2>Why</h2>
        <p>To provide and coordinate your care, keep an accurate history, and protect the system. We do not sell data, show advertising, or use it for marketing. There are no analytics or tracking scripts.</p>
      </section>

      <section><h2>Who can see it</h2>
        <ul>
          <li><strong>You</strong>, by signing in with your Patient ID, date of birth and the last four digits of your registered phone.</li>
          <li><strong>Authorised staff</strong> of the operator, limited by role: doctors and nurses see clinical records; the front desk sees registration details only; administrators manage accounts and review the access log.</li>
          <li>Infrastructure providers (hosting, database, optional file storage) process data on the operator’s behalf under their own security commitments.</li>
        </ul>
        <p>Every access to a patient record by staff is logged and reviewed by administrators.</p>
      </section>

      <section><h2>How it is protected</h2>
        <ul>
          <li>Encrypted connections (HTTPS) and encryption at rest by the hosting providers.</li>
          <li>Individual staff sign-ins, role-based access, automatic sign-out when idle, and lock-out after repeated failed attempts.</li>
          <li>Documents are never public: each file is served only to someone who is allowed to see that patient.</li>
          <li>Sign-in cookies are HTTP-only and not readable by scripts; requests are protected against cross-site forgery.</li>
        </ul>
      </section>

      <section><h2>Cookies</h2>
        <p>MEDORY sets a single essential cookie to keep you signed in. It is deleted when you sign out or after a period of inactivity. There are no advertising or tracking cookies, so there is nothing to opt out of. A “recent patients” shortcut list may be kept in your browser on staff devices; it holds names and Patient IDs only.</p>
      </section>

      <section><h2>Your rights</h2>
        <p>When signed in you can <strong>download a copy of your data</strong> and <strong>ask for a correction or deletion</strong>. Requests are received by the operator’s administrators. Some records must legally be kept for a minimum period, so a deletion request may be limited by medical-records law. You can also contact {CONTACT}, or complain to your data-protection authority.</p>
      </section>

      <section><h2>How long we keep it</h2>
        <p>Medical records are kept for as long as needed for your care and as the law requires; the operator decides the retention period and removes records afterwards. Access-log entries are kept for security review.</p>
      </section>

      <section><h2>Changes and contact</h2>
        <p>We will update this page if practices change. Questions: {CONTACT}.</p>
      </section>

      <p className="rounded-xl bg-amber-50 p-4 text-[14px] text-amber-950"><strong>For the operator:</strong> this is a template describing how the software behaves. Have it reviewed against the laws that apply to you (for example DPDP Act, GDPR, HIPAA, local medical-records rules) and set your organisation name and privacy contact before real use.</p>
    </Shell>
  )
}

export function Terms() {
  return (
    <Shell title="Terms of use" updated="29 September 2026">
      <section><h2>Staff</h2>
        <ul>
          <li>Use your own account only. Never share your password or leave a signed-in screen unattended.</li>
          <li>Access records only when you need them for care or administration. All access is logged and may be audited.</li>
          <li>Do not copy, export or photograph patient information except as your organisation’s policy allows.</li>
          <li>Report a suspected breach or lost device to your administrator immediately.</li>
        </ul>
      </section>
      <section><h2>Patients</h2>
        <ul>
          <li>Your record is shown for information. It does not replace advice from your doctor. In an emergency, contact emergency services.</li>
          <li>Keep your Patient ID and registered details private. Sign out on shared devices.</li>
          <li>If something looks wrong, use “Request a correction” so the care team can review it.</li>
        </ul>
      </section>
      <section><h2>Availability and liability</h2>
        <p>MEDORY is provided as-is by the operator. It is not a substitute for clinical judgement. The operator is responsible for the accuracy of the records entered and for using the system in line with applicable law.</p>
      </section>
    </Shell>
  )
}
