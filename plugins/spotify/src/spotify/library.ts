// Liked Songs. Since February 2026 these are Spotify's generic library endpoints
// (PUT/DELETE /me/library, GET /me/library/contains, by URI); /me/tracks no longer saves.
import type { EngineInterface } from 'claude-code'

import { spotifyApi } from './api'

/** The heart is for tracks only: not local files, episodes or ads. */
export function isLikeable(uri: string): boolean {
  return /^spotify:track:[A-Za-z0-9]+$/.test(uri)
}

export async function isInLibrary(
  $: EngineInterface,
  uri: string,
): Promise<{ ok: true; isLiked: boolean } | { ok: false; problem: string }> {
  const res = await spotifyApi($, 'GET', '/me/library/contains', { uris: uri })
  if (!res.ok) return { ok: false, problem: res.problem }
  const answer = Array.isArray(res.body) ? res.body[0] : undefined
  if (typeof answer !== 'boolean') return { ok: false, problem: 'Spotify answered something unexpected' }

  return { ok: true, isLiked: answer }
}

export async function setInLibrary(
  $: EngineInterface,
  uri: string,
  isLiked: boolean,
): Promise<{ ok: true } | { ok: false; problem: string }> {
  const res = await spotifyApi($, isLiked ? 'PUT' : 'DELETE', '/me/library', { uris: uri })

  return res.ok ? { ok: true } : { ok: false, problem: res.problem }
}
