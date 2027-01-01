import { LogOut, ShieldCheck, Star } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { OnlineBadge } from '../../components/NetworkStatus'
import { PageHeader } from '../../components/PageHeader'
import { PatientCard } from '../../components/PatientCard'
import { TwoStepCard } from '../../components/TwoStep'
import { useToast } from '../../components/useToast'
import { linkButtonClass } from '../../components/buttonStyles'
import { Button, Card, FormError, SectionTitle, TextField } from '../../components/ui'
import { Page } from '../../layouts/AppShell'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/useAuth'
import { useShortcuts } from '../../utils/shortcuts'

function ChangePassword({ forced }: { forced: boolean }) {
  const toast = useToast()
  const auth = useAuth()
  const navigate = useNavigate()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (next !== again) return setError('The new passwords don’t match.')
    setBusy(true)
    try {
      await api.changePassword(current, next)
      toast.success('Password changed. Other devices were signed out.')
      setCurrent(''); setNext(''); setAgain('')
      if (forced) {
        const me = await api.me()
        auth.signedIn(me)
        navigate('/staff', { replace: true })
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className={forced ? 'border-amber-300 bg-amber-50' : ''}>
      <SectionTitle>{forced ? 'Set a new password to continue' : 'Change password'}</SectionTitle>
      {forced && <p className="mb-3 text-[15px] text-amber-950">Your password was issued by an administrator. Choose your own before using the workspace.</p>}
      <form onSubmit={submit} className="space-y-3">
        <TextField label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <TextField label="New password" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} hint="At least 12 characters. A passphrase of several words works well." />
        <TextField label="Repeat new password" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
        <FormError message={error} />
        <Button type="submit" loading={busy}>Update password</Button>
      </form>
    </Card>
  )
}

export function Profile() {
  const { favorites } = useShortcuts()
  const auth = useAuth()
  const navigate = useNavigate()
  const user = auth.me.user
  const forced = !!auth.me.must_change_password
  const mfaForced = !forced && !!auth.me.mfa_setup_required

  return (
    <Page className="max-w-3xl">
      <PageHeader title="Profile" subtitle="Hospital Workspace" />
      <div className="space-y-4">
        {forced && <ChangePassword forced />}
        {mfaForced && <TwoStepCard forced />}
        <Card>
          <SectionTitle>Signed in as</SectionTitle>
          <dl className="space-y-2 text-[16px]">
            <div className="flex justify-between gap-4"><dt className="text-slate-600">Name</dt><dd className="font-medium">{user?.name}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-600">Email</dt><dd className="break-all font-medium">{user?.email}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-600">Role</dt><dd className="font-medium capitalize">{user?.role}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-600">Connection</dt><dd><OnlineBadge /></dd></div>
          </dl>
          <Button variant="secondary" block className="mt-4" onClick={async () => { await auth.signOut(); navigate('/staff/login', { replace: true }) }}>
            <LogOut className="size-4" aria-hidden />Sign out
          </Button>
        </Card>

        {!forced && <ChangePassword forced={false} />}
        {!forced && !mfaForced && <TwoStepCard forced={false} />}

        <Card>
          <SectionTitle>Favorite patients</SectionTitle>
          {favorites.length === 0 ? (
            <p className="flex items-center gap-2 text-[15px] text-slate-600">
              <Star className="size-4" aria-hidden />Tap the star on a patient to keep them here. Favorites stay on this device.
            </p>
          ) : (
            <ul className="space-y-3">
              {favorites.map((p) => (
                <li key={p.patient_id}><PatientCard patient={p} to={`/staff/patients/${encodeURIComponent(p.patient_id)}`} favoritable /></li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="border-green-200 bg-green-50">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-green-950"><ShieldCheck className="size-5" aria-hidden />Your access is logged</h2>
          <p className="mt-1 text-[15px] text-green-950">
            Opening, changing and downloading patient records is recorded against your account. Only look at records you need for care or administration.
          </p>
        </Card>

        <div className="flex gap-3 text-[14px]">
          <Link to="/privacy" className={linkButtonClass('ghost')}>Privacy policy</Link>
          <Link to="/terms" className={linkButtonClass('ghost')}>Terms of use</Link>
        </div>
      </div>
    </Page>
  )
}
