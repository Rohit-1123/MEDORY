import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface Props {
  title: string
  subtitle?: ReactNode
  backTo?: string
  backLabel?: string
  actions?: ReactNode
}

export function PageHeader({ title, subtitle, backTo, backLabel = 'Back', actions }: Props) {
  return (
    <header className="mb-5">
      {backTo && (
        <Link to={backTo} className="-ml-2 mb-1 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[15px] font-semibold text-brand-700 hover:bg-brand-50">
          <ChevronLeft className="size-5" aria-hidden />{backLabel}
        </Link>
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold leading-tight text-slate-900 sm:text-[28px]">{title}</h1>
          {subtitle && <p className="mt-0.5 text-[15px] text-slate-600">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
      </div>
    </header>
  )
}
