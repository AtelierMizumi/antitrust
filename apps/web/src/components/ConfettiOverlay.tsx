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

const COLORS = ['#F26D8F', '#F9B7C6', '#D7261E', '#FFC21A']

/**
 * Peach-blossom petals thrown from both sides of the screen, rendered during GameOverModal.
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
      const speed = 14 + Math.random() * 16
      return {
        x: fromLeft ? width * 0.12 : width * 0.88,
        y: height * 0.62,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 4,
        w: 7 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.22,
        color: COLORS[idx % COLORS.length] ?? '#D7261E',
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
        // Petals lose the throw to drag, then sway down at a steady speed.
        p.vy = p.vy * 0.965 + 0.1
        p.vx = p.vx * 0.965 + Math.sin(p.y * 0.018 + p.w) * 0.09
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
        ctx.scale(1, 0.45 + Math.abs(Math.sin(p.rot * 1.7)) * 0.55)
        ctx.beginPath()
        ctx.moveTo(0, -p.w)
        ctx.bezierCurveTo(p.w, -p.w * 0.4, p.w * 0.8, p.w * 0.8, p.w * 0.2, p.w)
        ctx.lineTo(0, p.w * 0.75)
        ctx.lineTo(-p.w * 0.2, p.w)
        ctx.bezierCurveTo(-p.w * 0.8, p.w * 0.8, -p.w, -p.w * 0.4, 0, -p.w)
        ctx.fill()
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
