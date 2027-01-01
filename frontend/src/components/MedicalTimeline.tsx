import { ChevronDown, ClipboardList, Paperclip, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import type { TimelineFilter, TimelineItem } from '../types'
import { cn, dayNumber, groupByMonth, shortMonth } from '../utils/format'
import { EmptyState, ErrorState } from './EmptyState'
import { TimelineSkeleton } from './LoadingSkeleton'
import { QuickLook } from './QuickLook'
import { RECORD_META } from './recordMeta'
import { Button, Spinner } from './ui'

const FILTERS: { key: TimelineFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'visits', label: 'Visits' },
  { key: 'prescriptions', label: 'Prescriptions' },
  { key: 'reports', label: 'Reports' },
  { key: 'diagnoses', label: 'Diagnoses' },
  { key: 'admissions', label: 'Admissions' },
  { key: 'documents', label: 'Documents' },
]

export function FilterChips({ value, onChange }: { value: TimelineFilter; onChange: (f: TimelineFilter) => void }) {
  return (
    <div role="group" aria-label="Filter timeline" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      {FILTERS.map((f) => (
        <button
          key={f.key} type="button" aria-pressed={value === f.key} onClick={() => onChange(f.key)}
          className={cn(
            'min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-semibold transition-colors',
            value === f.key
              ? 'border-brand-700 bg-brand-700 text-white'
              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
          )}
        >
          {f.label}
        </button>
      ))}
    </div>
  )
}

