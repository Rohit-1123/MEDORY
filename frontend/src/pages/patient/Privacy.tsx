import { AlertTriangle, Check, Copy, Eye, Link2, ShieldCheck, Users, XCircle } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { BottomSheet, ConfirmDialog } from '../../components/BottomSheet'
import { ErrorState } from '../../components/EmptyState'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { useToast } from '../../components/useToast'
import { Badge, Button, Card, FormError, SectionTitle, SelectField, TextField } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { Page } from '../../layouts/AppShell'
import { api, errorMessage } from '../../services/api'
import type { AccessLogEntry, ConsentPurpose, RecordType } from '../../types'
import { RECORD_LABELS, cn, dateTime, localDate, timeLeft } from '../../utils/format'

const PURPOSES: Record<ConsentPurpose, { title: string; on: string; off: string }> = {
  treatment: {
    title: 'Use my record for my care here',
    on: 'Hospital staff caring for you can use your record.',
    off: 'You withdrew this. The hospital must still keep records required by law, and staff will see your decision.',
  },
  external_sharing: {
    title: 'Let me share my record with outside doctors',
    on: 'You can create share codes. Turning this off cancels all of them at once.',
    off: 'Turn this on to create share codes for doctors outside this hospital.',
  },
}

const SHAREABLE: RecordType[] = ['consultation', 'prescription', 'lab_report', 'admission', 'document']

const ACTIONS: Record<string, string> = {
  'patient.create': 'Registered you',
  'patient.view': 'Opened your profile',
  'patient.update': 'Updated your details',
  'timeline.view': 'Viewed your medical history',
  'record.view': 'Opened a record',
  'record.versions': 'Viewed the history of a record',
  'record.restore': 'Restored a deleted record',
  'document.restore': 'Restored a deleted document',
  'record.create': 'Added a record',
  'record.update': 'Updated a record',
  'record.delete': 'Deleted a record',
  'document.upload': 'Uploaded a document',
  'document.list': 'Viewed your list of documents',
  'document.access': 'Opened a document',
  'document.view': 'Viewed a document',
  'document.download': 'Downloaded a document',
  'document.delete': 'Deleted a document',
  'access.break_glass': 'Used emergency access to your record',
  'access.denied': 'Tried to open your record without access (refused)',
  'access.break_glass_review': 'Reviewed an emergency access to your record',
  'careteam.assign': 'Added someone to your care team',
  'careteam.remove': 'Removed someone from your care team',
  'consent.grant': 'Recorded your consent',
  'consent.withdraw': 'Recorded your withdrawal of consent',
  'share.create': 'Created a share code',
  'share.revoke': 'Cancelled a share code',
  'share.open': 'Opened your shared records',
  'share.document': 'Viewed a shared document',
  'auth.patient_login': 'Signed in to your record',
  'auth.demo_login': 'Signed in with the demo button',
  'auth.logout': 'Signed out',
  'patient.export': 'Downloaded your data',
  'datarequest.create': 'Sent a request to the hospital',
  'datarequest.resolve': 'Handled your request',
}

function describe(e: AccessLogEntry): string {
  if (e.action === 'auth.patient_login' && !e.success) return 'Failed attempt to sign in to your record'
  if (e.action === 'share.open' && !e.success) return 'Someone entered a wrong share code'
  return ACTIONS[e.action] ?? e.action
}

