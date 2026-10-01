import type { LucideIcon } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Logo } from '../components/Logo'
import { cn } from '../utils/format'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

interface Props {
  subtitle: string
  items: NavItem[]
  children: ReactNode
  sidebarFooter?: ReactNode
  sidebarTop?: ReactNode
}

/** Sidebar on desktop, bottom navigation on phones: same routes, one app. */
export function AppShell({ subtitle, items, children, sidebarFooter, sidebarTop }: Props) {
  return (
    <div className="min-h-dvh lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-slate-200 bg-white p-4 lg:flex">
        <div className="px-2 pb-6 pt-2">
          <Logo />
          <p className="mt-1 text-sm font-medium text-slate-600">{subtitle}</p>
        </div>
        {sidebarTop && <div className="mb-4">{sidebarTop}</div>}
        <nav aria-label="Main" className="flex flex-col gap-1">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to} to={to} end={end}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 items-center gap-3 rounded-xl px-3 text-[16px] font-semibold transition-colors',
                  isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-700 hover:bg-slate-100',
                )
              }
            >
              <Icon className="size-5" aria-hidden />{label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto">{sidebarFooter}</div>
      </aside>

      <main className="min-w-0 flex-1 pb-28 lg:pb-12">{children}</main>

      <nav
        aria-label="Main"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
          {items.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to} end={end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-16 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold',
                    isActive ? 'text-brand-800' : 'text-slate-600',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cn('flex h-7 w-14 items-center justify-center rounded-full transition-colors', isActive && 'bg-brand-100')}>
                      <Icon className="size-5" aria-hidden />
                    </span>
                    {label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mx-auto w-full max-w-6xl px-4 pb-6 pt-5 sm:px-6 lg:px-8 lg:pt-8', className)}>{children}</div>
}
