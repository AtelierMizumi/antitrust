import { useEffect, useState } from 'react'

/** Keeps a view mounted for `exitMs` after it is hidden so it can animate out. */
export function usePresence(
  visible: boolean,
  exitMs: number,
): { mounted: boolean; leaving: boolean } {
  const [mounted, setMounted] = useState(visible)
  useEffect(() => {
    if (visible) {
      setMounted(true)
      return
    }
    const id = window.setTimeout(() => setMounted(false), exitMs)
    return () => window.clearTimeout(id)
  }, [visible, exitMs])
  return { mounted: visible || mounted, leaving: !visible && mounted }
}
