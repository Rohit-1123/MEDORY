import { X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { cn } from '../utils/format'
import { Button } from './ui'

interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** Blocks dismissal (Esc / backdrop) while something is saving. */
  busy?: boolean
  wide?: boolean
}

/** Bottom sheet on phones, centred dialog on larger screens. */
export function BottomSheet({ open, onClose, title, children, busy, wide }: SheetProps) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  // Keep the latest callbacks in refs so the focus/keyboard effect only runs when the sheet opens or closes.
  const onCloseRef = useRef(onClose)
  const busyRef = useRef(busy)
  useEffect(() => {
    onCloseRef.current = onClose
    busyRef.current = busy
  })

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Children (e.g. an autofocused search box) mount first; don't steal focus back from them.
    if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyRef.current) onCloseRef.current()
      if (e.key !== 'Tab' || !panel.current) return
      const focusable = panel.current.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])',
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [open])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 animate-fade-in bg-slate-900/50" onClick={() => !busy && onClose()} aria-hidden />
      <div
        ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={cn(
          'relative flex max-h-[92dvh] w-full animate-sheet-up flex-col rounded-t-3xl bg-white shadow-2xl',
          'sm:animate-pop sm:rounded-3xl',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-xl',
        )}
      >
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden" aria-hidden />
        <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
          <h2 id={titleId} className="text-xl font-semibold text-slate-900">{title}</h2>
          <button
            onClick={onClose} disabled={busy} aria-label="Close"
            className="flex size-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-40"
          >
            <X className="size-5" />
          </button>
        </header>
        <div className="overflow-y-auto overscroll-contain px-5 pb-6 pt-1">{children}</div>
      </div>
    </div>
  )
}

interface ConfirmProps {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  loading?: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', loading, onCancel, onConfirm }: ConfirmProps) {
  return (
    <BottomSheet open={open} onClose={onCancel} title={title} busy={loading}>
      <p className="text-[15px] text-slate-700">{message}</p>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={onCancel} disabled={loading}>Cancel</Button>
        <Button variant="danger" onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
      </div>
    </BottomSheet>
  )
}
