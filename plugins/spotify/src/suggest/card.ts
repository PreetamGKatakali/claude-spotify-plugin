// The song list: parsed from the model's JSON, written as the command's text (which the
// model reads too), and read back from that text to draw the card.

export type Pick = { title: string; artist: string; why: string }
export type Card = { mood: string; reason: string; picks: Pick[] }

export const REASON_LABEL = 'Read from this session: '
const MAX_PICKS = 10

/** One line of plain text, without the separators cardText writes between fields. */
export function clean(value: unknown): string {
  return typeof value === 'string'
    ? value
        .replace(/[\t\r\n]+/g, ' ')
        .replace(/ — | · /g, ' - ')
        .trim()
        .slice(0, 80)
    : ''
}

/** The model's reply to a Card, or null. Tolerates prose or a code fence around the JSON. */
export function parseReply(raw: string): Card | null {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let data: unknown
  try {
    data = JSON.parse(raw.slice(start, end + 1))
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null) return null
  const reply = data as { mood?: unknown; reason?: unknown; picks?: unknown }
  if (!Array.isArray(reply.picks)) return null
  const picks: Pick[] = []
  for (const item of reply.picks.slice(0, MAX_PICKS)) {
    if (typeof item !== 'object' || item === null) continue
    const one = item as { title?: unknown; artist?: unknown; why?: unknown }
    const title = clean(one.title)
    const artist = clean(one.artist)
    if (title !== '' && artist !== '') picks.push({ title, artist, why: clean(one.why) })
  }
  if (picks.length === 0) return null

  return {
    mood: clean(reply.mood) || 'picked for this session',
    reason: clean(reply.reason),
    picks,
  }
}

export function cardText(card: Card): string {
  const lines = card.picks.map(
    (p, i) => `${i + 1}. ${p.title} — ${p.artist}${p.why ? ` · ${p.why}` : ''}`,
  )

  return [`♫ ${card.mood}`, `${REASON_LABEL}${card.reason}`, '', ...lines].join('\n')
}

// The row's text can arrive with the plugin's name in front ("spotify: ♫ ..."), indented,
// or with escaped list numbers, so each part is found anywhere in its line.
export function readCard(text: string): Card | null {
  const lines = text.split('\n')
  const moodLine = lines.find(line => line.includes('♫ '))
  if (moodLine === undefined) return null
  const reasonLine = lines.find(line => line.includes(REASON_LABEL))
  const picks: Pick[] = []
  for (const line of lines) {
    const found = /^\s*\d+\\?\.\s+(.+?) — (.+?)(?: · (.+?))?\s*$/.exec(line)
    if (found) picks.push({ title: found[1] ?? '', artist: found[2] ?? '', why: found[3] ?? '' })
  }
  if (picks.length === 0) return null

  return {
    mood: moodLine.slice(moodLine.indexOf('♫ ') + 2).trim(),
    reason:
      reasonLine === undefined
        ? ''
        : reasonLine.slice(reasonLine.indexOf(REASON_LABEL) + REASON_LABEL.length).trim(),
    picks,
  }
}
