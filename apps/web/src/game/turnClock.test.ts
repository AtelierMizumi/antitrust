import { describe, expect, it } from 'vitest'
import { armTurnClock, tickTurnClock } from './turnClock'

describe('turn clock', () => {
  it('counts down to zero and stays there', () => {
    let c = armTurnClock(null, '0:4', 2)
    c = tickTurnClock(c, false)
    expect(c.left).toBe(1)
    c = tickTurnClock(tickTurnClock(c, false), false)
    expect(c.left).toBe(0)
  })

  it('keeps the time already used when the same decision is armed again', () => {
    const used = tickTurnClock(armTurnClock(null, '0:4', 30), false)
    expect(armTurnClock(used, '0:4', 30).left).toBe(29)
  })

  it('starts afresh for the next decision or a changed limit', () => {
    const used = tickTurnClock(armTurnClock(null, '0:4', 30), false)
    expect(armTurnClock(used, '0:5', 30).left).toBe(30)
    expect(armTurnClock(used, '0:4', 60).left).toBe(60)
  })

  it('holds while the table is busy', () => {
    const c = armTurnClock(null, '0:4', 30)
    expect(tickTurnClock(c, true).left).toBe(30)
  })
})
