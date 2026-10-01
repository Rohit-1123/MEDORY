import { useEffect, useState } from 'react'

/** True unless the browser is offline or the last API call could not reach the server. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    const api = (e: Event) => setOnline((e as CustomEvent<boolean>).detail && navigator.onLine)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    window.addEventListener('medory:network', api)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
      window.removeEventListener('medory:network', api)
    }
  }, [])
  return online
}
