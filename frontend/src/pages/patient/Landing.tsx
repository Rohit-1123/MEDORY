import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { DemoButton } from '../../components/DemoButton'
import { Logo } from '../../components/Logo'
import { Button, Card, FormError, TextField } from '../../components/ui'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/useAuth'
import { todayISO } from '../../utils/format'

export function PatientLanding() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [id, setId] = useState('')
  const [dob, setDob] = useState('')
  const [last4, setLast4] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (auth.isPatient && auth.me.patient_id && !auth.loading) {
    return <Navigate to={`/patient/${encodeURIComponent(auth.me.patient_id)}`} replace />
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const me = await api.patientLogin(id.trim(), dob, last4)
      auth.clearNotice()
      auth.signedIn(me)
      navigate(`/patient/${encodeURIComponent(me.patient_id ?? id.trim())}`)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:justify-center">
      <div className="w-full max-w-md animate-fade-up">
        <Link to="/" className="mb-8 inline-block rounded-lg" aria-label="MEDORY home"><Logo /></Link>
        <h1 className="text-[28px] font-bold text-slate-900">My Health Record</h1>
        <p className="mt-1 text-[16px] text-slate-600">Confirm it’s you to see your health history.</p>

        <Card className="mt-6">
          <form onSubmit={submit} className="space-y-4">
            {auth.notice && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">{auth.notice}</p>}
            <TextField
              label="Patient ID" required value={id} onChange={(e) => setId(e.target.value)}
              placeholder="MED-2026-001245" autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false}
              className="[&_input]:font-mono"
            />
            <TextField label="Date of birth" type="date" required max={todayISO()} value={dob} onChange={(e) => setDob(e.target.value)} autoComplete="bday" />
            <TextField
              label="Last 4 digits of your phone" required value={last4} inputMode="numeric" maxLength={4} pattern="\d{4}"
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))} autoComplete="off"
              hint="The number you gave the hospital when you registered."
            />
            <FormError message={error} />
            <Button type="submit" block loading={busy}>Find My Record</Button>
          </form>
        </Card>
        <DemoButton kind="patient" />
        <p className="mt-4 text-center text-[13px] text-slate-600">
          Your Patient ID is on your hospital card or registration slip. After several wrong tries, sign-in pauses for a few minutes.
        </p>
        <p className="mt-6 text-center text-[13px] text-slate-500">
          Hospital staff? <Link to="/staff/login" className="underline">Staff sign in</Link> · <Link to="/privacy" className="underline">Privacy</Link>
        </p>
      </div>
    </div>
  )
}
