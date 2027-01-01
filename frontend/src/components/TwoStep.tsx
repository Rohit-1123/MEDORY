import { ShieldCheck, Smartphone } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../services/api'
import { useAuth } from '../services/useAuth'
import { useToast } from './useToast'
import { Badge, Button, Card, FormError, SectionTitle, TextField } from './ui'

/** Six-digit code input shared by setup and sign-in. */
export function CodeField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <TextField
      label="6-digit code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required
      value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus}
      className="[&_input]:font-mono [&_input]:text-xl [&_input]:tracking-[0.3em]"
      hint="From your authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…)."
    />
  )
}

export function TwoStepCard({ forced }: { forced: boolean }) {
  const auth = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const enabled = !!auth.me.mfa_enabled

  const start = async () => {
    setBusy(true); setError(null)
    try {
      const { secret, otpauth_uri } = await api.mfaSetup()
      const QRCode = (await import('qrcode')).default // only this screen needs it: keep it out of the main bundle
      setSetup({ secret, qr: await QRCode.toDataURL(otpauth_uri, { margin: 1, width: 220 }) })
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }

  const confirm = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try {
      auth.signedIn(await api.mfaEnable(code))
      toast.success('Two-step sign-in is on. Other devices were signed out.')
      setSetup(null); setCode('')
      if (forced) navigate('/staff', { replace: true })
    } catch (err) { setError(errorMessage(err)); setCode('') } finally { setBusy(false) }
  }

  const disable = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { auth.signedIn(await api.mfaDisable(password)); toast.success('Two-step sign-in turned off.'); setPassword('') }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Card className={forced ? 'border-amber-300 bg-amber-50' : ''}>
      <SectionTitle action={enabled ? <Badge tone="green">On</Badge> : <Badge tone={forced ? 'amber' : 'slate'}>Off</Badge>}>
        Two-step sign-in
      </SectionTitle>
      {forced && <p className="mb-3 text-[15px] text-amber-950">Your hospital requires a second step at sign-in. Set it up once with an authenticator app on your phone; it takes about a minute.</p>}

      {enabled ? (
        <>
          <p className="flex items-start gap-2 text-[15px] text-slate-700"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-mint-700" aria-hidden />
            Signing in needs your password and a code from your phone. Lost your phone? Ask an administrator to reset two-step sign-in.</p>
          <details className="mt-3">
            <summary className="cursor-pointer text-[14px] font-semibold text-slate-600">Turn off</summary>
            <form onSubmit={disable} className="mt-3 space-y-3">
              <TextField label="Confirm with your password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              <FormError message={error} />
              <Button type="submit" variant="secondary" loading={busy}>Turn off two-step sign-in</Button>
            </form>
          </details>
        </>
      ) : !setup ? (
        <>
          {!forced && <p className="mb-3 text-[15px] text-slate-700">Protect your account with a code from your phone, so a stolen password isn’t enough.</p>}
          <FormError message={error} />
          <Button onClick={start} loading={busy}><Smartphone className="size-4" aria-hidden />Set up two-step sign-in</Button>
        </>
      ) : (
        <form onSubmit={confirm} className="space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-[15px] text-slate-800">
            <li>Open your authenticator app and add an account.</li>
            <li>Scan this code, or type the key below.</li>
            <li>Enter the 6-digit code the app shows.</li>
          </ol>
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <img src={setup.qr} alt="QR code for your authenticator app" width={220} height={220} className="rounded-xl border border-slate-200 bg-white" />
            <div className="min-w-0 text-center sm:text-left">
              <p className="text-[13px] font-medium text-slate-600">Setup key</p>
              <p className="break-all font-mono text-[15px] font-semibold tracking-wider text-slate-900">{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</p>
              <p className="mt-2 text-[13px] text-slate-600">Keep this private: anyone with it can generate your codes.</p>
            </div>
          </div>
          <CodeField value={code} onChange={setCode} autoFocus />
          <FormError message={error} />
          <Button type="submit" loading={busy}>Turn on</Button>
        </form>
      )}
    </Card>
  )
}
