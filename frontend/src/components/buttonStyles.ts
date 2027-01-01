import { cn } from '../utils/format'

export type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

export const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900 disabled:bg-brand-700/50',
  secondary: 'bg-white text-brand-800 border border-slate-300 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-50',
  ghost: 'text-brand-700 hover:bg-brand-50 active:bg-brand-100 disabled:opacity-50',
  danger: 'bg-red-700 text-white hover:bg-red-800 active:bg-red-900 disabled:bg-red-700/50',
}

/** Shared look for Link-as-button. */
export const linkButtonClass = (variant: Variant = 'primary', block = false) =>
  cn(
    'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold transition-colors',
    VARIANTS[variant],
    block && 'w-full',
  )
