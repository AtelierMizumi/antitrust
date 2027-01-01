import { describe, expect, it } from 'vitest'
import { mayPlay } from './audioBus'

describe('mayPlay', () => {
  it('follows the browser when it reports user activation', () => {
    expect(mayPlay({ hasBeenActive: false }, true)).toBe(false)
    expect(mayPlay({ hasBeenActive: true }, false)).toBe(true)
  })

  it('falls back to our own first-touch flag in browsers without the API', () => {
    expect(mayPlay(undefined, false)).toBe(false)
    expect(mayPlay(undefined, true)).toBe(true)
  })
})
