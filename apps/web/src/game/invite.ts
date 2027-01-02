import { buildInviteUrl } from './p2pRoom'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** A localhost link only opens on the host's own machine, so LAN play shares the LAN address. */
export function inviteOrigin(origin: string, lanOrigin: string | undefined): string {
  return lanOrigin && LOOPBACK.has(new URL(origin).hostname) ? lanOrigin : origin
}

/** Browsers hide navigator.clipboard on plain-http LAN addresses; the old command still works. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.style.position = 'fixed'
    box.style.opacity = '0'
    document.body.append(box)
    box.select()
    try {
      return document.execCommand('copy')
    } finally {
      box.remove()
    }
  }
}

/** False when the browser refused to copy. */
export function copyInvite(roomCode: string): Promise<boolean> {
  const { VITE_LAN_ORIGIN } = import.meta.env as { VITE_LAN_ORIGIN?: string }
  const { origin, pathname } = window.location
  return copyText(buildInviteUrl(inviteOrigin(origin, VITE_LAN_ORIGIN), pathname, roomCode))
}
