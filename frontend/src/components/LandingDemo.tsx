import { ChevronDown, Droplet, Search, SearchX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DEMO_PATIENTS } from '../utils/demoData'
import type { DemoEvent, DemoPatient } from '../utils/demoData'
import { cn, longDate, monthLabel } from '../utils/format'
import { AnimatedNumber } from './AnimatedNumber'
import { RECORD_META } from './recordMeta'

const CHIPS: { key: string; label: string; types: DemoEvent['type'][] | null }[] = [
  { key: 'all', label: 'All', types: null },
  { key: 'visits', label: 'Visits', types: ['consultation'] },
  { key: 'rx', label: 'Prescriptions', types: ['prescription'] },
  { key: 'reports', label: 'Reports', types: ['lab_report'] },
  { key: 'adm', label: 'Admissions', types: ['admission'] },
  { key: 'docs', label: 'Documents', types: ['document'] },
]

function Highlight({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1
  if (i < 0) return <>{text}</>
  return <>{text.slice(0, i)}<mark className="rounded bg-mint-100 px-0.5 text-inherit">{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>
}

function DemoEventCard({ e }: { e: DemoEvent }) {
  const [open, setOpen] = useState(false)
  const meta = RECORD_META[e.type]
  const Icon = meta.icon
  return (
    <li className="animate-fade-up">
      <button
        type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-brand-200"
      >
        <span className="flex items-start gap-3">
          <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', meta.chip)} aria-hidden><Icon className="size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-semibold uppercase tracking-wide text-slate-500">{meta.label} · {longDate(e.date)}</span>
            <span className="block text-[16px] font-semibold text-slate-900">{e.title}</span>
            {e.who && <span className="block text-[13px] text-slate-600">{e.who}</span>}
          </span>
          <ChevronDown className={cn('mt-1 size-5 shrink-0 text-slate-400 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
        </span>
        <span className={cn('grid transition-[grid-template-rows] duration-200 ease-out', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
          <span className="overflow-hidden">
            <span className="mt-3 block space-y-1.5 border-t border-slate-100 pt-3">
              {e.details.map(([k, v]) => (
                <span key={k} className="flex gap-3 text-[14px]"><span className="w-24 shrink-0 text-slate-500">{k}</span><span className="font-medium text-slate-900">{v}</span></span>
              ))}
            </span>
          </span>
        </span>
      </button>
    </li>
  )
}

function DemoProfile({ p }: { p: DemoPatient }) {
  const [chip, setChip] = useState('all')
  const events = useMemo(() => {
    const types = CHIPS.find((c) => c.key === chip)?.types
    return p.events.filter((e) => !types || types.includes(e.type)).sort((a, b) => b.date.localeCompare(a.date))
  }, [p, chip])
  const count = (t: DemoEvent['type']) => p.events.filter((e) => e.type === t).length

  let lastMonth = ''
  return (
    <div className="animate-fade-in">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h3 className="text-xl font-bold text-slate-900">{p.name}</h3>
          <span className="font-mono text-[14px] font-semibold text-brand-700">{p.id}</span>
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-slate-700">
          <span>Age {p.age} · {p.gender}</span>
          <span className="inline-flex items-center gap-1"><Droplet className="size-4 text-red-700" aria-hidden />{p.blood}</span>
          <span>Allergies: <strong className={p.allergies !== 'None recorded' ? 'text-red-800' : 'font-medium'}>{p.allergies}</strong></span>
          <span>Conditions: <strong className="font-medium">{p.conditions}</strong></span>
        </p>
        <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
          {[['Visits', count('consultation')], ['Reports', count('lab_report')], ['Rx', count('prescription')], ['Admissions', count('admission')]].map(([l, v]) => (
            <div key={l as string} className="rounded-xl bg-canvas py-2"><dd className="text-xl font-bold tabular-nums text-brand-800"><AnimatedNumber key={p.id} value={v as number} /></dd><dt className="text-[12px] text-slate-600">{l}</dt></div>
          ))}
        </dl>
      </div>

      <div role="group" aria-label="Filter demo timeline" className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
        {CHIPS.map((c) => (
          <button key={c.key} type="button" aria-pressed={chip === c.key} onClick={() => setChip(c.key)}
            className={cn('min-h-10 shrink-0 rounded-full border px-4 text-[14px] font-semibold transition-colors', chip === c.key ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50')}>
            {c.label}
          </button>
        ))}
      </div>

      <ul className="mt-3 space-y-3" key={chip + p.id}>
        {events.length === 0 && <li className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-[15px] text-slate-600">Nothing of this kind on this record.</li>}
        {events.map((e) => {
          const m = monthLabel(e.date)
          const header = m !== lastMonth
          lastMonth = m
          return (
            <li key={e.id} className="list-none">
              {header && <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-slate-500">{m}</p>}
              <ul><DemoEventCard e={e} /></ul>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Self-contained, sample-data demo of the core loop: search, open, filter, expand. */
export function LandingDemo() {
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<string>(DEMO_PATIENTS[0].id)
  const touched = useRef(false)
  const box = useRef<HTMLDivElement>(null)

  // Type "roh" once when the demo scrolls into view, until the visitor takes over.
  useEffect(() => {
    const el = box.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer = 0
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      io.disconnect()
      const word = 'roh'
      let i = 0
      timer = window.setInterval(() => {
        if (touched.current || i >= word.length) return window.clearInterval(timer)
        i += 1
        setQ(word.slice(0, i))
      }, 380)
    }, { threshold: 0.1 })
    io.observe(el)
    return () => { io.disconnect(); window.clearInterval(timer) }
  }, [])

  const term = q.trim().toLowerCase()
  const matches = DEMO_PATIENTS.filter((p) => !term || p.name.toLowerCase().includes(term) || p.id.toLowerCase().includes(term) || p.phone.includes(term))
  const current = DEMO_PATIENTS.find((p) => p.id === selected) ?? DEMO_PATIENTS[0]

  return (
    <div ref={box} className="grid gap-5 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
      <div>
        <label htmlFor="demo-search" className="sr-only">Search sample patients</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-slate-500" aria-hidden />
          <input id="demo-search" value={q} autoComplete="off"
            onChange={(e) => { touched.current = true; setQ(e.target.value) }} onFocus={() => { touched.current = true }}
            placeholder="Try “roh”, “ananya” or a phone number"
            className="h-14 w-full rounded-2xl border-2 border-slate-300 bg-white pl-11 pr-3 text-base placeholder:text-slate-500 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-500/20" />
        </div>
        <ul className="mt-3 space-y-2" aria-live="polite">
          {matches.map((p) => (
            <li key={p.id} className="animate-fade-up">
              <button type="button" onClick={() => { touched.current = true; setSelected(p.id) }} aria-pressed={p.id === selected}
                className={cn('w-full rounded-2xl border p-3 text-left transition-colors', p.id === selected ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white hover:border-brand-200')}>
                <span className="block text-[16px] font-semibold text-slate-900"><Highlight text={p.name} q={term} /></span>
                <span className="block font-mono text-[13px] font-medium text-brand-700"><Highlight text={p.id} q={term} /></span>
                <span className="block text-[13px] text-slate-600">Age {p.age} · •••• {p.phone.slice(-4)}</span>
              </button>
            </li>
          ))}
          {matches.length === 0 && (
            <li className="rounded-2xl border border-slate-200 bg-white p-5 text-center">
              <SearchX className="mx-auto size-7 text-slate-500" aria-hidden />
              <p className="mt-1 font-semibold text-slate-900">Patient Not Found</p>
              <p className="text-[14px] text-slate-600">Try a Patient ID, full name or phone number.</p>
            </li>
          )}
        </ul>
      </div>
      <DemoProfile key={current.id} p={current} />
    </div>
  )
}
