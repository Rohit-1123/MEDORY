import { AlertTriangle, Lock, ShieldAlert, UserMinus, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useAsync } from '../hooks/useAsync'
import { api, errorMessage } from '../services/api'
import { useAuth } from '../services/useAuth'
import type { ConsentPurpose, PatientDetail } from '../types'
import { dateTime, localDate, timeLeft } from '../utils/format'
import { BottomSheet, ConfirmDialog } from './BottomSheet'
import { useToast } from './useToast'
import { Badge, Button, Card, FormError, SectionTitle, SelectField, TextArea, TextField } from './ui'

const ROLE_LABEL: Record<string, string> = { admin: 'Administrator', doctor: 'Doctor', nurse: 'Nurse', receptionist: 'Front desk' }

/** Shown above the workspace while the viewer is using emergency access. */
export function EmergencyBanner({ patient }: { patient: PatientDetail }) {
  if (patient.access?.via !== 'emergency' || !patient.access.expires_at) return null
  return (
    <div role="status" className="mb-5 flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-red-900">
      <ShieldAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p className="text-[15px]"><strong>Emergency access</strong> ends {timeLeft(patient.access.expires_at)}. Everything you open is logged and an administrator will review it.</p>
    </div>
  )
}

/** Takes the timeline's place when the viewer may not see clinical data. */
export function RestrictedPanel({ patient, onUnlocked }: { patient: PatientDetail; onUnlocked: () => void }) {
  const { can } = useAuth()
  const [open, setOpen] = useState(false)
  const clinician = can('record:read')
  return (
    <Card className="border-dashed text-center">
      <Lock className="mx-auto size-8 text-slate-400" aria-hidden />
      <h2 className="mt-2 text-lg font-semibold text-slate-900">Clinical record restricted</h2>
      <p className="mx-auto mt-1 max-w-md text-[15px] text-slate-600">
        {clinician
          ? `You're not on ${patient.full_name}'s care team. Ask the front desk or the treating doctor to add you.`
          : 'Clinical history is visible to the patient’s care team only. You can update contact details and manage the care team.'}
      </p>
      {patient.access?.can_break_glass && (
        <Button variant="danger" className="mt-4" onClick={() => setOpen(true)}>
          <AlertTriangle className="size-4" aria-hidden />Emergency access
        </Button>
      )}
      <BreakGlassSheet open={open} patient={patient} onClose={() => setOpen(false)} onDone={() => { setOpen(false); onUnlocked() }} />
    </Card>
  )
}

