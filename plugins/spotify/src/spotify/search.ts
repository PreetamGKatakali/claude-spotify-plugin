// Spotify's search. For a pick: one search, then a strict match on title and artist, so a
// song Claude half-remembered is reported missing rather than swapped for another. For
// /spotify-search and /spotify-artist: songs, and an artist by name.
import type { EngineInterface } from 'claude-code'

import { osOf } from '../platform/os'
import { powershell } from '../platform/powershell'
import { spotifyApi } from './api'

export type Track = { uri: string; name: string; artists: string[] }
export type Lookup = { ok: true; uri: string | null } | { ok: false; problem: string }
export type Artist = { uri: string; name: string }
export type Failed = { ok: false; status: number; problem: string }
export type Songs = { ok: true; tracks: Track[]; hasMore: boolean } | Failed

/** Results per search call: Spotify lowered the maximum from 50 to 10 in February 2026. */
export const SEARCH_LIMIT = 10

/** Lower case, no accents, no "(feat. …)" or " - Remastered" tail, letters and digits only. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s[-–—]\s.*$/, '')
    .replace(/[([].*?[)\]]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function isSameTitle(found: string, wanted: string): boolean {
  const a = normalize(found)
  const b = normalize(wanted)

  return a !== '' && b !== '' && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `))
}

/** The pick's artist can name several ("A & B", "A feat. B"): any one of them on the track counts. */
function isSameArtist(found: string[], wanted: string): boolean {
  const names = found.map(normalize).filter(n => n !== '')
  const parts = wanted
    .split(/,|&|\band\b|\bfeat\.?|\bft\.?|\bx\b|\bwith\b/i)
    .map(normalize)
    .filter(n => n !== '')

  return parts.some(part => names.some(name => name === part || name.includes(part) || part.includes(name)))
}

/** The tracks in a search reply, skipping anything not shaped like one. */
export function tracksIn(body: unknown): Track[] {
  const items = (body as { tracks?: { items?: unknown } } | null)?.tracks?.items
  if (!Array.isArray(items)) return []
  const tracks: Track[] = []
  for (const item of items) {
    const t = item as { uri?: unknown; name?: unknown; artists?: unknown } | null
    if (typeof t?.uri !== 'string' || !t.uri.startsWith('spotify:track:')) continue
    if (typeof t.name !== 'string' || !Array.isArray(t.artists)) continue
    const artists = t.artists
      .map(a => (a as { name?: unknown } | null)?.name)
      .filter((n): n is string => typeof n === 'string')
    tracks.push({ uri: t.uri, name: t.name, artists })
  }

  return tracks
}

/** The artists in a search reply, skipping anything not shaped like one. */
export function artistsIn(body: unknown): Artist[] {
  const items = (body as { artists?: { items?: unknown } } | null)?.artists?.items
  if (!Array.isArray(items)) return []
  const artists: Artist[] = []
  for (const item of items) {
    const a = item as { uri?: unknown; name?: unknown } | null
    if (typeof a?.uri !== 'string' || !a.uri.startsWith('spotify:artist:')) continue
    if (typeof a.name !== 'string' || a.name.trim() === '') continue
    artists.push({ uri: a.uri, name: a.name })
  }

  return artists
}

/** The artist named exactly so (accents and case aside), else Spotify's first answer. */
export function closestArtist(artists: Artist[], name: string): Artist | null {
  const wanted = normalize(name)

  return artists.find(a => normalize(a.name) === wanted) ?? artists[0] ?? null
}

/**
 * The songs among `tracks` that list this artist, once each: the same song on a single and
 * on an album shows once, the first one Spotify gave.
 */
export function songsBy(tracks: Track[], artist: Artist): Track[] {
  const wanted = normalize(artist.name)
  const seen = new Set<string>()
  const songs: Track[] = []
  for (const t of tracks) {
    if (!t.artists.some(a => normalize(a) === wanted)) continue
    const title = normalize(t.name)
    if (seen.has(title)) continue
    seen.add(title)
    songs.push(t)
  }

  return songs
}

