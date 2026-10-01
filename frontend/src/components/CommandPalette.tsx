import { Command, Search } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { BottomSheet } from './BottomSheet'
import { PatientSearch } from './PatientSearch'

interface PaletteApi {
  open: () => void
}
const Ctx = createContext<PaletteApi>({ open: () => {} })
export const usePalette = () => useContext(Ctx)

/** Global quick patient search: Ctrl/⌘+K from anywhere in the staff workspace. */
export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false)
  const open = useCallback(() => setOpen(true), [])
  const close = useCallback(() => setOpen(false), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const api = useMemo(() => ({ open }), [open])
  return (
    <Ctx.Provider value={api}>
      {children}
      <BottomSheet open={isOpen} onClose={close} title="Quick find">
        <PatientSearch
          autoFocus favoritable onOpen={close}
          hrefFor={(id) => `/staff/patients/${encodeURIComponent(id)}`}
        />
        <p className="mt-4 text-center text-[13px] text-slate-500">Press <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-sans text-[12px]">Esc</kbd> to close · <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-sans text-[12px]">Enter</kbd> opens the top match</p>
      </BottomSheet>
    </Ctx.Provider>
  )
}

export function PaletteButton({ className }: { className?: string }) {
  const { open } = usePalette()
  return (
    <button
      type="button" onClick={open}
      className={`flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 text-left text-sm text-slate-600 hover:bg-white ${className ?? ''}`}
    >
      <Search className="size-4" aria-hidden />
      <span className="flex-1">Quick find…</span>
      <kbd className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-sans text-[12px] text-slate-600"><Command className="size-3" aria-hidden />K</kbd>
    </button>
  )
}
