import { describe, expect, it } from 'vitest'
import { pickLanAddress } from '../lanAddress'

const v4 = (address: string, internal = false) => ({ address, family: 'IPv4', internal })

describe('pickLanAddress', () => {
  it('picks the real network card over VPN, container and emulator interfaces', () => {
    expect(
      pickLanAddress({
        lo: [v4('127.0.0.1', true)],
        docker0: [v4('172.17.0.1')],
        waydroid0: [v4('192.168.240.1')],
        tailscale0: [v4('100.108.21.11')],
        CloudflareWARP: [v4('172.16.0.2')],
        wlan0: [{ address: 'fe80::1', family: 'IPv6', internal: false }, v4('192.168.1.14')],
      }),
    ).toBe('192.168.1.14')
  })

  it('returns nothing when the machine is offline', () => {
    expect(pickLanAddress({ lo: [v4('127.0.0.1', true)] })).toBeUndefined()
  })
})
