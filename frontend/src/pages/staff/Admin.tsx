import { CheckCircle2, KeyRound, Plus, ShieldOff } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { ErrorState } from '../../components/EmptyState'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { useToast } from '../../components/Toast'
import { Badge, Button, Card, FormError, SelectField, TextField } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { Page } from '../../layouts/AppShell'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/auth'
import type { Role, StaffUser } from '../../types'
import { cn, mediumDate } from '../../utils/format'

const ROLES: { value: Role; label: string; blurb: string }[] = [
  { value: 'admin', label: 'Administrator', blurb: 'Everything, plus users and audit log' },
  { value: 'doctor', label: 'Doctor', blurb: 'Full clinical access' },
  { value: 'nurse', label: 'Nurse', blurb: 'Clinical read/write, no deletion' },
  { value: 'receptionist', label: 'Receptionist', blurb: 'Registration and demographics only' },
]

const when = (iso: string) => `${mediumDate(iso)} ${new Date(iso + 'Z').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`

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
                    <p className="text-[13px] text-slate-500">{u.last_login_at ? `Last sign-in ${when(u.last_login_at)}` : 'Never signed in'}{u.must_change_password ? ' · must set a new password' : ''}</p>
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
                  <div className="mt-3 flex gap-2">
                    <Button variant="secondary" className="min-h-11" onClick={() => setResetting(u)}><KeyRound className="size-4" aria-hidden />Reset password</Button>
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
  const [failuresOnly, setFailuresOnly] = useState(false)
  const [patient, setPatient] = useState('')
  const [rows, setRows] = useState<import('../../types').AuditEntry[]>([])
  const [more, setMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const first = useAsync(async () => {
    const data = await api.audit({ failures_only: failuresOnly, patient_id: patient.trim() || undefined })
    setRows(data); setMore(data.length === 50)
    return data
  }, [failuresOnly, patient])

  const loadMore = async () => {
    setLoadingMore(true)
    try {
      const data = await api.audit({ failures_only: failuresOnly, patient_id: patient.trim() || undefined, before_id: rows[rows.length - 1]?.id })
      setRows((r) => [...r, ...data]); setMore(data.length === 50)
    } finally { setLoadingMore(false) }
  }

  return (
    <div>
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
  const [tab, setTab] = useState<'users' | 'audit' | 'requests'>('users')
  const tabs = [['users', 'Staff accounts'], ['audit', 'Audit log'], ['requests', 'Patient requests']] as const
  return (
    <Page className="max-w-4xl">
      <PageHeader title="Administration" subtitle="Accounts, access history and patient data requests" />
      <div role="tablist" aria-label="Administration sections" className="no-scrollbar mb-5 flex gap-2 overflow-x-auto">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn('min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-semibold', tab === k ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50')}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'users' && <Users />}
      {tab === 'audit' && <AuditLog />}
      {tab === 'requests' && <Requests />}
    </Page>
  )
}
