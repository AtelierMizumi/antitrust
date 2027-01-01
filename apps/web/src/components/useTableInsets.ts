import { useEffect, useMemo, useState } from 'react'
import type { ViewInsets } from '../scene/cameraRig'

/** Screen edges covered by panels, so the camera frames the board in what is left. */
export function useTableInsets(inMatch: boolean): ViewInsets {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return useMemo(() => {
    const wide = size.w >= 1024
    if (!inMatch) {
      return wide
        ? { top: 64, right: 12, bottom: 12, left: 484 }
        : { top: 60, right: 4, bottom: Math.round(size.h * 0.58), left: 4 }
    }
    return wide
      ? { top: 66, right: 130, bottom: 104, left: 130 }
      : { top: 138, right: 4, bottom: 150, left: 4 }
  }, [inMatch, size])
}
