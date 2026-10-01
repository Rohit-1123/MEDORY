import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { cn } from '../utils/format'

/** Fades content in the first time it scrolls into view. */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold: 0.15 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div ref={ref} className={cn(!seen && 'opacity-0', seen && 'animate-fade-up', className)} style={seen ? { animationDelay: `${delay}ms` } : undefined}>
      {children}
    </div>
  )
}
