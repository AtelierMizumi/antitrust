import { describe, expect, it } from 'vitest'
import { roomName } from './roomName'

describe('roomName', () => {
  it.each(['Bạn', ' bạn ', 'You', '', '   '])(
    'shows the role instead of %j, which others would read as themselves',
    (raw) => {
      expect(roomName(raw, 'Chủ bàn')).toBe('Chủ bàn')
    },
  )

  it('keeps a real name, trimmed', () => {
    expect(roomName(' Thuận ', 'Chủ bàn')).toBe('Thuận')
    expect(roomName('Bạn Thân', 'Khách')).toBe('Bạn Thân')
  })
})
