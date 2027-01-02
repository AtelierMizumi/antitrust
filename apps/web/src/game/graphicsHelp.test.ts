import { describe, expect, it } from 'vitest'
import { accelerationSettings } from './graphicsHelp'

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'

describe('accelerationSettings', () => {
  it('points Chrome, Cốc Cốc and Edge at the system page they share', () => {
    for (const ua of [
      CHROME,
      `${CHROME} Edg/159.0.0.0`,
      CHROME.replace('Chrome', 'coc_coc_browser/150 Chrome'),
    ])
      expect(accelerationSettings(ua)).toEqual({
        browser: 'chromium',
        address: 'chrome://settings/system',
      })
  })

  it('points Firefox at its own preferences', () => {
    expect(
      accelerationSettings(
        'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0',
      ),
    ).toEqual({ browser: 'firefox', address: 'about:preferences' })
  })

  it('gives no address where the setting does not exist', () => {
    const android = CHROME.replace('Windows NT 10.0; Win64; x64', 'Linux; Android 15; K')
    expect(accelerationSettings(android).address).toBeNull()
    expect(
      accelerationSettings('Mozilla/5.0 (iPhone) Version/19.0 Safari/604.1').address,
    ).toBeNull()
  })
})
