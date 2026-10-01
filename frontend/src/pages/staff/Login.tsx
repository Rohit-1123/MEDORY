import { LockKeyhole } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { DemoButton } from '../../components/DemoButton'
import { Logo } from '../../components/Logo'
import { Button, Card, FormError, TextField } from '../../components/ui'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/auth'

export function StaffLogin() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const next = params.get('next')
  const safeNext = next && next.startsWith('/staff') && !next.startsWith('//') ? next : '/staff'
  if (auth.isStaff && !auth.loading) return <Navigate to={safeNext} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const me = await api.login(email.trim(), password)
      auth.clearNotice()
      auth.signedIn(me)
      navigate(me.must_change_password ? '/staff/profile' : safeNext, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setPassword('')
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:justify-center">
      <div className="w-full max-w-md animate-fade-up">
        <Link to="/" className="mb-8 inline-block rounded-lg" aria-label="MEDORY home"><Logo /></Link>
        <h1 className="text-[28px] font-bold text-slate-900">Staff sign in</h1>
        <p className="mt-1 text-[16px] text-slate-600">Hospital workspace. Access is logged.</p>
        <Card className="mt-6">
          <form onSubmit={submit} className="space-y-4">
            {auth.notice && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">{auth.notice}</p>}
            <TextField label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <FormError message={error} />
            <Button type="submit" block loading={busy}><LockKeyhole className="size-4" aria-hidden />Sign in</Button>
          </form>
        </Card>
        <DemoButton kind="staff" />
        <p className="mt-6 text-center text-[14px] text-slate-600">
          {auth.me.registration_open !== false && <>New here? <Link to="/staff/register" className="font-semibold text-brand-700 underline">Request an account</Link><br /></>}
          Forgot your password? Ask your administrator to reset it.<br />
          Are you a patient? <Link to="/patient" className="font-semibold text-brand-700 underline">View your record</Link>
        </p>
        <p className="mt-6 text-center text-[13px] text-slate-500"><Link to="/privacy" className="underline">Privacy</Link> · <Link to="/terms" className="underline">Terms</Link></p>
      </div>
    </div>
  )
}
