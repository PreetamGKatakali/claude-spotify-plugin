// /spotify-search and /spotify-artist: songs as the command's text (for the person alone; the
// model never reads it), read back from that text to draw the card, and the card's buttons.
import type { EngineInterface } from 'claude-code'

import { playContext, playTracks, queueTracks } from '../spotify/playback'
import { findArtist, searchTracks, songsBy } from '../spotify/search'
import type { Artist, Track } from '../spotify/search'
import { getAccount, getPlayer } from '../state'
import { clean } from '../suggest/card'
import { recheckSoon, run, say } from '../suggest/play-picks'

export const MARK = '♫ '
/** Searches for /spotify-artist: Spotify answers 10 songs a search. */
const ARTIST_PAGES = 2
/** Spotify's limit on `q`. */
const MAX_QUERY = 250

export type SongList = { heading: string; artist: Artist | null; rows: Track[]; note: string }

function byline(track: Track): string {
  return track.artists.join(', ')
}

function songs(count: number): string {
  return `${count} ${count === 1 ? 'song' : 'songs'}`
}

/**
 * The command's text: a heading (with the artist's URI last on /spotify-artist), one row per
 * song (its URI last), then a note.
 */
export function songsText(heading: string, artist: Artist | null, tracks: Track[], note: string): string {
  const top = `${MARK}${heading}${artist === null ? '' : ` · ${artist.uri}`}`
  const rows = tracks.map(
    (t, i) => `${i + 1}. ${clean(t.name)} — ${t.artists.map(clean).join(', ')} · ${t.uri}`,
  )

  return [top, ...rows, ...(note === '' ? [] : ['', note])].join('\n')
}

// As with the other cards, the text can arrive with the plugin's name in front, indented,
// or with escaped list numbers.
const ROW = /^\s*\d+\\?\.\s+(.+?) — (.+?) · (spotify:track:[A-Za-z0-9]+)\s*$/
const ARTIST_URI = / · (spotify:artist:[A-Za-z0-9]+)\s*$/

export function readSongs(text: string): SongList | null {
  const lines = text.split('\n')
  const headingLine = lines.find(line => line.includes(MARK) && !ROW.test(line))
  if (headingLine === undefined) return null
  const rows: Track[] = []
  const notes: string[] = []
  for (const line of lines) {
    if (line === headingLine || line.trim() === '') continue
    const row = ROW.exec(line)
    if (row) rows.push({ name: row[1] ?? '', artists: (row[2] ?? '').split(', '), uri: row[3] ?? '' })
    else notes.push(line.trim())
  }
  if (rows.length === 0) return null

  const top = headingLine.slice(headingLine.indexOf(MARK))
  const uri = ARTIST_URI.exec(top)?.[1]
  const heading = top.replace(ARTIST_URI, '').trim()
  // The artist's name is the heading's, after "Songs by" and before the count.
  const name = /^♫ Songs by (.+?) · \d+$/.exec(heading)?.[1] ?? ''

  return { heading, artist: uri === undefined ? null : { uri, name }, rows, note: notes.join(' ') }
}

async function loginProblem($: EngineInterface, command: string): Promise<string | null> {
  const account = await getAccount($)
  if (account === 'waiting') return `Finish the Spotify login in your browser first, then run ${command} again.`
  if (account !== 'in') return `Log in to Spotify first with /spotify-login, then run ${command}.`

  return null
}

/** What /spotify-search answers: up to ten songs, or why there are none. */
export async function searchSongs($: EngineInterface, words: string): Promise<string> {
  const q = words.trim().slice(0, MAX_QUERY)
  if (q === '') {
    return 'Type what to look for: /spotify-search <song, artist or words>. For one artist\'s songs: /spotify-artist <name>.'
  }
  const problem = await loginProblem($, '/spotify-search')
  if (problem !== null) return problem
  const found = await searchTracks($, q)
  if (!found.ok) return `Couldn't search Spotify: ${found.problem}.`
  if (found.tracks.length === 0) return `Spotify found no songs for “${clean(q)}”.`

  return songsText(
    `Spotify search “${clean(q)}” · ${songs(found.tracks.length)}`,
    null,
    found.tracks,
    found.hasMore ? 'Not the one? Add more words, such as the artist: /spotify-search <song> <artist>' : '',
  )
}

