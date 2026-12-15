// /spotify-playlists: the person's playlists as the command's text (for the person alone;
// the model never reads it), read back from that text to draw the card, and the card's ▶.
import type { EngineInterface } from 'claude-code'

import { fetchPlaylists } from '../spotify/playlists'
import type { Playlist } from '../spotify/playlists'
import { isMissingScope } from '../spotify/auth'
import { playContext } from '../spotify/playback'
import { getAccount } from '../state'
import { clean } from '../suggest/card'
import { recheckSoon, run, say } from '../suggest/play-picks'

export const LIST_TITLE = '♫ Your Spotify playlists'
/** Rows on one card; a longer library is narrowed with /spotify-playlists <word>. */
export const SHOWN = 25
const READ_SCOPE = 'playlist-read-private'

export type ListView = { heading: string; rows: Playlist[]; note: string }

export function songs(count: number): string {
  return `${count} ${count === 1 ? 'song' : 'songs'}`
}

export function matching(playlists: Playlist[], filter: string): Playlist[] {
  const word = filter.trim().toLowerCase()

  return word === '' ? playlists : playlists.filter(p => p.name.toLowerCase().includes(word))
}

/** The command's text: a heading, one row per playlist (its URI last), then a note. */
export function listText(read: Playlist[], total: number, filter: string): string {
  const word = clean(filter)
  const found = matching(read, word)
  if (read.length === 0) return 'No playlists in your Spotify library yet.'
  if (found.length === 0) return `No playlist name contains “${word}”. Run /spotify-playlists to see them all.`

  const heading = word === '' ? `${LIST_TITLE} · ${total}` : `${LIST_TITLE} matching “${word}” · ${found.length}`
  const shown = found.slice(0, SHOWN)
  const rows = shown.map(
    (p, i) => `${i + 1}. ${clean(p.name)}${p.count === null ? '' : ` · ${songs(p.count)}`} · ${p.uri}`,
  )
  const notes: string[] = []
  if (found.length > shown.length) {
    notes.push(`Showing ${shown.length} of ${word === '' ? total : found.length}. Narrow it down: /spotify-playlists <word>`)
  }
  if (word !== '' && total > read.length) notes.push(`Searched the first ${read.length} of ${total}.`)

  return [heading, ...rows, ...(notes.length > 0 ? ['', notes.join(' ')] : [])].join('\n')
}

// As with /suggest-songs, the row's text can arrive with the plugin's name in front, indented,
// or with escaped list numbers.
const ROW = /^\s*\d+\\?\.\s+(.+?)(?: · (\d+) songs?)? · (spotify:playlist:[A-Za-z0-9]+)\s*$/

export function readList(text: string): ListView | null {
  const lines = text.split('\n')
  const headingLine = lines.find(line => line.includes(LIST_TITLE))
  if (headingLine === undefined) return null
  const rows: Playlist[] = []
  const notes: string[] = []
  for (const line of lines) {
    if (line === headingLine || line.trim() === '') continue
    const row = ROW.exec(line)
    if (row) rows.push({ name: row[1] ?? '', count: row[2] === undefined ? null : Number(row[2]), uri: row[3] ?? '' })
    else notes.push(line.trim())
  }
  if (rows.length === 0) return null

  return { heading: headingLine.slice(headingLine.indexOf('♫ ')).trim(), rows, note: notes.join(' ') }
}

/** What /spotify-playlists answers: the list, or why there is none. */
export async function listPlaylists($: EngineInterface, filter: string): Promise<string> {
  const account = await getAccount($)
  if (account === 'waiting') return 'Finish the Spotify login in your browser first, then run /spotify-playlists again.'
  if (account !== 'in') return 'Log in to Spotify first with /spotify-login, then run /spotify-playlists.'
  if (await isMissingScope($, READ_SCOPE)) {
    return [
      'Your Spotify login is from before playlists were added, so Spotify won\'t share them yet.',
      'Run /spotify-login once more and approve in the browser, then /spotify-playlists.',
    ].join('\n')
  }
  const listed = await fetchPlaylists($)
  if (!listed.ok) return `Couldn't list your playlists: ${listed.problem}.`

  return listText(listed.playlists, listed.total, filter)
}

export function playPlaylist($: EngineInterface, playlist: Playlist): Promise<void> {
  return run($, async () => {
    say($, `Starting “${playlist.name}”…`)
    const played = await playContext($, playlist.uri)
    if (!played.ok) return say($, `Couldn't play: ${played.problem}.`)
    recheckSoon($)
    say($, `Playing “${playlist.name}”.`)
  })
}
