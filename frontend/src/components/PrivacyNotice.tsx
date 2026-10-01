import { Cookie, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

const KEY = 'medory.notice.v1'
const seen = () => {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

/** Informational only: MEDORY sets one essential cookie and no tracking, so there is no consent to collect. */
export function PrivacyNotice() {
  const [hidden, setHidden] = useState(seen)
  const { pathname } = useLocation()
  if (hidden || pathname === '/privacy' || pathname === '/terms') return null
  return (
    <div role="region" aria-label="Privacy notice" className="fixed inset-x-3 bottom-20 z-[60] mx-auto max-w-lg animate-pop rounded-2xl bg-slate-900 p-4 text-white shadow-xl lg:bottom-4 lg:left-auto lg:right-4 lg:mx-0">
      <div className="flex items-start gap-3">
        <Cookie className="mt-0.5 size-5 shrink-0 text-mint-100" aria-hidden />
        <p className="flex-1 text-[14px]">
          MEDORY uses one essential cookie to keep you signed in. No tracking, no ads.{' '}
          <Link to="/privacy" className="font-semibold underline">Read the privacy policy</Link>.
        </p>
        <button
          onClick={() => { try { localStorage.setItem(KEY, '1') } catch { /* private mode */ } setHidden(true) }}
          aria-label="Dismiss privacy notice" className="-m-2 flex size-11 items-center justify-center rounded-full hover:bg-white/10"
        ><X className="size-5" /></button>
      </div>
    </div>
  )
}