/** The artist of the song playing (or paused) in Spotify now, if any. */
async function artistPlaying($: EngineInterface): Promise<string> {
  const player = await getPlayer($)
  const isOn = player.status === 'playing' || player.status === 'paused'

  return isOn ? player.artist.trim() : ''
}

/** What /spotify-artist answers: the artist's songs Spotify's search finds, or why none. */
export async function artistSongs($: EngineInterface, name: string): Promise<string> {
  const problem = await loginProblem($, '/spotify-artist')
  if (problem !== null) return problem
  const wanted = name.trim().slice(0, MAX_QUERY) || (await artistPlaying($))
  if (wanted === '') {
    return 'Name an artist: /spotify-artist <name>. With no name, it uses the artist of the song playing.'
  }
  const found = await findArtist($, wanted)
  if (!found.ok) return `Couldn't search Spotify: ${found.problem}.`
  const artist = found.artist
  if (artist === null) return `Spotify found no artist called “${clean(wanted)}”.`

  // Spotify took away "top tracks" for apps like this one in February 2026, so this is a
  // song search with the artist filter, keeping only songs that list the artist.
  const tracks: Track[] = []
  for (let page = 0; page < ARTIST_PAGES; page++) {
    const res = await searchTracks($, `artist:${artist.name}`, page * 10)
    if (!res.ok) return `Couldn't search Spotify: ${res.problem}.`
    tracks.push(...res.tracks)
    if (!res.hasMore) break
  }
  const theirs = songsBy(tracks, artist)
  const shown = clean(artist.name)
  if (theirs.length === 0) return `Spotify found ${shown}, but its search returned none of their songs.`

  return songsText(`Songs by ${shown} · ${theirs.length}`, artist, theirs, '')
}

export function playSong($: EngineInterface, track: Track): Promise<void> {
  return run($, async () => {
    say($, `Starting ${track.name}…`)
    const played = await playTracks($, [track.uri])
    if (!played.ok) return say($, `Couldn't play: ${played.problem}.`)
    recheckSoon($)
    say($, `Playing ${track.name} — ${byline(track)}.`)
  })
}

export function queueSong($: EngineInterface, track: Track): Promise<void> {
  return run($, async () => {
    const queued = await queueTracks($, [track.uri])
    if (!queued.ok) return say($, `Couldn't queue it: ${queued.problem}.`)
    say($, `Added ${track.name} to your queue.`)
  })
}

export function playList($: EngineInterface, tracks: Track[]): Promise<void> {
  return run($, async () => {
    say($, `Starting ${songs(tracks.length)}…`)
    const played = await playTracks($, tracks.map(t => t.uri))
    if (!played.ok) return say($, `Couldn't play: ${played.problem}.`)
    recheckSoon($)
    say($, `Playing all ${tracks.length}.`)
  })
}

export function queueList($: EngineInterface, tracks: Track[]): Promise<void> {
  return run($, async () => {
    const queued = await queueTracks($, tracks.map(t => t.uri))
    if (!queued.ok) return say($, `Queued ${queued.added} of ${tracks.length}, then: ${queued.problem}.`)
    say($, `Added ${songs(queued.added)} to your queue.`)
  })
}

/** Spotify chooses the songs when an artist is played. */
export function playArtist($: EngineInterface, artist: Artist): Promise<void> {
  return run($, async () => {
    say($, `Starting ${artist.name}…`)
    const played = await playContext($, artist.uri)
    if (!played.ok) return say($, `Couldn't play: ${played.problem}.`)
    recheckSoon($)
    say($, `Playing ${artist.name} on Spotify.`)
  })
}
