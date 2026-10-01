import { WifiOff } from 'lucide-react'
import { useOnline } from '../hooks/useOnline'

/** Only shown when there's a problem; the healthy "Online" state lives on the Profile screen. */
export function NetworkStatus() {
  const online = useOnline()
  if (online) return null
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[80] flex items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-950"
    >
      <WifiOff className="size-4" aria-hidden />
      Connection unavailable — reconnecting
    </div>
  )
}

export function OnlineBadge() {
  const online = useOnline()
  return (
    <span className="inline-flex items-center gap-2 text-[15px] font-medium text-slate-800">
      <span className={`size-2.5 rounded-full ${online ? 'bg-green-600' : 'bg-amber-500'}`} aria-hidden />
      {online ? 'Online' : 'Connection unavailable — reconnecting'}
    </span>
  )
}
