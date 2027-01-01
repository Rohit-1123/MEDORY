import { CheckCircle2, KeyRound, Plus, RotateCcw, ShieldCheck, ShieldOff, Smartphone } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { BottomSheet } from '../../components/BottomSheet'
import { ErrorState } from '../../components/EmptyState'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { useToast } from '../../components/useToast'
import { Badge, Button, Card, FormError, SelectField, TextField } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { useDebounced } from '../../hooks/useDebounced'
import { Page } from '../../layouts/AppShell'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/useAuth'
import type { AuditEntry, AuditVerify, BreakGlassEvent, DeletedItem, Role, StaffUser } from '../../types'
import { RECORD_LABELS, cn, dateTime, mediumDate } from '../../utils/format'

const ROLES: { value: Role; label: string; blurb: string }[] = [
  { value: 'admin', label: 'Administrator', blurb: 'Staff accounts, audit log and reviews. Sees clinical records only when on the care team.' },
  { value: 'doctor', label: 'Doctor', blurb: 'Clinical read/write/delete for care-team patients; emergency access; assigns care teams' },
  { value: 'nurse', label: 'Nurse', blurb: 'Clinical read/write for care-team patients, no deletion; emergency access' },
  { value: 'receptionist', label: 'Receptionist', blurb: 'Registration, demographics and care-team assignment; no clinical data' },
]

const when = dateTime

