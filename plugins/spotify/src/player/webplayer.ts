// The bar where nothing on this computer can talk to the Spotify app (Windows, WSL, Linux
// without playerctl): what's playing and the controls, through the Web API. It needs the
// login, and the controls need Premium, as all playback control through the Web API does.
import type { EngineInterface } from 'claude-code'

import type { Player } from '../../types'
import { spotifyApi } from '../spotify/api'
import { playProblem, resumePlayback } from '../spotify/playback'
import { getAccount, getPlayer, IDLE } from '../state'
import type { Verb } from './applescript'

// After a 429, the bar asks again only after this; search and the rest share the limit.
const REST_MS = 30_000

let restUntil = 0

type Named = { name?: unknown } | null
type PlayerBody = {
  is_playing?: unknown
  progress_ms?: unknown
  item?: {
    name?: unknown
    uri?: unknown
    duration_ms?: unknown
    artists?: Named[]
    album?: Named
    show?: Named
  } | null
} | null

const seconds = (ms: unknown) => (typeof ms === 'number' && ms > 0 ? ms / 1000 : 0)
const text = (value: unknown) => (typeof value === 'string' ? value : '')

/** GET /me/player's answer as a Player; no answer (204) or no item means nothing playing. */
export function playerFromApi(body: unknown): Player {
  const b = body as PlayerBody
  const item = b?.item
  if (b === null || typeof item !== 'object' || item === null || typeof item.name !== 'string') {
    return { ...IDLE, status: 'stopped' }
  }
  const artists = Array.isArray(item.artists) ? item.artists.map(a => text(a?.name)).filter(n => n !== '') : []

  return {
    status: b.is_playing === true ? 'playing' : 'paused',
    title: item.name,
    // A podcast episode has its show where a song has artists.
    artist: artists.length > 0 ? artists.join(', ') : text(item.show?.name),
    album: text(item.album?.name),
    uri: text(item.uri),
    position: seconds(b.progress_ms),
    duration: seconds(item.duration_ms),
    error: '',
  }
}

export async function readWebPlayer($: EngineInterface): Promise<Player> {
  if ((await getAccount($)) !== 'in') return { ...IDLE, status: 'login' }
  if (Date.now() < restUntil) return getPlayer($)
  const res = await spotifyApi($, 'GET', '/me/player', { additional_types: 'episode' })
  if (res.ok) return playerFromApi(res.body)
  if (res.status === 429) {
    restUntil = Date.now() + REST_MS
    return getPlayer($)
  }
  if (res.status === 0 || res.status === 401) return { ...IDLE, status: 'login' }

  return { ...IDLE, status: 'error', error: res.problem }
}

/** Sends a control; says what went wrong, or null. */
export async function sendWebControl($: EngineInterface, verb: Verb, isPlaying: boolean): Promise<string | null> {
  if ((await getAccount($)) !== 'in') return 'Log in with /spotify-login to control Spotify from here.'
  if (verb === 'playpause' && !isPlaying) {
    const done = await resumePlayback($)
    return done.ok ? null : `${done.problem}.`
  }
  const res =
    verb === 'next track'
      ? await spotifyApi($, 'POST', '/me/player/next')
      : verb === 'previous track'
        ? await spotifyApi($, 'POST', '/me/player/previous')
        : await spotifyApi($, 'PUT', '/me/player/pause')

  return res.ok ? null : `${playProblem(res.status, res.problem)}.`
}

/** Forgets a rate-limit pause (tests). */
export function forgetRest(): void {
  restUntil = 0
}
