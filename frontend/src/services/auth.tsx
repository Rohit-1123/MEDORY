import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Navigate, useLocation, useParams } from 'react-router-dom'
import { ProfileSkeleton } from '../components/LoadingSkeleton'
import type { Me } from '../types'
import { api, setCsrfToken } from './api'

interface AuthApi {
  me: Me
  loading: boolean
  notice: string | null
  isStaff: boolean
  isPatient: boolean
  can: (permission: string) => boolean
  signedIn: (me: Me) => void
  signOut: (notice?: string) => Promise<void>
  clearNotice: () => void
}

const Ctx = createContext<AuthApi | null>(null)
const ANON: Me = { authenticated: false }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me>(ANON)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)

  const apply = useCallback((next: Me) => {
    setCsrfToken(next.csrf_token ?? '')
    // Signed-out responses from the server carry the feature flags; keep the last known ones otherwise.
    setMe((prev) => ({ demo_mode: prev.demo_mode, registration_open: prev.registration_open, ...next }))
  }, [])

  useEffect(() => {
    api.me().then(apply, () => apply(ANON)).finally(() => setLoading(false))
  }, [apply])

  // The server ended the session (idle timeout, deactivation, another device changed the password).
  useEffect(() => {
    const onExpired = () => {
      apply(ANON)
      setNotice('Your session ended. Please sign in again.')
    }
    window.addEventListener('medory:unauthorized', onExpired)
    return () => window.removeEventListener('medory:unauthorized', onExpired)
  }, [apply])

  const signOut = useCallback(async (msg?: string) => {
    try {
      await api.logout()
    } catch {
      /* the cookie may already be gone */
    }
    apply(ANON)
    setNotice(msg ?? null)
  }, [apply])

  // Sign out on inactivity, so an unattended shared screen doesn't stay open.
  const idle = me.authenticated ? me.idle_minutes ?? 30 : 0
  const lastActivity = useRef(Date.now())
  useEffect(() => {
    if (!idle) return
    lastActivity.current = Date.now()
    const bump = () => { lastActivity.current = Date.now() }
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart']
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    const timer = setInterval(() => {
      if (Date.now() - lastActivity.current > idle * 60_000) void signOut('You were signed out after a period of inactivity.')
    }, 15_000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump))
      clearInterval(timer)
    }
  }, [idle, signOut])

  const value = useMemo<AuthApi>(() => ({
    me, loading, notice,
    isStaff: me.kind === 'staff',
    isPatient: me.kind === 'patient',
    can: (p) => !!me.permissions?.includes(p),
    signedIn: apply,
    signOut,
    clearNotice: () => setNotice(null),
  }), [me, loading, notice, apply, signOut])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthApi {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

export function RequireStaff({ children, permission }: { children: ReactNode; permission?: string }) {
  const { loading, isStaff, me, can } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="mx-auto max-w-xl p-6"><ProfileSkeleton /></div>
  if (!isStaff) return <Navigate to={`/staff/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  if ((me.must_change_password || me.mfa_setup_required) && loc.pathname !== '/staff/profile') {
    return <Navigate to="/staff/profile" replace />
  }
  if (permission && !can(permission)) return <Navigate to="/staff" replace />
  return <>{children}</>
}

export function RequirePatient({ children }: { children: ReactNode }) {
  const { loading, isPatient, me } = useAuth()
  const { pid = '' } = useParams()
  const loc = useLocation()
  if (loading) return <div className="mx-auto max-w-xl p-6"><ProfileSkeleton /></div>
  if (!isPatient || !me.patient_id) return <Navigate to="/patient" replace />
  // A patient can only ever be on their own record: normalise any other URL to it.
  if (pid.toUpperCase() !== me.patient_id.toUpperCase()) {
    return <Navigate to={loc.pathname.replace(pid, me.patient_id)} replace />
  }
  return <>{children}</>
}
