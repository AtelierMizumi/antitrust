/** What the solo seat is called by default. Shown to someone else, it points at the wrong person. */
const PRONOUNS = new Set(['bạn', 'you'])

/** The name other players will see; `role` stands in when no real name was given. */
export function roomName(raw: string, role: string): string {
  const name = raw.normalize('NFC').trim()
  return name && !PRONOUNS.has(name.toLowerCase()) ? name : role
}
