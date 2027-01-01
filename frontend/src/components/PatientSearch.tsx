import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAsync } from '../hooks/useAsync'
import { useDebounced } from '../hooks/useDebounced'
import { api } from '../services/api'
import { ErrorState, PatientNotFound } from './EmptyState'
import { ListSkeleton } from './LoadingSkeleton'
import { PatientCard } from './PatientCard'
import { cn } from '../utils/format'

interface Props {
  /** Where selecting a patient leads. */
  hrefFor: (patientId: string) => string
  /** Content shown while the box is empty (e.g. recent patients). If omitted, recent patients are listed. */
  whenEmpty?: ReactNode
  autoFocus?: boolean
  favoritable?: boolean
  onOpen?: (p: { patient_id: string; full_name: string }) => void
  large?: boolean
}

export function PatientSearch({ hrefFor, whenEmpty, autoFocus, favoritable, onOpen, large }: Props) {
  const [q, setQ] = useState('')
  const debounced = useDebounced(q.trim(), 120)
  const input = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const searching = debounced.length > 0 || !whenEmpty

  const { data, error, loading, reload } = useAsync(
    () => (searching ? api.searchPatients(debounced) : Promise.resolve(undefined)),
    [debounced, searching],
  )

  useEffect(() => {
    if (autoFocus) input.current?.focus()
  }, [autoFocus])

  const items = data?.items ?? []
  const settled = debounced === q.trim()

  const open = (p: { patient_id: string; full_name: string }) => {
    onOpen?.(p)
    navigate(hrefFor(p.patient_id))
  }

  return (
    <div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (items[0] && settled && !loading) open(items[0]) // Enter jumps straight to the best match
        }}
      >
        <label htmlFor="patient-search" className="sr-only">Search by Patient ID, name, phone or ABHA</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-500" aria-hidden />
          <input
            id="patient-search" ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Patient ID / Name / Phone / ABHA" autoComplete="off" autoCapitalize="off" spellCheck={false}
            enterKeyHint="search"
            className={cn(
              'w-full rounded-2xl border-2 border-slate-300 bg-white pl-12 pr-12 text-slate-900 placeholder:text-slate-500',
              'focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-500/20',
              large ? 'h-16 text-base sm:text-lg' : 'h-14 text-base',
            )}
          />
          {q && (
            <button
              type="button" aria-label="Clear search" onClick={() => { setQ(''); input.current?.focus() }}
              className="absolute right-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            >
              <X className="size-5" />
            </button>
          )}
        </div>
        <p className="mt-2 px-1 text-[13px] text-slate-600">e.g. MED-2026-001245 · Rohit · 9876543210</p>
      </form>

      <div className="mt-4" aria-live="polite">
        {!searching ? (
          whenEmpty
        ) : error ? (
          <ErrorState error={error} onRetry={reload} title="Search unavailable" />
        ) : loading && !data ? (
          <ListSkeleton rows={3} label="Searching patients" />
        ) : debounced && items.length === 0 ? (
          <PatientNotFound query={debounced} />
        ) : (
          <>
            {debounced && (
              <p className="mb-2 px-1 text-sm font-medium text-slate-700">
                {items.length} {items.length === 1 ? 'patient' : 'patients'} found
              </p>
            )}
            <ul className={cn('space-y-3 transition-opacity', loading && 'opacity-60')}>
              {items.map((p, i) => (
                <li key={p.patient_id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 6) * 25}ms` }}>
                  <PatientCard
                    patient={p} to={hrefFor(p.patient_id)} favoritable={favoritable}
                    onNavigate={() => onOpen?.(p)}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
