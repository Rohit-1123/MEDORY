import { CircleUser, ClipboardList, Home, LogOut, ShieldCheck, Users } from 'lucide-react'
import { Outlet, useNavigate } from 'react-router-dom'
import { CommandPaletteProvider, PaletteButton } from '../components/CommandPalette'
import { useAuth } from '../services/useAuth'
import { AppShell } from './AppShell'
import type { NavItem } from './AppShell'

export function StaffLayout() {
  const { can, me, signOut } = useAuth()
  const navigate = useNavigate()
  const items: NavItem[] = [
    { to: '/staff', label: 'Home', icon: Home, end: true },
    { to: '/staff/patients', label: 'Patients', icon: Users },
    ...(can('record:read') ? [{ to: '/staff/records', label: 'Records', icon: ClipboardList }] : []),
    ...(can('user:manage') ? [{ to: '/staff/admin', label: 'Admin', icon: ShieldCheck }] : []),
    { to: '/staff/profile', label: 'Profile', icon: CircleUser },
  ]
  return (
    <CommandPaletteProvider>
      <AppShell
        subtitle="Hospital Workspace" items={items}
        sidebarTop={<PaletteButton />}
        sidebarFooter={
          <div className="border-t border-slate-100 pt-3">
            <p className="truncate px-3 text-sm font-semibold text-slate-800">{me.user?.name}</p>
            <p className="px-3 pb-2 text-[13px] capitalize text-slate-500">{me.user?.role}</p>
            <button
              onClick={async () => { await signOut(); navigate('/staff/login', { replace: true }) }}
              className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100"
            ><LogOut className="size-4" aria-hidden />Sign out</button>
          </div>
        }
      >
        <Outlet />
      </AppShell>
    </CommandPaletteProvider>
  )
}