function Consents({ onChanged }: { onChanged: () => void }) {
  const toast = useToast()
  const { data, error, loading, reload } = useAsync(() => api.myConsents(), [])
  const [confirm, setConfirm] = useState<ConsentPurpose | null>(null)
  const set = async (purpose: ConsentPurpose, grant: boolean) => {
    try {
      await api.setMyConsent(purpose, grant ? 'grant' : 'withdraw')
      toast.success(grant ? 'Consent given.' : 'Consent withdrawn.')
      reload()
      onChanged() // withdrawing sharing consent cancels share codes on the server
    } catch (e) { toast.error(errorMessage(e)) }
  }
  if (loading && !data) return <ListSkeleton rows={2} label="Loading consent" />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  return (
    <Card>
      <ul className="divide-y divide-slate-100">
        {data.current.map((c) => (
          <li key={c.purpose} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">{PURPOSES[c.purpose].title}</p>
              <p className="text-[14px] text-slate-600">{c.granted ? PURPOSES[c.purpose].on : PURPOSES[c.purpose].off}</p>
              {c.at && <p className="mt-1 text-[13px] text-slate-500">{c.granted ? 'Given' : 'Withdrawn'} {dateTime(c.at)}</p>}
            </div>
            <button
              type="button" role="switch" aria-checked={c.granted} aria-label={PURPOSES[c.purpose].title}
              onClick={() => (c.granted ? setConfirm(c.purpose) : set(c.purpose, true))}
              className={cn('relative mt-1 h-8 w-14 shrink-0 rounded-full transition-colors', c.granted ? 'bg-mint-600' : 'bg-slate-300')}
            >
              <span className={cn('absolute top-1 size-6 rounded-full bg-white shadow transition-all', c.granted ? 'left-7' : 'left-1')} />
            </button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!confirm} onCancel={() => setConfirm(null)} confirmLabel="Withdraw"
        onConfirm={async () => { if (confirm) await set(confirm, false); setConfirm(null) }}
        title="Withdraw consent?"
        message={confirm === 'external_sharing'
          ? 'All your active share codes stop working immediately.'
          : 'Your decision is recorded and shown to staff. Records the hospital must keep by law are not deleted; to ask for deletion, use “Request deletion” on your home page.'}
      />
    </Card>
  )
}

function Shares({ refreshKey }: { refreshKey: number }) {
  const toast = useToast()
  const { data, error, loading, reload } = useAsync(() => api.myShares(), [refreshKey])
  const [creating, setCreating] = useState(false)
  const [revoking, setRevoking] = useState<number | null>(null)
  const revoke = async () => {
    if (revoking === null) return
    try { await api.revokeShare(revoking); toast.success('Share code cancelled.'); setRevoking(null); reload() }
    catch (e) { toast.error(errorMessage(e)) }
  }
  return (
    <>
      <Card>
        <p className="text-[15px] text-slate-700">
          Seeing a doctor elsewhere? Create a code that lets them read only the parts you choose, for a limited time.
          They don’t see your phone number or address, and you can cancel it at any time.
        </p>
        <Button className="mt-3" onClick={() => setCreating(true)}><Link2 className="size-4" aria-hidden />Share with a doctor</Button>
        <div className="mt-4">
          {loading && !data ? <ListSkeleton rows={1} label="Loading shares" /> : error || !data ? <ErrorState error={error} onRetry={reload} /> : data.length === 0 ? (
            <p className="text-[14px] text-slate-500">No active share codes.</p>
          ) : (
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {data.map((s) => (
                <li key={s.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{s.recipient ?? 'Unnamed doctor'}</p>
                    <p className="text-[13px] text-slate-600">{s.record_types.map((t) => RECORD_LABELS[t]).join(', ')}</p>
                    <p className="text-[13px] text-slate-500">
                      Expires {timeLeft(s.expires_at)} · {s.open_count ? `opened ${s.open_count}× (last ${dateTime(s.last_opened_at!)})` : 'not opened yet'}
                    </p>
                  </div>
                  <Button variant="ghost" className="min-h-10 px-3 text-red-700 hover:bg-red-50" onClick={() => setRevoking(s.id)}>
                    <XCircle className="size-4" aria-hidden />Cancel
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      <ShareSheet open={creating} onClose={() => setCreating(false)} onCreated={reload} />
      <ConfirmDialog open={revoking !== null} onCancel={() => setRevoking(null)} onConfirm={revoke}
        title="Cancel this share code?" confirmLabel="Cancel code" message="The doctor won’t be able to open your records with it any more." />
    </>
  )
}

function ShareSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [recipient, setRecipient] = useState('')
  const [types, setTypes] = useState<RecordType[]>(['lab_report', 'prescription'])
  const [hours, setHours] = useState('24')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<{ code: string; expires_at: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const close = () => { setCreated(null); setCopied(false); setRecipient(''); onClose() }
  const toggle = (t: RecordType) => setTypes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try {
      const res = await api.createShare({ recipient: recipient.trim() || undefined, hours: Number(hours), record_types: types })
      setCreated({ code: res.code, expires_at: res.share.expires_at })
      onCreated()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  const copy = async () => {
    if (!created) return
    try { await navigator.clipboard.writeText(created.code); setCopied(true) } catch { /* the code stays on screen */ }
  }
  const link = `${window.location.origin}/share`

  return (
    <BottomSheet open={open} onClose={close} title={created ? 'Your share code' : 'Share with a doctor'} busy={busy}>
      {created ? (
        <div className="space-y-4">
          <p className="text-[15px] text-slate-700">Give the doctor this code. They enter it at <strong className="break-all">{link}</strong>.</p>
          <div className="rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50 p-4 text-center">
            <p className="select-all font-mono text-[28px] font-bold tracking-widest text-brand-900">{created.code}</p>
            <p className="mt-1 text-[13px] text-slate-600">Expires {timeLeft(created.expires_at)}</p>
          </div>
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[14px] text-amber-950">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            This is the only time the code is shown. Anyone with it can read what you shared until it expires, so send it only to the doctor.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={copy}>{copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}{copied ? 'Copied' : 'Copy code'}</Button>
            <Button onClick={close}>Done</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <TextField label="Doctor or clinic (optional)" maxLength={120} value={recipient} onChange={(e) => setRecipient(e.target.value)}
            placeholder="e.g. Dr. Mehta, City Clinic" hint="Helps you recognise them in your access history." />
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-slate-800">What to share</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {SHAREABLE.map((t) => (
                <label key={t} className={cn('flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3', types.includes(t) ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-white')}>
                  <input type="checkbox" className="size-5" checked={types.includes(t)} onChange={() => toggle(t)} />
                  <span className="text-[15px] font-medium">{RECORD_LABELS[t]}</span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[13px] text-slate-600">Your allergies, conditions, current medicines and blood group are always included, because a doctor needs them to treat you safely.</p>
          </fieldset>
          <SelectField label="For how long" value={hours} onChange={(e) => setHours(e.target.value)}>
            <option value="1">1 hour</option>
            <option value="24">24 hours</option>
            <option value="72">3 days</option>
            <option value="168">7 days</option>
          </SelectField>
          <FormError message={error} />
          <Button type="submit" block loading={busy} disabled={types.length === 0}>Create code</Button>
        </form>
      )}
    </BottomSheet>
  )
}

function CareTeam() {
  const { data, error } = useAsync(() => api.myCareTeam(), [])
  if (error) return <p className="text-[15px] text-red-700">{errorMessage(error)}</p>
  if (!data) return <ListSkeleton rows={1} label="Loading care team" />
  return (
    <Card>
      {data.length === 0 ? <p className="text-[15px] text-slate-600">No staff currently have access to your clinical record.</p> : (
        <ul className="divide-y divide-slate-100">
          {data.map((m, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2">
              <span><span className="font-medium text-slate-900">{m.name}</span> <span className="text-[14px] capitalize text-slate-600">· {m.role}</span></span>
              {m.kind === 'emergency' ? <Badge tone="red">Emergency access</Badge> : <span className="text-[13px] text-slate-500">until {localDate(m.until)}</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function AccessLog() {
  const toast = useToast()
  const [rows, setRows] = useState<AccessLogEntry[]>([])
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const first = useAsync(async () => {
    const data = await api.myAccessLog()
    setRows(data); setMore(data.length === 100)
    return data
  }, [])
  const loadMore = async () => {
    setBusy(true)
    try { const data = await api.myAccessLog(rows[rows.length - 1]?.id); setRows((r) => [...r, ...data]); setMore(data.length === 100) }
    catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  if (first.loading && rows.length === 0) return <ListSkeleton rows={3} label="Loading access history" />
  if (first.error) return <ErrorState error={first.error} onRetry={first.reload} />
  return (
    <Card className="p-0 sm:p-0">
      <ul className="divide-y divide-slate-100">
        {rows.map((e) => (
          <li key={e.id} className={cn('px-4 py-3 sm:px-5', (e.emergency || !e.success) && 'bg-red-50/60')}>
            <p className="text-[15px] text-slate-900">
              <span className="font-semibold">{e.who}</span>{e.role && <span className="capitalize text-slate-600"> ({e.role})</span>} · {describe(e)}
              {e.emergency && <> <Badge tone="red">Emergency</Badge></>}
            </p>
            <p className="text-[13px] text-slate-500">{dateTime(e.at)}</p>
          </li>
        ))}
      </ul>
      {more && <div className="flex justify-center p-3"><Button variant="secondary" loading={busy} onClick={loadMore}>Show older</Button></div>}
    </Card>
  )
}

export function PatientPrivacy() {
  const [sharesKey, setSharesKey] = useState(0)
  return (
    <Page className="max-w-3xl">
      <PageHeader title="Privacy & sharing" subtitle="You decide who sees your record, and you can see everyone who did" />
      <div className="space-y-7">
        <section><SectionTitle><span className="flex items-center gap-2"><ShieldCheck className="size-5 text-mint-700" aria-hidden />Your consent</span></SectionTitle><Consents onChanged={() => setSharesKey((k) => k + 1)} /></section>
        <section><SectionTitle><span className="flex items-center gap-2"><Link2 className="size-5 text-brand-700" aria-hidden />Share with a doctor elsewhere</span></SectionTitle><Shares refreshKey={sharesKey} /></section>
        <section><SectionTitle><span className="flex items-center gap-2"><Users className="size-5 text-slate-600" aria-hidden />Who can see your record now</span></SectionTitle><CareTeam /></section>
        <section><SectionTitle><span className="flex items-center gap-2"><Eye className="size-5 text-slate-600" aria-hidden />Who has looked at your record</span></SectionTitle><AccessLog /></section>
      </div>
    </Page>
  )
}
