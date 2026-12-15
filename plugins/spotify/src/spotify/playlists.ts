// Saving picks as a private playlist: create it, then add the tracks (up to 100 at once).
import type { EngineInterface } from 'claude-code'

import { spotifyApi } from './api'

export type Saved = { ok: true; uri: string } | { ok: false; problem: string }

export async function savePlaylist(
  $: EngineInterface,
  name: string,
  description: string,
  uris: string[],
): Promise<Saved> {
  const made = await spotifyApi($, 'POST', '/me/playlists', {}, { name, description, public: false })
  if (!made.ok) return { ok: false, problem: made.problem }
  const playlist = made.body as { id?: unknown; uri?: unknown } | null
  if (typeof playlist?.id !== 'string') return { ok: false, problem: "Spotify didn't say which playlist it made" }
  const added = await spotifyApi($, 'POST', `/playlists/${encodeURIComponent(playlist.id)}/items`, {}, {
    uris: uris.slice(0, 100),
  })
  if (!added.ok) return { ok: false, problem: `the playlist was made, but adding songs failed: ${added.problem}` }

  return { ok: true, uri: typeof playlist.uri === 'string' ? playlist.uri : `spotify:playlist:${playlist.id}` }
}

// Listing the person's playlists (GET /me/playlists, scope playlist-read-private): the ones
// they own or follow, 50 a page.

export type Playlist = { uri: string; name: string; count: number | null }
export type Listed = { ok: true; playlists: Playlist[]; total: number } | { ok: false; problem: string }

const PAGE = 50
/** Four pages at most; the command filters by name for longer libraries. */
export const MAX_LISTED = 200

function totalOf(value: unknown): number | null {
  const total = (value as { total?: unknown } | null)?.total

  return typeof total === 'number' && Number.isFinite(total) && total >= 0 ? total : null
}

/** One page: playlists in order, skipping malformed or null entries. */
export function playlistsIn(body: unknown): { playlists: Playlist[]; total: number | null; hasMore: boolean } {
  const page = body as { items?: unknown; total?: unknown; next?: unknown } | null
  const playlists: Playlist[] = []
  for (const item of Array.isArray(page?.items) ? page.items : []) {
    const p = item as { uri?: unknown; name?: unknown; items?: unknown; tracks?: unknown } | null
    if (typeof p?.uri !== 'string' || !p.uri.startsWith('spotify:playlist:')) continue
    // `items.total` since February 2026; `tracks.total` is the older, deprecated name.
    playlists.push({
      uri: p.uri,
      name: typeof p.name === 'string' && p.name.trim() !== '' ? p.name : 'Untitled playlist',
      count: totalOf(p.items) ?? totalOf(p.tracks),
    })
  }

  return { playlists, total: totalOf(page), hasMore: typeof page?.next === 'string' && page.next !== '' }
}

export async function fetchPlaylists($: EngineInterface): Promise<Listed> {
  const playlists: Playlist[] = []
  let total: number | null = null
  for (let offset = 0; offset < MAX_LISTED; offset += PAGE) {
    const res = await spotifyApi($, 'GET', '/me/playlists', { limit: String(PAGE), offset: String(offset) })
    if (!res.ok) return { ok: false, problem: res.problem }
    const page = playlistsIn(res.body)
    total ??= page.total
    playlists.push(...page.playlists)
    if (!page.hasMore) break
  }

  return { ok: true, playlists, total: Math.max(total ?? 0, playlists.length) }
}
