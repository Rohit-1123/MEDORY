import { ChevronRight, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { PatientSummary } from '../types'
import { cn, mediumDate } from '../utils/format'
import { shortcuts, useShortcuts } from '../utils/shortcuts'

export const maskPhone = (phone: string) => (phone.length > 4 ? `•••• ${phone.slice(-4)}` : phone)

interface Props {
  patient: Pick<PatientSummary, 'patient_id' | 'full_name'> & Partial<PatientSummary>
  to: string
  /** Show the star toggle (staff only). */
  favoritable?: boolean
  className?: string
  onNavigate?: () => void
}

/** Enough identifying detail to tell apart patients who share a name (PRD §15, §82). */
export function PatientCard({ patient, to, favoritable, className, onNavigate }: Props) {
  const { favorites } = useShortcuts()
  const isFav = favorites.some((f) => f.patient_id === patient.patient_id)
  const details = [
    patient.age !== undefined && `Age: ${patient.age}`,
    patient.gender,
    patient.phone && maskPhone(patient.phone),
  ].filter(Boolean)

  return (
    <div className={cn('relative flex items-stretch rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors hover:border-brand-200', className)}>
      <Link to={to} onClick={onNavigate} className="flex min-h-[72px] min-w-0 flex-1 items-center gap-3 rounded-2xl p-4">
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-lg font-semibold text-brand-700">
          {patient.full_name.trim().charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px] font-semibold text-slate-900">{patient.full_name}</span>
          <span className="block font-mono text-sm font-medium text-brand-700">{patient.patient_id}</span>
          {details.length > 0 && <span className="block text-[13px] text-slate-600">{details.join(' · ')}</span>}
          {patient.last_visit !== undefined && (
            <span className="block text-[13px] text-slate-600">
              Last Visit: {patient.last_visit ? mediumDate(patient.last_visit) : 'No visits yet'}
            </span>
          )}
        </span>
        {!favoritable && <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />}
      </Link>
      {favoritable && (
        <button
          type="button"
          aria-pressed={isFav}
          aria-label={isFav ? `Remove ${patient.full_name} from favorites` : `Add ${patient.full_name} to favorites`}
          onClick={() => shortcuts.toggleFavorite({ patient_id: patient.patient_id, full_name: patient.full_name })}
          className="flex w-14 shrink-0 items-center justify-center rounded-r-2xl text-slate-400 hover:bg-slate-50"
        >
          <Star className={cn('size-5', isFav && 'fill-amber-400 text-amber-500')} />
        </button>
      )}
    </div>
  )
}