function BreakGlassSheet({ open, patient, onClose, onDone }: { open: boolean; patient: PatientDetail; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [ack, setAck] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try {
      await api.breakGlass(patient.patient_id, reason.trim())
      toast.success('Emergency access granted for a limited time.')
      setReason(''); setAck(false); onDone()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title="Emergency access" busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-900">
          Use this only when {patient.full_name} needs care now and you can’t be added to the care team in time.
          Access is temporary, your reason is recorded, and an administrator reviews every use.
        </div>
        <TextArea label="Reason" required minLength={15} maxLength={500} rows={3} value={reason} onChange={(e) => setReason(e.target.value)}
          hint="Be specific, e.g. “Unconscious in ER, need allergy and medication history”." />
        <label className="flex items-start gap-3 text-[15px] text-slate-800">
          <input type="checkbox" className="mt-1 size-5 shrink-0" checked={ack} onChange={(e) => setAck(e.target.checked)} required />
          I understand this access is logged against my name and will be reviewed.
        </label>
        <FormError message={error} />
        <Button type="submit" variant="danger" block loading={busy} disabled={!ack || reason.trim().length < 15}>Open record</Button>
      </form>
    </BottomSheet>
  )
}

export function CareTeamCard({ patientId, onChanged }: { patientId: string; onChanged?: () => void }) {
  const toast = useToast()
  const { can, me } = useAuth()
  const manage = can('careteam:manage')
  const team = useAsync(() => api.careTeam(patientId), [patientId])
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<{ id: number; name: string } | null>(null)

  const remove = async () => {
    if (!removing) return
    try {
      await api.removeCare(patientId, removing.id)
      toast.success(`${removing.name} was removed from the care team.`)
      setRemoving(null); team.reload(); onChanged?.()
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <Card>
      <SectionTitle action={manage && <Button variant="ghost" className="min-h-10 px-3" onClick={() => setAdding(true)}><UserPlus className="size-4" aria-hidden />Add</Button>}>
        <span className="flex items-center gap-2"><Users className="size-5 text-slate-500" aria-hidden />Care team</span>
      </SectionTitle>
      {team.loading && !team.data ? <p className="text-[15px] text-slate-500">Loading…</p> : team.error ? (
        <p className="text-[15px] text-red-700">{errorMessage(team.error)}</p>
      ) : !team.data?.length ? (
        <p className="text-[15px] text-slate-600">Nobody is assigned yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {team.data.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">{g.user_name}{g.user_id === me.user?.id && <span className="text-slate-500"> (you)</span>}</p>
                <p className="text-[13px] text-slate-600">
                  {ROLE_LABEL[g.user_role] ?? g.user_role} · {g.kind === 'emergency' ? <Badge tone="red">Emergency</Badge> : 'until'} {g.kind === 'care' ? localDate(g.expires_at) : `ends ${timeLeft(g.expires_at)}`}
                </p>
              </div>
              {manage && g.kind === 'care' && (
                <button type="button" aria-label={`Remove ${g.user_name} from the care team`} onClick={() => setRemoving({ id: g.id, name: g.user_name })}
                  className="flex size-10 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700">
                  <UserMinus className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <AssignSheet open={adding} patientId={patientId} onClose={() => setAdding(false)} onDone={() => { setAdding(false); team.reload(); onChanged?.() }} />
      <ConfirmDialog
        open={!!removing} onCancel={() => setRemoving(null)} onConfirm={remove}
        title="Remove from care team?" confirmLabel="Remove"
        message={`${removing?.name ?? ''} will lose access to this patient’s clinical record straight away.`}
      />
    </Card>
  )
}

function AssignSheet({ open, patientId, onClose, onDone }: { open: boolean; patientId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const { me } = useAuth()
  const people = useAsync(() => (open ? api.clinicians() : Promise.resolve([])), [open])
  const [userId, setUserId] = useState('')
  const [days, setDays] = useState('30')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const choices = (people.data ?? []).filter((c) => c.id !== me.user?.id)

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try {
      await api.assignCare(patientId, Number(userId), reason.trim(), Number(days))
      toast.success('Added to the care team.')
      setUserId(''); setReason(''); onDone()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title="Add to care team" busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        <SelectField label="Clinician" required value={userId} onChange={(e) => setUserId(e.target.value)}
          hint="You can’t add yourself: ask a colleague, or use emergency access.">
          <option value="" disabled>{people.loading ? 'Loading…' : 'Choose a doctor or nurse'}</option>
          {choices.map((c) => <option key={c.id} value={c.id}>{c.name} ({ROLE_LABEL[c.role] ?? c.role})</option>)}
        </SelectField>
        <SelectField label="For" value={days} onChange={(e) => setDays(e.target.value)}>
          <option value="1">1 day</option>
          <option value="7">1 week</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
          <option value="365">1 year (long-term care)</option>
        </SelectField>
        <TextField label="Reason (optional)" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Admitted to ward 4, OPD appointment, referral" />
        <FormError message={error} />
        <Button type="submit" block loading={busy} disabled={!userId}>Add</Button>
      </form>
    </BottomSheet>
  )
}

const PURPOSE_LABEL: Record<ConsentPurpose, string> = {
  treatment: 'Treatment at this hospital',
  external_sharing: 'Sharing with outside doctors',
}

export function ConsentCard({ patientId }: { patientId: string }) {
  const toast = useToast()
  const { can } = useAuth()
  const consents = useAsync(() => api.patientConsents(patientId), [patientId])
  const [changing, setChanging] = useState<{ purpose: ConsentPurpose; action: 'grant' | 'withdraw' } | null>(null)

  const apply = async () => {
    if (!changing) return
    try {
      await api.recordConsent(patientId, changing.purpose, changing.action)
      toast.success('Consent recorded.')
      setChanging(null); consents.reload()
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <Card>
      <SectionTitle>Consent</SectionTitle>
      {!consents.data ? <p className="text-[15px] text-slate-500">{consents.error ? errorMessage(consents.error) : 'Loading…'}</p> : (
        <>
          <ul className="space-y-3">
            {consents.data.current.map((c) => (
              <li key={c.purpose} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{PURPOSE_LABEL[c.purpose]}</p>
                  <p className="text-[13px] text-slate-600">{c.at ? `${c.granted ? 'Given' : 'Withdrawn'} ${dateTime(c.at)}` : 'Not given'}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {c.granted ? <Badge tone="green">Given</Badge> : <Badge tone={c.at ? 'red' : 'slate'}>{c.at ? 'Withdrawn' : 'Not given'}</Badge>}
                  {can('patient:write') && (
                    <button type="button" className="text-[13px] font-semibold text-brand-700 underline"
                      onClick={() => setChanging({ purpose: c.purpose, action: c.granted ? 'withdraw' : 'grant' })}>
                      {c.granted ? 'Record withdrawal' : 'Record consent'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {consents.data.history.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-[14px] font-semibold text-slate-600">History ({consents.data.history.length})</summary>
              <ul className="mt-2 space-y-2 text-[13px] text-slate-700">
                {consents.data.history.map((e) => (
                  <li key={e.id}><span className="font-medium">{e.action === 'grant' ? 'Given' : 'Withdrawn'}: {PURPOSE_LABEL[e.purpose]}</span><br />{dateTime(e.at)} · {e.actor_label} · notice {e.notice_version}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      <ConfirmDialog
        open={!!changing} onCancel={() => setChanging(null)} onConfirm={apply}
        title={changing?.action === 'grant' ? 'Record consent?' : 'Record withdrawal?'}
        confirmLabel="Record"
        message={`Only record what the patient told you in person or signed on paper. It is saved under your name.${changing?.purpose === 'external_sharing' && changing.action === 'withdraw' ? ' Withdrawing ends every share code the patient has created.' : ''}`}
      />
    </Card>
  )
}
