import { describe, expect, it } from 'vitest'
import { FrameGovernor, isSoftwareRenderer, QUALITY_LEVELS } from './renderQuality'

function run(governor: FrameGovernor, frameMs: number, seconds: number): number {
  for (let t = 0; t < seconds * 1000; t += frameMs) governor.frame(frameMs)
  return governor.level
}

describe('isSoftwareRenderer', () => {
  it.each([
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    'llvmpipe (LLVM 19.1.0, 256 bits)',
    'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'Apple Software Renderer',
  ])('flags %s', (name) => expect(isSoftwareRenderer(name)).toBe(true))

  it.each([
    'ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL ES 3.2)',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'Apple GPU',
    'Mali-G57',
    '',
  ])('accepts %s', (name) => expect(isSoftwareRenderer(name)).toBe(false))
})

describe('FrameGovernor', () => {
  it('stays at full quality on a smooth display', () => {
    expect(run(new FrameGovernor(), 1000 / 60, 30)).toBe(0)
  })

  it('steps down one level at a time until frames are smooth', () => {
    const governor = new FrameGovernor()
    expect(run(governor, 40, 1.6)).toBe(1)
    expect(run(governor, 1000 / 60, 30)).toBe(1)
  })

  it('reaches the lowest level and only then reports that nothing more helps', () => {
    const governor = new FrameGovernor()
    expect(governor.exhausted).toBe(false)
    expect(run(governor, 60, 40)).toBe(QUALITY_LEVELS.length - 1)
    expect(governor.exhausted).toBe(true)
  })

  it('ignores single hitches and the gap left by a hidden tab', () => {
    const governor = new FrameGovernor()
    for (let i = 0; i < 600; i += 1) governor.frame(i % 20 === 0 ? 120 : 16)
    governor.frame(60_000)
    expect(governor.level).toBe(0)
  })

  it('gives up shadow updates before sharpness, and never blurs tile names away', () => {
    expect(QUALITY_LEVELS[0]).toEqual({ resolution: 1, shadowEvery: 1 })
    expect(QUALITY_LEVELS[1]?.resolution).toBe(1)
    expect(QUALITY_LEVELS[1]?.shadowEvery).toBeGreaterThan(1)
    for (let i = 2; i < QUALITY_LEVELS.length; i += 1)
      expect(QUALITY_LEVELS[i]?.resolution).toBeLessThan(QUALITY_LEVELS[i - 1]?.resolution ?? 0)
    expect(QUALITY_LEVELS.at(-1)?.resolution).toBeGreaterThanOrEqual(0.7)
  })
})
