import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** New page -> start at the top (query-string-only changes, like ?add=1, keep the scroll position). */
export function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}
