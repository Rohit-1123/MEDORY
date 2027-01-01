import { CheckCircle2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../../components/Logo'
import { Button, Card, FormError, TextField } from '../../components/ui'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/useAuth'

export function StaffRegister() {
  const auth = useAuth()
  const [v, setV] = useState({ name: '', email: '', password: '', again: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((cur) => ({ ...cur, [k]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (v.password !== v.again) return setError('The passwords do not match.')
    setBusy(true)
    try {
      await api.register(v.name.trim(), v.email.trim(), v.password)
      setDone(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:justify-center">
      <div className="w-full max-w-md animate-fade-up">
        <Link to="/" className="mb-8 inline-block rounded-lg" aria-label="MEDORY home"><Logo /></Link>
        {done ? (
          <Card className="text-center">
            <CheckCircle2 className="mx-auto size-10 text-green-700" aria-hidden />
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Request received</h1>
            <p className="mt-2 text-[16px] text-slate-700">
              An administrator will review your account. You can sign in as soon as it is approved.
            </p>
            <Link to="/staff/login" className="mt-5 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-700 px-6 font-semibold text-white hover:bg-brand-800">Back to sign in</Link>
          </Card>
        ) : auth.me.registration_open === false ? (
          <Card>
            <h1 className="text-2xl font-bold text-slate-900">Registration is closed</h1>
            <p className="mt-2 text-[16px] text-slate-700">Ask your administrator to create your account.</p>
            <Link to="/staff/login" className="mt-4 inline-block font-semibold text-brand-700 underline">Back to sign in</Link>
          </Card>
        ) : (
          <>
            <h1 className="text-[28px] font-bold text-slate-900">Request an account</h1>
            <p className="mt-1 text-[16px] text-slate-600">New accounts start with front-desk access and need an administrator&apos;s approval.</p>
            <Card className="mt-6">
              <form onSubmit={submit} className="space-y-4">
                <TextField label="Full name" required value={v.name} onChange={set('name')} autoComplete="name" autoFocus />
                <TextField label="Work email" type="email" required value={v.email} onChange={set('email')} autoComplete="username" />
                <TextField label="Password" type="password" required value={v.password} onChange={set('password')} autoComplete="new-password" hint="At least 12 characters. A passphrase of several words works well." />
                <TextField label="Repeat password" type="password" required value={v.again} onChange={set('again')} autoComplete="new-password" />
                <FormError message={error} />
                <Button type="submit" block loading={busy}><UserPlus className="size-4" aria-hidden />Request account</Button>
              </form>
            </Card>
            <p className="mt-6 text-center text-[14px] text-slate-600">Already approved? <Link to="/staff/login" className="font-semibold text-brand-700 underline">Sign in</Link></p>
          </>
        )}
      </div>
    </div>
  )
}
