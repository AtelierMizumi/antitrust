import { useEffect, useRef } from 'react'

interface Piece {
  x: number
  y: number
  vx: number
  vy: number
  w: number
  h: number
  rot: number
  vRot: number
  color: string
  life: number
}

const COLORS = ['#FF7A3D', '#F4C05A', '#2B4A3E', '#7CE8AC', '#C22F2F', '#F6EFE2']

/**
 * Lightweight canvas confetti celebration overlay rendered during GameOverModal.
 * Respects `prefers-reduced-motion`.
 */
export function ConfettiOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = window.innerWidth
    let height = window.innerHeight
    canvas.width = width
    canvas.height = height

    const pieces: Piece[] = Array.from({ length: 90 }, (_, idx) => {
      const fromLeft = idx % 2 === 0
      const angle = fromLeft
        ? -Math.PI * (0.2 + Math.random() * 0.25)
        : -Math.PI * (0.55 + Math.random() * 0.25)
      const speed = 7 + Math.random() * 10
      return {
        x: fromLeft ? width * 0.12 : width * 0.88,
        y: height * 0.62,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 4,
        w: 7 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.22,
        color: COLORS[idx % COLORS.length] ?? '#FF7A3D',
        life: 1,
      }
    })

    let rafId = 0
    const onResize = () => {
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = width
      canvas.height = height
    }
    window.addEventListener('resize', onResize)

    const tick = () => {
      ctx.clearRect(0, 0, width, height)
      let alive = 0
      for (const p of pieces) {
        if (p.life <= 0) continue
        p.vy += 0.22
        p.vx *= 0.992
        p.x += p.vx
        p.y += p.vy
        p.rot += p.vRot
        if (p.y > height + 30) {
          p.life = 0
          continue
        }
        alive += 1
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        ctx.restore()
      }
      if (alive > 0) rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-50" />
}
