import { Check } from 'lucide-react'
import { cn } from '../utils/format'
import { Button } from './ui'

export type SavePhase = 'idle' | 'saving' | 'uploading' | 'saved'

interface Props {
  phase: SavePhase
  label: string
  progress?: number
  disabled?: boolean
}

/** Idle -> "Saving..." -> "Saved ✓" (or the upload equivalents). */
export function SaveButton({ phase, label, progress = 0, disabled }: Props) {
  const text =
    phase === 'saving' ? 'Saving…'
    : phase === 'uploading' ? `Uploading… ${Math.round(progress * 100)}%`
    : phase === 'saved' ? 'Saved'
    : label
  return (
    <div>
      {phase === 'uploading' && (
        <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Upload progress">
          <div className="h-full bg-brand-600 transition-[width] duration-150" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
      <Button
        type="submit" block loading={phase === 'saving' || phase === 'uploading'} disabled={disabled || phase === 'saved'}
        className={cn(phase === 'saved' && 'bg-green-700 disabled:bg-green-700')}
      >
        {phase === 'saved' && <Check className="size-5" aria-hidden />}
        {text}
      </Button>
      <span className="sr-only" role="status">{phase === 'saved' ? 'Saved' : ''}</span>
    </div>
  )
}