/** The first track whose title and artist both match the pick, or null. */
export function bestMatch(tracks: Track[], title: string, artist: string): Track | null {
  return tracks.find(t => isSameTitle(t.name, title) && isSameArtist(t.artists, artist)) ?? null
}

/**
 * The country in a locale: macOS "en_IN" (a region override, "@rg=gbzzzz", wins), Linux
 * "en_IN.UTF-8", or a bare "IN" as Windows gives it (a bare "en" is a language, not a country).
 */
export function marketFrom(locale: string): string | null {
  if (/^[A-Z]{2}$/.test(locale)) return locale
  const override = /@rg=([a-z]{2})/i.exec(locale)
  const country = override?.[1] ?? /_([A-Za-z]{2})\b/.exec(locale)?.[1]

  return country === undefined ? null : country.toUpperCase()
}

let market: string | null | undefined

/** The region as this system's own setting gives it (uncached: marketFor keeps it). */
export async function readMarket($: EngineInterface): Promise<string | null> {
  const os = await osOf($)
  if (os === 'macos' || os === 'windows') {
    const argv =
      os === 'macos'
        ? ['defaults', 'read', '-g', 'AppleLocale']
        : powershell('[System.Globalization.RegionInfo]::CurrentRegion.TwoLetterISORegionName')
    const ran = await $.process.run(argv, { timeoutMs: 10_000 }).catch(() => null)

    return ran?.exitCode === 0 ? marketFrom(ran.stdout.trim()) : null
  }
  const locale = (await $.env.get('LC_ALL')) || (await $.env.get('LANG'))

  return locale === undefined || locale === '' ? null : marketFrom(locale)
}

/**
 * The computer's region, sent as Spotify's `market`. Spotify's search docs say content counts
 * as unavailable when neither a market nor the user's country is known, and the February
 * 2026 changes took the country off profiles, so the plugin names one.
 */
async function marketFor($: EngineInterface): Promise<string | null> {
  if (market === undefined) market = await readMarket($)

  return market
}

async function search(
  $: EngineInterface,
  q: string,
  type: 'track' | 'artist',
  limit: number,
  offset = 0,
): Promise<{ ok: true; body: unknown } | Failed> {
  const country = await marketFor($)
  const res = await spotifyApi($, 'GET', '/search', {
    q,
    type,
    limit: String(limit),
    ...(offset > 0 ? { offset: String(offset) } : {}),
    ...(country === null ? {} : { market: country }),
  })

  return res.ok ? { ok: true, body: res.body } : { ok: false, status: res.status, problem: res.problem }
}

/** Songs for these words (ten unless `limit` says fewer), from `offset` on; Spotify's own filters (artist:, year:) work in them. */
export async function searchTracks($: EngineInterface, q: string, offset = 0, limit = SEARCH_LIMIT): Promise<Songs> {
  const res = await search($, q, 'track', limit, offset)
  if (!res.ok) return res
  const next = (res.body as { tracks?: { next?: unknown } } | null)?.tracks?.next

  return { ok: true, tracks: tracksIn(res.body), hasMore: typeof next === 'string' && next !== '' }
}

export async function searchArtists(
  $: EngineInterface,
  name: string,
  limit = 5,
): Promise<{ ok: true; artists: Artist[] } | Failed> {
  const res = await search($, name, 'artist', limit)

  return res.ok ? { ok: true, artists: artistsIn(res.body) } : res
}

export async function findArtist(
  $: EngineInterface,
  name: string,
): Promise<{ ok: true; artist: Artist | null } | Failed> {
  const res = await searchArtists($, name)

  return res.ok ? { ok: true, artist: closestArtist(res.artists, name) } : res
}

export async function findTrack($: EngineInterface, title: string, artist: string): Promise<Lookup> {
  const res = await searchTracks($, `${title} ${artist}`)
  if (!res.ok) return { ok: false, problem: res.problem }

  return { ok: true, uri: bestMatch(res.tracks, title, artist)?.uri ?? null }
}
