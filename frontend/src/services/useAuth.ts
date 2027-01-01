import { createContext, useContext } from 'react'
import type { Me } from '../types'

export interface AuthApi {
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

export const Ctx = createContext<AuthApi | null>(null)

export function useAuth(): AuthApi {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
