import { describe, expect, it } from 'vitest'
import { inviteOrigin } from './invite'

const LAN = 'http://192.168.1.14:5173'

describe('inviteOrigin', () => {
  it.each(['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173'])(
    'swaps %s for the LAN address, since a link to it only opens on the host machine',
    (origin) => {
      expect(inviteOrigin(origin, LAN)).toBe(LAN)
    },
  )

  it('leaves real addresses alone', () => {
    expect(inviteOrigin('https://antitrust.minhthuan.dev', LAN)).toBe(
      'https://antitrust.minhthuan.dev',
    )
    expect(inviteOrigin('http://192.168.1.20:5173', LAN)).toBe('http://192.168.1.20:5173')
  })

  it('keeps localhost when no LAN address is known', () => {
    expect(inviteOrigin('http://localhost:5173', undefined)).toBe('http://localhost:5173')
  })
})
