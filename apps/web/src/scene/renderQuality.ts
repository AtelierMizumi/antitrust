/** Names reported when the browser draws WebGL on the CPU, where the 3D table runs at about 1 fps. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i

export function isSoftwareRenderer(name: string): boolean {
  return SOFTWARE.test(name)
}

export function rendererName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '')
}

export interface QualityLevel {
  /** Multiplies the pixel ratio: fill rate is what integrated GPUs run out of first. */
  resolution: number
  /** Redraw the shadow map every n-th frame. */
  shadowEvery: number
}

export const QUALITY_LEVELS: readonly QualityLevel[] = [
  { resolution: 1, shadowEvery: 1 },
  { resolution: 1, shadowEvery: 3 },
  { resolution: 0.85, shadowEvery: 3 },
  { resolution: 0.7, shadowEvery: 4 },
]

/** Slower than about 45 fps counts as struggling. */
const SLOW_FRAME_MS = 22
/** With the picture already at its plainest, slower than 25 fps is worth telling the player. */
const HOPELESS_FRAME_MS = 40
const WINDOW_MS = 1500
/** Longer gaps are a hidden tab or a suspended laptop, not a slow frame. */
const GAP_MS = 1000

/** Lowers quality while the median frame is slow. Never raises it again, so it cannot flicker. */
export class FrameGovernor {
  level = 0
  exhausted = false
  private samples: number[] = []
  private elapsed = 0

  /** Returns true when the level changed. */
  frame(ms: number): boolean {
    if (ms <= 0) return false
    if (ms > GAP_MS) {
      this.samples = []
      this.elapsed = 0
      return false
    }
    this.samples.push(ms)
    this.elapsed += ms
    if (this.elapsed < WINDOW_MS) return false
    const sorted = this.samples.sort((a, b) => a - b)
    const median = sorted[sorted.length >> 1] ?? 0
    this.samples = []
    this.elapsed = 0
    if (median <= SLOW_FRAME_MS) return false
    if (this.level < QUALITY_LEVELS.length - 1) {
      this.level += 1
      return true
    }
    if (median > HOPELESS_FRAME_MS) this.exhausted = true
    return false
  }
}
