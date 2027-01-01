import { LockKeyhole } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { DemoButton } from '../../components/DemoButton'
import { Logo } from '../../components/Logo'
import { CodeField } from '../../components/TwoStep'
import { Button, Card, FormError, TextField } from '../../components/ui'
import { ApiError, api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/useAuth'
import type { Me } from '../../types'

export function StaffLogin() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ticket, setTicket] = useState<string | null>(null) // password accepted, waiting for the code
  const [code, setCode] = useState('')

  const next = params.get('next')
  const safeNext = next && next.startsWith('/staff') && !next.startsWith('//') ? next : '/staff'
  if (auth.isStaff && !auth.loading) return <Navigate to={safeNext} replace />

  const finish = (me: Me) => {
    auth.clearNotice()
    auth.signedIn(me)
    navigate(me.must_change_password || me.mfa_setup_required ? '/staff/profile' : safeNext, { replace: true })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const res = await api.login(email.trim(), password)
      setPassword('')
      if ('mfa_required' in res) {
        setTicket(res.mfa_ticket)
        setBusy(false)
        return
      }
      finish(res)
    } catch (err) {
      setError(errorMessage(err))
      setPassword('')
      setBusy(false)
    }
  }

  const submitCode = async (e: FormEvent) => {
    e.preventDefault()
    if (!ticket) return
    setError(null)
    setBusy(true)
    try {
      finish(await api.loginMfa(ticket, code))
    } catch (err) {
      setError(errorMessage(err))
      setCode('')
      setBusy(false)
      // The ticket lasts 5 minutes; after that, start again from the password.
      if (err instanceof ApiError && err.code === 'MFA_TICKET_EXPIRED') setTicket(null)
    }
  }

  const restart = () => { setTicket(null); setCode(''); setError(null) }

  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:justify-center">
      <div className="w-full max-w-md animate-fade-up">
        <Link to="/" className="mb-8 inline-block rounded-lg" aria-label="MEDORY home"><Logo /></Link>
        <h1 className="text-[28px] font-bold text-slate-900">{ticket ? 'Two-step sign-in' : 'Staff sign in'}</h1>
        <p className="mt-1 text-[16px] text-slate-600">Hospital workspace. Access is logged.</p>
        <Card className="mt-6">
          {ticket ? (
            <form onSubmit={submitCode} className="space-y-4">
              <p className="text-[15px] text-slate-700">Enter the code from your authenticator app to finish signing in.</p>
              <CodeField value={code} onChange={setCode} autoFocus />
              <FormError message={error} />
              <Button type="submit" block loading={busy}><LockKeyhole className="size-4" aria-hidden />Verify</Button>
              <button type="button" onClick={restart} className="min-h-11 w-full text-center text-[14px] font-semibold text-brand-700 underline">
                Start again
              </button>
            </form>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {auth.notice && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">{auth.notice}</p>}
              <TextField label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
              <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              <FormError message={error} />
              <Button type="submit" block loading={busy}><LockKeyhole className="size-4" aria-hidden />Sign in</Button>
            </form>
          )}
        </Card>
        {!ticket && <DemoButton kind="staff" />}
        <p className="mt-6 text-center text-[14px] text-slate-600">
          {auth.me.registration_open !== false && <>New here? <Link to="/staff/register" className="font-semibold text-brand-700 underline">Request an account</Link><br /></>}
          Forgot your password or lost your phone? Ask your administrator.<br />
          Are you a patient? <Link to="/patient" className="font-semibold text-brand-700 underline">View your record</Link>
        </p>
        <p className="mt-6 text-center text-[13px] text-slate-500"><Link to="/privacy" className="underline">Privacy</Link> · <Link to="/terms" className="underline">Terms</Link></p>
      </div>
    </div>
  )
}
