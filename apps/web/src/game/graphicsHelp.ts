export interface AccelerationSettings {
  browser: 'chromium' | 'firefox' | 'other'
  /** Page to paste into the address bar, or null where the browser has no such setting. */
  address: string | null
}

export function accelerationSettings(userAgent: string): AccelerationSettings {
  if (/Android|iPhone|iPad/.test(userAgent)) return { browser: 'other', address: null }
  if (/Firefox\//.test(userAgent)) return { browser: 'firefox', address: 'about:preferences' }
  // Chromium browsers redirect chrome:// to their own scheme.
  if (/Chrome\//.test(userAgent))
    return { browser: 'chromium', address: 'chrome://settings/system' }
  return { browser: 'other', address: null }
}
