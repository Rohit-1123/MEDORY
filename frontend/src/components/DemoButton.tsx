import { FlaskConical } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../services/api'
import { useAuth } from '../services/useAuth'
import { Button } from './ui'

/** Skips sign-in by entering a sample account. Rendered only while the server has DEMO_MODE on. */
export function DemoButton({ kind }: { kind: 'staff' | 'patient' }) {
  const auth = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!auth.me.demo_mode) return null

  const go = async () => {
    setBusy(true)
    setError(null)
    try {
      const me = await api.demoLogin(kind)
      auth.clearNotice()
      auth.signedIn(me)
      navigate(kind === 'staff' ? '/staff' : `/patient/${encodeURIComponent(me.patient_id ?? '')}`, { replace: true })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-dashed border-mint-500 bg-mint-50 p-4">
      <Button type="button" block variant="secondary" loading={busy} onClick={go}>
        <FlaskConical className="size-4" aria-hidden />
        {kind === 'staff' ? 'Skip sign-in: use demo workspace' : 'Skip sign-in: view a demo record'}
      </Button>
      <p className="mt-2 text-center text-[13px] text-mint-700">Demo mode: sample patients, full access. Turn it off before real use.</p>
      {error && <p role="alert" className="mt-2 text-center text-[13px] font-medium text-red-700">{error}</p>}
    </div>
  )
}
