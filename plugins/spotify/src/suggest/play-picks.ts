// What the card's buttons do: find the picks on Spotify, then play, queue or save them.
// Progress and results go in one toast that each step replaces.
import type { EngineInterface } from 'claude-code'

import { poll } from '../player/controller'
import { playTracks, queueTracks } from '../spotify/playback'
import { savePlaylist } from '../spotify/playlists'
import { findTrack } from '../spotify/search'
import { getAccount, getFound, setFound } from '../state'
import type { Card, Pick } from './card'

const TOAST_KEY = 'spotify-picks'
const SETTLE_MS = 1500
const LOGGED_OUT = 'Log in with /spotify-login to play songs from here.'

type Resolved = { uris: string[]; missing: Pick[] } | { problem: string }

let isBusy = false

export function pickKey(pick: Pick): string {
  return `${pick.title} — ${pick.artist}`
}

/** One line by the prompt, which the next one replaces (shared with the playlists card). */
export function say($: EngineInterface, text: string): void {
  void $.ui.toast(text, { place: 'bar', key: TOAST_KEY, timeoutMs: 6000 })
}

function titles(picks: Pick[]): string {
  const names = picks.slice(0, 3).map(p => p.title)
  const more = picks.length - names.length

  return more > 0 ? `${names.join(', ')} and ${more} more` : names.join(', ')
}

type Lookup =
  | { pick: Pick; key: string; uri: string; isNew: boolean }
  | { pick: Pick; key: string; problem: string }

/** Looks each pick up once (the answer is kept for the card), in the card's order. */
async function resolve($: EngineInterface, picks: Pick[]): Promise<Resolved> {
  const known = await getFound($)
  const lookups = await Promise.all(
    picks.map(async (pick): Promise<Lookup> => {
      const key = pickKey(pick)
      const kept = known[key]
      if (kept !== undefined) return { pick, key, uri: kept, isNew: false }
      const found = await findTrack($, pick.title, pick.artist)
      if (!found.ok) return { pick, key, problem: found.problem }

      return { pick, key, uri: found.uri ?? '', isNew: true }
    }),
  )
  const fresh: Record<string, string> = {}
  const uris: string[] = []
  const missing: Pick[] = []
  let problem: string | null = null
  for (const l of lookups) {
    if ('problem' in l) {
      problem ??= l.problem
      continue
    }
    if (l.isNew) fresh[l.key] = l.uri
    if (l.uri === '') missing.push(l.pick)
    else uris.push(l.uri)
  }
  if (Object.keys(fresh).length > 0) await setFound($, f => ({ ...f, ...fresh }))

  return problem === null ? { uris, missing } : { problem }
}

/** Runs one button's work: logged in, one at a time, and the bar rechecked afterwards. */
export async function run($: EngineInterface, work: () => Promise<void>): Promise<void> {
  if ((await getAccount($)) !== 'in') return say($, LOGGED_OUT)
  if (isBusy) return say($, 'Still working on the last one…')
  isBusy = true
  try {
    await work()
  } finally {
    isBusy = false
  }
}

export function recheckSoon($: EngineInterface): void {
  $.clock.after(SETTLE_MS, () => {
    void poll($)
  })
}

export function playAll($: EngineInterface, card: Card): Promise<void> {
  return run($, async () => {
    say($, `Finding ${card.picks.length} songs on Spotify…`)
    const found = await resolve($, card.picks)
    if ('problem' in found) return say($, `Couldn't look the songs up: ${found.problem}.`)
    if (found.uris.length === 0) return say($, "Spotify had none of these songs. Try Reroll.")
    const played = await playTracks($, found.uris)
    if (!played.ok) return say($, `Couldn't play: ${played.problem}.`)
    recheckSoon($)
    say(
      $,
      found.missing.length === 0
        ? `Playing all ${found.uris.length}.`
        : `Playing ${found.uris.length} of ${card.picks.length}. Not on Spotify: ${titles(found.missing)}.`,
    )
  })
}

export function playOne($: EngineInterface, pick: Pick): Promise<void> {
  return run($, async () => {
    say($, `Finding ${pick.title} on Spotify…`)
    const found = await resolve($, [pick])
    if ('problem' in found) return say($, `Couldn't look it up: ${found.problem}.`)
    const uri = found.uris[0]
    if (uri === undefined) return say($, `${pickKey(pick)} isn't on Spotify (no exact match).`)
    const played = await playTracks($, [uri])
    if (!played.ok) return say($, `Couldn't play: ${played.problem}.`)
    recheckSoon($)
    say($, `Playing ${pickKey(pick)}.`)
  })
}

export function queueAll($: EngineInterface, card: Card): Promise<void> {
  return run($, async () => {
    say($, `Finding ${card.picks.length} songs on Spotify…`)
    const found = await resolve($, card.picks)
    if ('problem' in found) return say($, `Couldn't look the songs up: ${found.problem}.`)
    if (found.uris.length === 0) return say($, "Spotify had none of these songs. Try Reroll.")
    const queued = await queueTracks($, found.uris)
    if (!queued.ok) {
      return say($, `Queued ${queued.added} of ${found.uris.length}, then: ${queued.problem}.`)
    }
    recheckSoon($)
    say(
      $,
      found.missing.length === 0
        ? `Queued ${queued.added} songs after this one.`
        : `Queued ${queued.added} songs after this one. Not on Spotify: ${titles(found.missing)}.`,
    )
  })
}

/** "sad, slow, reflective focus" → "Sad, slow, reflective focus". */
export function playlistName(mood: string): string {
  const name = mood.trim().slice(0, 100)

  return name === '' ? 'Picked by Claude Code' : name.charAt(0).toUpperCase() + name.slice(1)
}

export function saveAll($: EngineInterface, card: Card): Promise<void> {
  return run($, async () => {
    say($, `Finding ${card.picks.length} songs on Spotify…`)
    const found = await resolve($, card.picks)
    if ('problem' in found) return say($, `Couldn't look the songs up: ${found.problem}.`)
    if (found.uris.length === 0) return say($, "Spotify had none of these songs, so there's nothing to save.")
    const name = playlistName(card.mood)
    const saved = await savePlaylist($, name, 'Picked by /suggest-songs in Claude Code.', found.uris)
    if (!saved.ok) return say($, `Couldn't save the playlist: ${saved.problem}.`)
    say($, `Saved “${name}” to your Spotify playlists (${found.uris.length} songs).`)
  })
}