export function TimelineEvent({ item, to, personal }: { item: TimelineItem; to: string; personal?: boolean }) {
  const meta = RECORD_META[item.record_type]
  const Icon = meta.icon
  const [open, setOpen] = useState(false)
  const showTitle = item.title && item.title !== meta.label
  const who = [item.doctor_name, item.department].filter(Boolean).join(' · ')

  return (
    <li className="relative flex gap-3 animate-fade-up">
      <div className="w-11 shrink-0 pt-3 text-center leading-none" aria-hidden>
        <div className="text-xl font-bold text-slate-900">{dayNumber(item.record_date)}</div>
        <div className="mt-0.5 text-[12px] font-medium uppercase text-slate-500">{shortMonth(item.record_date)}</div>
      </div>
      <span aria-hidden className={cn('absolute left-[52px] top-[18px] size-2.5 rounded-full ring-4 ring-canvas', meta.dot)} />
      <div className="ml-3 min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors hover:border-brand-200">
      <Link to={to} className="block min-h-[72px] rounded-2xl p-4 pb-3 active:bg-slate-50">
        <span className="sr-only">{item.record_date}: </span>
        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold', meta.chip)}>
          <Icon className="size-3.5" aria-hidden />{meta.label}
        </span>
        {showTitle && <span className="mt-1.5 block text-[16px] font-semibold text-slate-900">{item.title}</span>}
        {item.summary && (
          <span className={cn('block line-clamp-2 text-[15px] text-slate-800', showTitle ? 'mt-0.5' : 'mt-1.5 font-semibold')}>
            {item.summary}
          </span>
        )}
        {!personal && who && <span className="mt-1 block text-[13px] text-slate-600">{who}</span>}
        {personal && item.doctor_name && <span className="mt-1 block text-[13px] text-slate-600">with {item.doctor_name}</span>}
        {item.document_count > 0 && (
          <span className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-medium text-slate-600">
            <Paperclip className="size-3.5" aria-hidden />{item.document_count} attached {item.document_count === 1 ? 'file' : 'files'}
          </span>
        )}
      </Link>
      {item.record_type !== 'document' && (
        <div className="border-t border-slate-100 px-4">
          <button
            type="button" aria-expanded={open} aria-controls={`peek-${item.id}`} onClick={() => setOpen((o) => !o)}
            className="flex min-h-11 w-full items-center gap-1 text-[14px] font-semibold text-brand-700"
          >
            <ChevronDown className={cn('size-4 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
            {open ? 'Hide details' : 'Quick look'}
          </button>
          <div id={`peek-${item.id}`} className={cn('grid transition-[grid-template-rows] duration-200 ease-out', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
            <div className="overflow-hidden">
              {open && (
                <div className="pb-4 pt-1">
                  <QuickLook recordId={item.id} />
                  <Link to={to} className="mt-3 inline-flex min-h-11 items-center text-[14px] font-semibold text-brand-700 underline">Open full record</Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </li>
  )
}

interface Props {
  patientId: string
  filter: TimelineFilter
  hrefFor: (item: TimelineItem) => string
  /** Bump to refetch from page 1 (e.g. after saving a record). */
  reloadKey?: number
  personal?: boolean
  onAddFirst?: () => void
  pageSize?: number
}

/** A new patient, filter or reloadKey starts a fresh list, so rows of the previous one can never linger. */
export function MedicalTimeline({ reloadKey = 0, ...props }: Props) {
  return <Timeline key={`${props.patientId}|${props.filter}|${reloadKey}`} {...props} />
}

function Timeline({ patientId, filter, hrefFor, personal, onAddFirst, pageSize = 25 }: Omit<Props, 'reloadKey'>) {
  const [items, setItems] = useState<TimelineItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<unknown>()
  const gen = useRef(0)

  const loadFirst = useCallback(() => {
    const id = ++gen.current
    api.timeline(patientId, filter, 1, pageSize).then(
      (res) => {
        if (id !== gen.current) return
        setItems(res.items)
        setPage(1)
        setHasMore(res.has_more)
        setStatus('ready')
      },
      (err) => {
        if (id !== gen.current) return
        setError(err)
        setStatus('error')
      },
    )
  }, [patientId, filter, pageSize])

  useEffect(() => {
    loadFirst()
  }, [loadFirst])

  const loadMore = useCallback(() => {
    if (loadingMore || !hasMore) return
    const id = gen.current
    setLoadingMore(true)
    setStatus('ready')
    api.timeline(patientId, filter, page + 1, pageSize).then(
      (res) => {
        if (id !== gen.current) return
        setItems((cur) => [...cur, ...res.items])
        setPage(res.page)
        setHasMore(res.has_more)
        setLoadingMore(false)
      },
      (err) => {
        if (id !== gen.current) return
        setError(err)
        setStatus('error') // stops the scroll observer, which would otherwise retry in a tight loop
        setLoadingMore(false)
      },
    )
  }, [loadingMore, hasMore, patientId, filter, page, pageSize])

  // Infinite scroll: load older history as the sentinel approaches the viewport.
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasMore || status === 'error') return
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), { rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, loadMore, status])

  if (status === 'loading') return <TimelineSkeleton />
  if (status === 'error' && items.length === 0) {
    return <ErrorState error={error} title="Couldn't load the timeline" onRetry={() => { setStatus('loading'); loadFirst() }} />
  }
  if (items.length === 0) {
    return filter === 'all' ? (
      <EmptyState
        icon={ClipboardList} title="No medical records yet"
        message="Records added for this patient will appear here."
        action={onAddFirst && <Button onClick={onAddFirst}><Plus className="size-5" aria-hidden />Add First Record</Button>}
      />
    ) : filter === 'reports' ? (
      <EmptyState icon={ClipboardList} title="No reports available" message="Laboratory and medical reports will appear here once uploaded." />
    ) : (
      <EmptyState icon={ClipboardList} title="Nothing here yet" message="No records of this kind have been added." />
    )
  }

  return (
    <div>
      {groupByMonth(items).map((group) => (
        <section key={group.label} className="mb-5" aria-label={group.label}>
          <h3 className="sticky top-0 z-10 -mx-4 bg-canvas/95 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-slate-600 backdrop-blur sm:mx-0 sm:px-0">
            {group.label}
          </h3>
          <ol className="relative mt-1 space-y-3 before:absolute before:bottom-2 before:left-[57px] before:top-2 before:w-px before:bg-slate-200">
            {group.items.map((item) => (
              <TimelineEvent key={item.id} item={item} to={hrefFor(item)} personal={personal} />
            ))}
          </ol>
        </section>
      ))}
      {hasMore && status !== 'error' && (
        <div ref={sentinel} className="flex justify-center py-4">
          {loadingMore ? <Spinner label="Loading older history" /> : (
            <Button variant="secondary" onClick={loadMore}>Load older history</Button>
          )}
        </div>
      )}
      {status === 'error' && <ErrorState error={error} title="Couldn't load more" onRetry={loadMore} />}
      {!hasMore && items.length > 8 && <p className="py-4 text-center text-sm text-slate-500">You&apos;ve reached the beginning of this history.</p>}
    </div>
  )
}
