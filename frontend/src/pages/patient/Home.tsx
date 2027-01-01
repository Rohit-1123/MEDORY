import { AlertTriangle, Download, Droplet, FileText, FlaskConical, HeartPulse, History, LogOut, Pill, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { BottomSheet } from '../../components/BottomSheet'
import { useToast } from '../../components/useToast'
import { Button, FormError, TextArea } from '../../components/ui'
import { useAuth } from '../../services/useAuth'
import { ErrorState } from '../../components/EmptyState'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { RECORD_META } from '../../components/recordMeta'
import { Card, SectionTitle } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import type { PatientContext } from '../../layouts/PatientLayout'
import { Page } from '../../layouts/AppShell'
import { api, errorMessage } from '../../services/api'
import { shortDate, splitList } from '../../utils/format'

function YourData() {
  const toast = useToast()
  const auth = useAuth()
  const navigate = useNavigate()
  const [kind, setKind] = useState<'correction' | 'deletion' | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!kind) return
    setBusy(true); setError(null)
    try {
      await api.requestData(kind, message)
      toast.success('Request sent. The care team will contact you.')
      setKind(null); setMessage('')
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <section className="mt-6">
      <SectionTitle>Your data &amp; privacy</SectionTitle>
      <Card>
        <p className="flex items-start gap-2 text-[15px] text-slate-700"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-mint-700" aria-hidden /><span>Only your care team can see your clinical record, and every access is logged. <Link to="privacy" className="font-semibold text-brand-700 underline">See who looked, manage consent, or share with another doctor</Link>. <Link to="/privacy" className="text-slate-600 underline">Privacy policy</Link></span></p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <a href="/api/me/export" download className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-[15px] font-semibold text-brand-800 hover:bg-slate-50"><Download className="size-4" aria-hidden />Download my data</a>
          <Button variant="secondary" onClick={() => setKind('correction')}>Request a correction</Button>
          <Button variant="secondary" onClick={() => setKind('deletion')}>Request deletion</Button>
        </div>
        <Button variant="ghost" block className="mt-3" onClick={async () => { await auth.signOut(); navigate('/patient', { replace: true }) }}>
          <LogOut className="size-4" aria-hidden />Sign out
        </Button>
      </Card>
      <BottomSheet open={!!kind} onClose={() => setKind(null)} title={kind === 'deletion' ? 'Request deletion' : 'Request a correction'} busy={busy}>
        <form onSubmit={send} className="space-y-4">
          <p className="text-[15px] text-slate-700">
            {kind === 'deletion'
              ? 'The care team reviews deletion requests. Some medical records must be kept for a legal minimum period.'
              : 'Tell us what looks wrong and what it should say.'}
          </p>
          <TextArea label="Details" value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={1000} />
          <FormError message={error} />
          <Button type="submit" block loading={busy}>Send request</Button>
        </form>
      </BottomSheet>
    </section>
  )
}

export function PatientHome() {
  const { patient, base } = useOutletContext<PatientContext>()
  const recent = useAsync(() => api.timeline(patient.patient_id, 'all', 1, 3), [patient.patient_id])
  const meds = splitList(patient.current_medications)

  const quick = [
    { to: `${base}/history`, label: 'Medical History', icon: History },
    { to: `${base}/reports`, label: 'Reports', icon: FlaskConical },
    { to: `${base}/prescriptions`, label: 'Prescriptions', icon: Pill },
    { to: `${base}/documents`, label: 'Documents', icon: FileText },
  ]

  return (
    <Page className="max-w-3xl">
      <header className="mb-5">
        <h1 className="text-[28px] font-bold leading-tight text-slate-900">{patient.full_name}</h1>
        <p className="font-mono text-[15px] font-semibold text-brand-700">{patient.patient_id}</p>
      </header>

      <Card>
        <SectionTitle>Health Overview</SectionTitle>
        <dl className="grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-600"><Droplet className="size-4 text-red-700" aria-hidden />Blood Group</dt>
            <dd className="mt-0.5 text-[20px] font-bold text-slate-900">{patient.blood_group ?? 'Not recorded'}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-600"><AlertTriangle className="size-4 text-amber-600" aria-hidden />Allergies</dt>
            <dd className="mt-0.5 text-[17px] font-semibold text-slate-900">{patient.allergies || <span className="font-normal">None recorded</span>}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-600"><HeartPulse className="size-4 text-slate-500" aria-hidden />Current Conditions</dt>
            <dd className="mt-0.5 text-[17px] font-semibold text-slate-900">{patient.conditions || <span className="font-normal">None recorded</span>}</dd>
          </div>
        </dl>
        {meds.length > 0 && (
          <p className="mt-4 border-t border-slate-100 pt-3 text-[15px] text-slate-700">
            <span className="font-semibold">{meds.length} active {meds.length === 1 ? 'medication' : 'medications'}:</span> {meds.join(', ')}
          </p>
        )}
      </Card>

      <section className="mt-6">
        <SectionTitle action={<Link to={`${base}/history`} className="text-[15px] font-semibold text-brand-700">See all</Link>}>Recent Activity</SectionTitle>
        {recent.loading && !recent.data ? <ListSkeleton rows={3} label="Loading recent activity" /> : recent.error || !recent.data ? (
          <ErrorState error={recent.error} onRetry={recent.reload} />
        ) : recent.data.items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-[15px] text-slate-600">No medical records yet. Records added for you will appear here.</p>
        ) : (
          <ul className="space-y-2">
            {recent.data.items.map((item) => {
              const meta = RECORD_META[item.record_type]
              return (
                <li key={item.id}>
                  <Link to={`${base}/records/${item.id}`} className="flex min-h-14 items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm hover:border-brand-200">
                    <span className="w-14 shrink-0 text-[15px] font-bold text-slate-900">{shortDate(item.record_date)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-semibold text-slate-900">{item.record_type === 'lab_report' ? item.title : meta.label}</span>
                      {item.summary && <span className="block truncate text-[14px] text-slate-600">{item.summary}</span>}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="mt-6">
        <SectionTitle>Quick Access</SectionTitle>
        <ul className="grid grid-cols-2 gap-3">
          {quick.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <Link to={to} className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-sm hover:border-brand-200">
                <span className="flex size-10 items-center justify-center rounded-full bg-brand-50 text-brand-700" aria-hidden><Icon className="size-5" /></span>
                <span className="text-[15px] font-semibold text-slate-900">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <YourData />
    </Page>
  )
}
