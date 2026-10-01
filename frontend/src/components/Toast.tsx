import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { cn } from '../utils/format'

interface ToastItem {
  id: number
  kind: 'success' | 'error'
  message: string
}
interface ToastApi {
  success: (message: string) => void
  error: (message: string) => void
}

const Ctx = createContext<ToastApi | null>(null)
let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: number) => setItems((cur) => cur.filter((t) => t.id !== id)), [])
  const push = useCallback(
    (kind: ToastItem['kind'], message: string) => {
      const id = nextId++
      setItems((cur) => [...cur.slice(-2), { id, kind, message }])
      setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 3500)
    },
    [dismiss],
  )
  const api = useMemo<ToastApi>(
    () => ({ success: (m) => push('success', m), error: (m) => push('error', m) }),
    [push],
  )

  return (
    <Ctx.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex flex-col items-center gap-2 px-4 lg:bottom-6"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex max-w-md animate-pop items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-medium text-white shadow-lg',
              t.kind === 'success' ? 'bg-slate-900' : 'bg-red-800',
            )}
          >
            {t.kind === 'success' ? (
              <CheckCircle2 className="size-5 shrink-0 text-mint-100" aria-hidden />
            ) : (
              <AlertCircle className="size-5 shrink-0" aria-hidden />
            )}
            <span>{t.message}</span>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss message" className="-mr-1 rounded p-1 hover:bg-white/10">
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}
