// Suggestions under the prompt while /spotify-search or /spotify-artist is typed: the songs
// (or artists) Spotify finds for the words so far. Taking a row writes over the word at the
// cursor only, so when the earlier words differ (a typo), the line is then rewritten whole.
import type { EngineInterface, On, PromptAutocompleteInput, PromptAutocompleteSuggestion } from 'claude-code'

import { searchArtists, searchTracks } from '../spotify/search'
import type { Track } from '../spotify/search'
import { getAccount } from '../state'
import { clean } from '../suggest/card'

type Kind = 'song' | 'artist'

const COMMANDS: ReadonlyArray<{ command: string; kind: Kind }> = [
  { command: '/spotify-search', kind: 'song' },
  { command: '/spotify-artist', kind: 'artist' },
]
/** Spotify is asked once typing pauses this long. */
export const PAUSE_MS = 350
const MIN_CHARS = 2
const ROWS = 5
/** Answers kept for the session, so going back over a word asks Spotify nothing. */
const KEEP = 100
/** After Spotify says too many requests (429), no suggestions for a minute. */
const QUIET_MS = 60_000
const RATE_LIMITED = 429

type Box = Pick<PromptAutocompleteInput, 'text' | 'cursor' | 'start'>
export type Typed = { command: string; kind: Kind; words: string; before: string }
/** A row as found: what it shows, and what the command's words read once it is taken. */
export type Choice = { label: string; description: string; line: string }
/** Spotify's answer: the rows, or a failure (a search cut short by the next key is one too). */
export type Looked = { choices: Choice[] } | { isRateLimited: boolean }
/** A row as offered: the box it leaves, and the whole line that should stand. */
export type Offer = { suggestion: PromptAutocompleteSuggestion; after: string; line: string }

/** The words typed after /spotify-search or /spotify-artist, up to the cursor; null elsewhere. */
export function typedQuery(box: Box): Typed | null {
  for (const { command, kind } of COMMANDS) {
    const head = `${command} `
    if (!box.text.startsWith(head) || box.start < head.length) continue
    const words = box.text.slice(head.length, box.cursor).trim()
    if (words.length < MIN_CHARS) return null

    return { command, kind, words, before: box.text.slice(head.length, box.start) }
  }

  return null
}

/**
 * The row for one choice. When the words typed before the cursor's word start the choice,
 * the row writes the rest of it; otherwise it writes the whole choice, and the box is set
 * right once the row is taken (lineAfterTaking).
 */
export function offerFor(box: Box, typed: Typed, choice: Choice): Offer {
  const isStart = choice.line.toLowerCase().startsWith(typed.before.toLowerCase())
  const text = isStart ? choice.line.slice(typed.before.length) : choice.line

  return {
    suggestion: { text, label: choice.label, description: choice.description },
    after: box.text.slice(0, box.start) + text + box.text.slice(box.cursor),
    line: `${typed.command} ${choice.line}`,
  }
}

/** Song rows: title, with its artists beside; a song Spotify lists twice shows once. */
export function songChoices(tracks: Track[]): Choice[] {
  const choices: Choice[] = []
  for (const t of tracks) {
    const title = clean(t.name)
    const artists = t.artists.map(clean).join(', ')
    if (title === '' || choices.some(c => c.label === title && c.description === artists)) continue
    choices.push({ label: title, description: artists, line: `${title} ${clean(t.artists[0] ?? '')}`.trim() })
  }

  return choices
}

async function lookUp($: EngineInterface, typed: Typed): Promise<Looked> {
  if (typed.kind === 'artist') {
    const found = await searchArtists($, typed.words, ROWS)

    return found.ok
      ? { choices: found.artists.map(a => ({ label: clean(a.name), description: 'artist', line: clean(a.name) })) }
      : { isRateLimited: found.status === RATE_LIMITED }
  }
  const found = await searchTracks($, typed.words, 0, ROWS)

  return found.ok ? { choices: songChoices(found.tracks) } : { isRateLimited: found.status === RATE_LIMITED }
}

/** What the rows need from outside: the login, a pause, and Spotify. Tests pass their own. */
export type Needs = {
  isLoggedIn: () => Promise<boolean>
  pause: (ms: number) => Promise<void>
  lookUp: (typed: Typed) => Promise<Looked>
}

function needsOf($: EngineInterface): Needs {
  return {
    isLoggedIn: async () => (await getAccount($)) === 'in',
    pause: ms =>
      new Promise(resolve => {
        $.clock.after(ms, resolve)
      }),
    lookUp: typed => lookUp($, typed),
  }
}

let typing = 0
let quietUntil = 0
const answers = new Map<string, Choice[]>()
let offered: Offer[] = []

/** The rows for what is typed; none outside the two commands, logged out, or mid-typing. */
export async function suggestionsFor(needs: Needs, box: Box): Promise<PromptAutocompleteSuggestion[]> {
  const typed = typedQuery(box)
  if (typed === null || !(await needs.isLoggedIn())) return []
  const key = `${typed.kind}:${typed.words.toLowerCase()}`
  let choices = answers.get(key)
  if (choices === undefined) {
    // Each key typed asks again; only the last one, once typing pauses, goes to Spotify.
    const mine = ++typing
    await needs.pause(PAUSE_MS)
    if (mine !== typing || Date.now() < quietUntil) return []
    const found = await needs.lookUp(typed)
    // A failure leaves the next key free to ask again; only a rate limit rests them all.
    if (!('choices' in found)) {
      if (found.isRateLimited) quietUntil = Date.now() + QUIET_MS
      return []
    }
    if (answers.size >= KEEP) answers.delete(answers.keys().next().value ?? '')
    answers.set(key, found.choices)
    if (mine !== typing) return []
    choices = found.choices
  }
  offered = choices.map(choice => offerFor(box, typed, choice))

  return offered.map(o => o.suggestion)
}

/** Once a row is taken: the whole line it stands for, when the box doesn't read so yet. */
export function lineAfterTaking(text: string): string | null {
  const box = text.trimEnd().toLowerCase()
  const offer = offered.find(o => o.after.trimEnd().toLowerCase() === box)
  if (offer === undefined) return null
  offered = []

  return offer.line.toLowerCase() === box ? null : offer.line
}

/** Forgets the rows offered and the answers kept (for tests). */
export function forgetTypeahead(): void {
  typing = 0
  quietUntil = 0
  answers.clear()
  offered = []
}

export function registerTypeahead(on: On): void {
  on('prompt.autocomplete', async ($, e, next) => {
    const theirs = await next(e)
    const mine = await suggestionsFor(needsOf($), e)

    return mine.length === 0 ? theirs : { suggestions: [...theirs.suggestions, ...mine] }
  }).catch(($, e, next) => next(e))

  // A taken row is an engine change of the box; a fill of the plugin's own is not.
  on('prompt.change', { origin: { kind: 'engine' } }, async ($, e, next) => {
    const changed = await next(e)
    const line = lineAfterTaking(e.text)
    if (line !== null) await $.prompt.fill({ text: line })

    return changed
  }).catch(($, e, next) => next(e))
}
