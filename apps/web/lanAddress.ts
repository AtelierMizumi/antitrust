interface Address {
  address: string
  family: string
  internal: boolean
}

/** Interfaces that other devices in the house cannot reach. */
const VIRTUAL = /^(lo|docker|br-|veth|virbr|vmnet|vbox|waydroid|tailscale|zt|tun|tap|wg|utun)|warp/i

/** IPv4 address of the real network card, for links meant to be opened on another device. */
export function pickLanAddress(
  interfaces: Record<string, readonly Address[] | undefined>,
): string | undefined {
  for (const [name, addresses] of Object.entries(interfaces)) {
    if (VIRTUAL.test(name)) continue
    const found = addresses?.find((a) => a.family === 'IPv4' && !a.internal)
    if (found) return found.address
  }
  return undefined
}