function Users() {
  const toast = useToast()
  const { me } = useAuth()
  const { data, error, loading, reload } = useAsync(() => api.users(), [])
  const [creating, setCreating] = useState(false)
  const [resetting, setResetting] = useState<StaffUser | null>(null)

  const toggle = async (u: StaffUser) => {
    try { await api.updateUser(u.id, { is_active: !u.is_active }); toast.success(u.is_active ? 'Account deactivated.' : 'Account approved and active.'); reload() }
    catch (e) { toast.error(errorMessage(e)) }
  }
  const resetMfa = async (u: StaffUser) => {
    if (!window.confirm(`Reset two-step sign-in for ${u.name}? Do this only after confirming who is asking (e.g. a lost phone).`)) return
    try { await api.resetMfa(u.id); toast.success('Two-step sign-in reset. They were signed out and must set it up again.'); reload() }
    catch (e) { toast.error(errorMessage(e)) }
  }
  const setRole = async (u: StaffUser, role: string) => {
    try { await api.updateUser(u.id, { role }); toast.success('Role updated. They were signed out.'); reload() }
    catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <div>
      <div className="mb-3 flex justify-end"><Button onClick={() => setCreating(true)}><Plus className="size-5" aria-hidden />Add staff account</Button></div>
      {loading && !data ? <ListSkeleton rows={3} label="Loading users" /> : error || !data ? <ErrorState error={error} onRetry={reload} /> : (
        <ul className="space-y-3">
          {data.map((u) => (
            <li key={u.id}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{u.name} {u.id === me.user?.id && <Badge tone="blue">You</Badge>} {u.pending_approval ? <Badge tone="amber">Pending approval</Badge> : !u.is_active && <Badge tone="red">Deactivated</Badge>}</p>
                    <p className="break-all text-[14px] text-slate-600">{u.email}</p>
                    <p className="text-[13px] text-slate-500">{u.last_login_at ? `Last sign-in ${when(u.last_login_at)}` : 'Never signed in'}{u.must_change_password ? ' · must set a new password' : ''} · two-step {u.mfa_enabled ? 'on' : 'off'}</p>
                  </div>
                  <select
                    aria-label={`Role for ${u.name}`} value={u.role} disabled={u.id === me.user?.id}
                    onChange={(e) => setRole(u, e.target.value)}
                    className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-[15px] disabled:bg-slate-100"
                  >
                    {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </div>
                {u.id !== me.user?.id && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="secondary" className="min-h-11" onClick={() => setResetting(u)}><KeyRound className="size-4" aria-hidden />Reset password</Button>
                    {u.mfa_enabled && <Button variant="secondary" className="min-h-11" onClick={() => resetMfa(u)}><Smartphone className="size-4" aria-hidden />Reset two-step</Button>}
                    <Button variant={u.is_active ? 'ghost' : 'secondary'} className={cn('min-h-11', u.is_active && 'text-red-700 hover:bg-red-50')} onClick={() => toggle(u)}>
                      <ShieldOff className="size-4" aria-hidden />{u.is_active ? 'Deactivate' : u.pending_approval ? 'Approve' : 'Reactivate'}
                    </Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <UserSheet open={creating} onClose={() => setCreating(false)} onDone={() => { setCreating(false); reload() }} />
      <ResetSheet user={resetting} onClose={() => setResetting(null)} />
    </div>
  )
}

function UserSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [v, setV] = useState({ name: '', email: '', role: 'doctor', password: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true)
    try { await api.createUser(v); toast.success('Account created. They must set their own password at first sign-in.'); setV({ name: '', email: '', role: 'doctor', password: '' }); onDone() }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title="Add staff account" busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        <TextField label="Full name" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        <TextField label="Email" type="email" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} autoComplete="off" />
        <SelectField label="Role" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} hint={ROLES.find((r) => r.value === v.role)?.blurb}>
          {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </SelectField>
        <TextField label="Temporary password" type="text" required value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} autoComplete="off" hint="12+ characters. Share it privately; they'll be asked to replace it." />
        <FormError message={error} />
        <Button type="submit" block loading={busy}>Create account</Button>
      </form>
    </BottomSheet>
  )
}

function ResetSheet({ user, onClose }: { user: StaffUser | null; onClose: () => void }) {
  const toast = useToast()
  const [pw, setPw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!user) return
    setError(null); setBusy(true)
    try { await api.resetPassword(user.id, pw); toast.success('Password reset. They were signed out everywhere.'); setPw(''); onClose() }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <BottomSheet open={!!user} onClose={onClose} title={`Reset password: ${user?.name ?? ''}`} busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        <TextField label="Temporary password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" hint="12+ characters. They'll have to change it at next sign-in." />
        <FormError message={error} />
        <Button type="submit" block loading={busy}>Reset password</Button>
      </form>
    </BottomSheet>
  )
}

function AuditLog() {
  const toast = useToast()
  const [failuresOnly, setFailuresOnly] = useState(false)
  const [patient, setPatient] = useState('')
  const [loadingMore, setLoadingMore] = useState(false)
  const pid = useDebounced(patient.trim(), 250)
  const first = useAsync(() => api.audit({ failures_only: failuresOnly, patient_id: pid || undefined }), [failuresOnly, pid])
  // Older pages belong to the first page they continue: after a filter change they no longer match and are ignored.
  const [older, setOlder] = useState<{ of?: AuditEntry[]; pages: AuditEntry[][] }>({ pages: [] })
  const pages = first.data ? [first.data, ...(older.of === first.data ? older.pages : [])] : []
  const rows = pages.flat()
  const more = pages[pages.length - 1]?.length === 50

  const loadMore = async () => {
    setLoadingMore(true)
    try {
      const data = await api.audit({ failures_only: failuresOnly, patient_id: pid || undefined, before_id: rows[rows.length - 1]?.id })
      setOlder({ of: first.data, pages: [...pages.slice(1), data] })
    } catch (e) { toast.error(errorMessage(e)) } finally { setLoadingMore(false) }
  }

  return (
    <div>
      <VerifyChain />
      <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <TextField label="Filter by Patient ID" value={patient} onChange={(e) => setPatient(e.target.value)} placeholder="MED-2026-000001" className="[&_input]:font-mono" />
        <label className="flex min-h-12 items-center gap-2 text-[15px] font-medium text-slate-800">
          <input type="checkbox" className="size-5" checked={failuresOnly} onChange={(e) => setFailuresOnly(e.target.checked)} />Failures only
        </label>
      </div>
      {first.loading && rows.length === 0 ? <ListSkeleton rows={4} label="Loading audit log" /> : first.error ? <ErrorState error={first.error} onRetry={first.reload} /> : rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-600">No matching entries.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-left text-[14px]">
            <thead className="bg-slate-50 text-[12px] uppercase tracking-wide text-slate-600">
              <tr><th className="px-3 py-2">When</th><th className="px-3 py-2">Who</th><th className="px-3 py-2">Action</th><th className="px-3 py-2">Patient</th><th className="px-3 py-2">Result</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">{when(r.at)}</td>
                  <td className="px-3 py-2">{r.actor_label ?? r.actor_kind}<span className="block text-[12px] text-slate-500">{r.ip}</span></td>
                  <td className="px-3 py-2 font-mono text-[13px]">{r.action}{r.detail ? <span className="block font-sans text-[12px] text-slate-500">{r.detail}</span> : null}</td>
                  <td className="px-3 py-2 font-mono text-[13px]">{r.patient_id ?? ''}</td>
                  <td className="px-3 py-2">{r.success ? <Badge tone="green">OK</Badge> : <Badge tone="red">Failed</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more && <div className="mt-3 flex justify-center"><Button variant="secondary" loading={loadingMore} onClick={loadMore}>Load older entries</Button></div>}
    </div>
  )
}

/** Recomputes the audit hash chain: proves no entry was edited, inserted or deleted outside the app. */
function VerifyChain() {
  const [result, setResult] = useState<AuditVerify | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async () => {
    setBusy(true); setError(null)
    try { setResult(await api.verifyAudit()) } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">Integrity check</p>
          <p className="text-[14px] text-slate-600">Each entry is sealed to the one before it, so any change outside the app is detectable.</p>
        </div>
        <Button variant="secondary" className="min-h-11" loading={busy} onClick={run}><ShieldCheck className="size-4" aria-hidden />Verify</Button>
      </div>
      {error && <p className="mt-3 text-[14px] text-red-700">{error}</p>}
      {result && (result.ok ? (
        <div role="status" className="mt-3 rounded-xl bg-green-50 px-4 py-3 text-[14px] text-green-950">
          <p className="font-semibold">Intact: {result.checked.toLocaleString()} entries verified{result.legacy ? ` (${result.legacy} older unsealed entries)` : ''}.</p>
          {result.head && <p className="mt-1 break-all">Fingerprint <span className="font-mono">{result.head}</span>. Record it somewhere outside this system (e.g. a weekly email) to prove later that nothing was removed from the end.</p>}
        </div>
      ) : (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-[14px] font-semibold text-red-900">
          Broken at entry #{result.broken_at_id}: the log was altered outside the app. Preserve the database and investigate.
        </p>
      ))}
    </Card>
  )
}

function EmergencyAccess() {
  const [pending, setPending] = useState(true)
  const { data, error, loading, reload } = useAsync(() => api.breakGlassEvents(pending), [pending])
  const [reviewing, setReviewing] = useState<BreakGlassEvent | null>(null)
  return (
    <div>
      <label className="mb-3 flex min-h-11 items-center gap-2 text-[15px] font-medium text-slate-800">
        <input type="checkbox" className="size-5" checked={pending} onChange={(e) => setPending(e.target.checked)} />Awaiting review only
      </label>
      {loading && !data ? <ListSkeleton rows={2} label="Loading emergency access" /> : error || !data ? <ErrorState error={error} onRetry={reload} /> : data.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-600">{pending ? 'Nothing to review.' : 'No emergency access has been used.'}</p>
      ) : (
        <ul className="space-y-3">
          {data.map((g) => (
            <li key={g.id}>
              <Card className={g.review_outcome === 'concern' ? 'border-red-300' : ''}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">{g.user_name}</p>
                  <span className="font-mono text-[14px] font-semibold text-brand-700">{g.patient_id}</span>
                </div>
                <p className="text-[13px] text-slate-500">{when(g.created_at)}</p>
                <p className="mt-2 whitespace-pre-line text-[15px] text-slate-800">“{g.reason}”</p>
                {g.reviewed_at ? (
                  <p className="mt-2 text-[14px] text-slate-700">
                    <Badge tone={g.review_outcome === 'justified' ? 'green' : 'red'}>{g.review_outcome === 'justified' ? 'Justified' : 'Concern'}</Badge>{' '}
                    by {g.reviewed_by?.split(' <')[0]} · {when(g.reviewed_at)}{g.review_note ? ` · ${g.review_note}` : ''}
                  </p>
                ) : (
                  <Button variant="secondary" className="mt-3 min-h-11" onClick={() => setReviewing(g)}>Review</Button>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <ReviewSheet event={reviewing} onClose={() => setReviewing(null)} onDone={() => { setReviewing(null); reload() }} />
    </div>
  )
}

function ReviewSheet({ event, onClose, onDone }: { event: BreakGlassEvent | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const decide = async (outcome: 'justified' | 'concern') => {
    if (!event) return
    setBusy(true); setError(null)
    try { await api.reviewBreakGlass(event.id, outcome, note.trim()); toast.success('Review recorded.'); setNote(''); onDone() }
    catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <BottomSheet open={!!event} onClose={onClose} title="Review emergency access" busy={busy}>
      <div className="space-y-4">
        <p className="text-[15px] text-slate-700">
          <strong>{event?.user_name}</strong> opened <span className="font-mono">{event?.patient_id}</span> on {event && when(event.created_at)}.
          Check the reason against what happened (e.g. an ER admission). Filter the audit log by this Patient ID to see what they looked at.
        </p>
        <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        <FormError message={error} />
        <div className="grid grid-cols-2 gap-3">
          <Button variant="danger" loading={busy} onClick={() => decide('concern')}>Raise concern</Button>
          <Button loading={busy} onClick={() => decide('justified')}>Justified</Button>
        </div>
      </div>
    </BottomSheet>
  )
}

function DeletedItems() {
  const toast = useToast()
  const { data, error, loading, reload } = useAsync(() => api.deletedItems(), [])
  const restore = async (i: DeletedItem) => {
    try { await api.restoreItem(i.kind, i.id); toast.success(`${i.kind === 'record' ? 'Record' : 'File'} restored.`); reload() }
    catch (e) { toast.error(errorMessage(e)) }
  }
  if (loading && !data) return <ListSkeleton rows={2} label="Loading deleted items" />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  return (
    <div>
      <p className="mb-3 text-[15px] text-slate-600">
        Deleted records and files are hidden from everyone but kept for the retention period. Restore anything deleted by mistake.
      </p>
      {data.length === 0 ? <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-600">Nothing has been deleted.</p> : (
        <ul className="space-y-3">
          {data.map((i) => (
            <li key={`${i.kind}-${i.id}`}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">{i.title} <Badge tone="slate">{i.kind === 'record' ? RECORD_LABELS[i.record_type ?? 'document'] : 'File'}</Badge></p>
                  <span className="font-mono text-[14px] font-semibold text-brand-700">{i.patient_id}</span>
                </div>
                <p className="text-[13px] text-slate-500">Deleted {when(i.deleted_at)}{i.deleted_by ? ` by ${i.deleted_by}` : ''}</p>
                {i.reason && <p className="mt-1 text-[15px] text-slate-800">“{i.reason}”</p>}
                <Button variant="secondary" className="mt-3 min-h-11" onClick={() => restore(i)}><RotateCcw className="size-4" aria-hidden />Restore</Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Retention() {
  const { data, error, loading, reload } = useAsync(() => api.retentionReport(), [])
  if (loading && !data) return <ListSkeleton rows={2} label="Loading retention report" />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  return (
    <div>
      <p className="mb-3 text-[15px] text-slate-600">
        Records are kept for {data.retention_years} years after a patient’s last activity (<span className="font-mono">RETENTION_YEARS</span>).
        These patients are past that date. Nothing is erased automatically: check for legal holds (e.g. medico-legal cases), then erase from the patient’s Edit page.
      </p>
      {data.patients.length === 0 ? <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-600">No records are past their retention period.</p> : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {data.patients.map((p) => (
            <li key={p.patient_id}>
              <Link to={`/staff/patients/${encodeURIComponent(p.patient_id)}/edit`} className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-2 hover:bg-slate-50">
                <span><span className="font-semibold text-slate-900">{p.full_name}</span> <span className="font-mono text-[13px] text-slate-500">{p.patient_id}</span></span>
                <span className="text-[13px] text-slate-600">Last activity {mediumDate(p.last_activity)} · kept until {mediumDate(p.retention_until)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Requests() {
  const toast = useToast()
  const { data, error, loading, reload } = useAsync(() => api.dataRequests(), [])
  if (loading && !data) return <ListSkeleton rows={2} label="Loading requests" />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  if (data.length === 0) return <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-600">No data requests from patients.</p>
  return (
    <ul className="space-y-3">
      {data.map((r) => (
        <li key={r.id}>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold capitalize text-slate-900">{r.kind} request <Badge tone={r.status === 'open' ? 'amber' : 'green'}>{r.status}</Badge></p>
              <span className="font-mono text-[14px] font-semibold text-brand-700">{r.patient_id}</span>
            </div>
            <p className="text-[13px] text-slate-500">{when(r.created_at)}{r.resolved_by ? ` · resolved by ${r.resolved_by}` : ''}</p>
            {r.message && <p className="mt-2 whitespace-pre-line text-[15px] text-slate-800">{r.message}</p>}
            {r.status === 'open' && (
              <Button variant="secondary" className="mt-3 min-h-11" onClick={async () => { try { await api.resolveDataRequest(r.id); toast.success('Marked as handled.'); reload() } catch (e) { toast.error(errorMessage(e)) } }}>
                <CheckCircle2 className="size-4" aria-hidden />Mark as handled
              </Button>
            )}
          </Card>
        </li>
      ))}
    </ul>
  )
}

export function Admin() {
  const [tab, setTab] = useState<'users' | 'emergency' | 'audit' | 'requests' | 'deleted' | 'retention'>('users')
  const tabs = [
    ['users', 'Staff accounts'], ['emergency', 'Emergency access'], ['audit', 'Audit log'], ['requests', 'Patient requests'],
    ['deleted', 'Deleted items'], ['retention', 'Retention'],
  ] as const
  return (
    <Page className="max-w-4xl">
      <PageHeader title="Administration" subtitle="Accounts, emergency-access reviews, access history and patient data requests" />
      <div role="tablist" aria-label="Administration sections" className="no-scrollbar mb-5 flex gap-2 overflow-x-auto">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn('min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-semibold', tab === k ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50')}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'users' && <Users />}
      {tab === 'emergency' && <EmergencyAccess />}
      {tab === 'audit' && <AuditLog />}
      {tab === 'requests' && <Requests />}
      {tab === 'deleted' && <DeletedItems />}
      {tab === 'retention' && <Retention />}
    </Page>
  )
}
