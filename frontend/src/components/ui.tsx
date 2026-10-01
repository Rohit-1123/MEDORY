import { Loader2 } from 'lucide-react'
import { forwardRef, useId } from 'react'
import type {
  ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes,
} from 'react'
import { cn } from '../utils/format'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900 disabled:bg-brand-700/50',
  secondary: 'bg-white text-brand-800 border border-slate-300 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-50',
  ghost: 'text-brand-700 hover:bg-brand-50 active:bg-brand-100 disabled:opacity-50',
  danger: 'bg-red-700 text-white hover:bg-red-800 active:bg-red-900 disabled:bg-red-700/50',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  loading?: boolean
  block?: boolean
}

export function Button({ variant = 'primary', loading, block, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold transition-colors',
        'disabled:cursor-not-allowed',
        VARIANTS[variant],
        block && 'w-full',
        className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

/** Shared look for Link-as-button. */
export const linkButtonClass = (variant: Variant = 'primary', block = false) =>
  cn(
    'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold transition-colors',
    VARIANTS[variant],
    block && 'w-full',
  )

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn('rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5', className)}>{children}</section>
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold text-slate-900">{children}</h2>
      {action}
    </div>
  )
}

export function Badge({ tone = 'slate', children }: { tone?: 'slate' | 'green' | 'amber' | 'red' | 'blue'; children: ReactNode }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    green: 'bg-green-50 text-green-800',
    amber: 'bg-amber-50 text-amber-900',
    red: 'bg-red-50 text-red-800',
    blue: 'bg-brand-50 text-brand-800',
  }
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-medium', tones[tone])}>{children}</span>
}

// ---- form fields -----------------------------------------------------------------------------

interface FieldShellProps {
  label: string
  error?: string
  hint?: string
  required?: boolean
  className?: string
}

const controlClass = (error?: string) =>
  cn(
    'w-full rounded-xl border bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400',
    'focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30',
    error ? 'border-red-600' : 'border-slate-300',
  )

function Shell({ label, error, hint, required, className, id, children }: FieldShellProps & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-800">
        {label}
        {required && <span className="text-red-700" aria-hidden> *</span>}
      </label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="mt-1 text-[13px] text-slate-600">{hint}</p>}
      {error && <p id={`${id}-err`} role="alert" className="mt-1 text-[13px] font-medium text-red-700">{error}</p>}
    </div>
  )
}

export const TextField = forwardRef<HTMLInputElement, FieldShellProps & InputHTMLAttributes<HTMLInputElement>>(
  function TextField({ label, error, hint, required, className, ...rest }, ref) {
    const id = useId()
    return (
      <Shell {...{ label, error, hint, required, className, id }}>
        <input
          ref={ref} id={id} required={required} aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          {...rest} className={cn(controlClass(error), 'min-h-12')}
        />
      </Shell>
    )
  },
)

export function TextArea({
  label, error, hint, required, className, ...rest
}: FieldShellProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  return (
    <Shell {...{ label, error, hint, required, className, id }}>
      <textarea
        id={id} rows={3} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
        {...rest} className={cn(controlClass(error), 'py-3')}
      />
    </Shell>
  )
}

export function SelectField({
  label, error, hint, required, className, children, ...rest
}: FieldShellProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId()
  return (
    <Shell {...{ label, error, hint, required, className, id }}>
      <select id={id} aria-invalid={!!error} {...rest} className={cn(controlClass(error), 'min-h-12')}>
        {children}
      </select>
    </Shell>
  )
}

export function Spinner({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600">
      <Loader2 className="size-5 animate-spin" aria-hidden />
      {label}
    </span>
  )
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
      {message}
    </div>
  )
}
