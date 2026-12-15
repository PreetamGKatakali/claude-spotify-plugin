import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { readSongs, songsText } from '../src/songs/list'
import { artistsIn, closestArtist, songsBy } from '../src/spotify/search'
import type { Artist, Track } from '../src/spotify/search'
import { IDLE } from '../src/state'

const ARIJIT: Artist = { uri: 'spotify:artist:ar1', name: 'Arijit Singh' }
const TUM: Track = { uri: 'spotify:track:t1', name: 'Tum Hi Ho', artists: ['Arijit Singh'] }
const TUM_AGAIN: Track = { uri: 'spotify:track:t1b', name: 'Tum Hi Ho', artists: ['Arijit Singh'] }
const OTHER: Track = { uri: 'spotify:track:o1', name: 'Tum Hi Ho (Cover)', artists: ['Someone Else'] }
const CHANNA: Track = { uri: 'spotify:track:t3', name: 'Channa Mereya', artists: ['Pritam', 'Arijit Singh'] }

const json = (t: Track) => ({ uri: t.uri, name: t.name, artists: t.artists.map(name => ({ name })) })

test('the list reads back from its own text, as the row can arrive', () => {
  const dash: Track = { uri: 'spotify:track:d1', name: 'Song — Live · 2020', artists: ['A', 'B'] }
  const text = songsText('Spotify search “tum” · 3 songs', null, [TUM, CHANNA, dash], 'Not the one?')
  const back = readSongs(text)
  expect(back?.heading).toBe('♫ Spotify search “tum” · 3 songs')
  expect(back?.artist).toBeNull()
  expect(back?.rows).toEqual([TUM, CHANNA, { ...dash, name: 'Song - Live - 2020' }])
  expect(back?.note).toBe('Not the one?')
  expect(readSongs(`spotify: ${text}`)?.rows.length).toBe(3)
  expect(readSongs(text.replace(/^(\d+)\./gm, '$1\\.'))?.rows.length).toBe(3)
  expect(readSongs(text.split('\n').map(l => `   ${l}`).join('\n'))?.rows.length).toBe(3)
  expect(readSongs('Spotify found no songs for “zzz”.')).toBeNull()

  const artist = readSongs(songsText('Songs by Arijit Singh · 2', ARIJIT, [TUM, CHANNA], ''))
  expect(artist?.heading).toBe('♫ Songs by Arijit Singh · 2')
  expect(artist?.artist).toEqual(ARIJIT)
})

test('the artist is the one named exactly; their songs are listed once each', () => {
  const found = artistsIn({
    artists: {
      items: [
        { uri: 'spotify:artist:tr', name: 'Arijit Singh Tribute' },
        null,
        { uri: 'spotify:track:x', name: 'Not an artist' },
        { uri: ARIJIT.uri, name: ARIJIT.name },
      ],
    },
  })
  expect(found.map(a => a.uri)).toEqual(['spotify:artist:tr', ARIJIT.uri])
  expect(closestArtist(found, 'arijit SINGH')).toEqual(ARIJIT)
  expect(closestArtist(found, 'arijit')?.uri).toBe('spotify:artist:tr')
  expect(closestArtist([], 'arijit')).toBeNull()
  expect(songsBy([TUM, OTHER, TUM_AGAIN, CHANNA], ARIJIT)).toEqual([TUM, CHANNA])
})

// A session whose Spotify answers from a script.
type Call = { method: string; url: string; body: string }

function fakeSpotify(on: On, toasts: string[], account = 'in', playingArtist = ''): Call[] {
  const held: Record<string, unknown> = {
    account,
    found: {},
    player: { shape: 'player-2', value: { ...IDLE, status: playingArtist === '' ? 'stopped' : 'playing', artist: playingArtist } },
  }
  on('state.get', (_, e) => ({ value: { value: held[e.key], version: e.key in held ? 1 : 0 } }))
  on('state.set', (_, e) => {
    held[e.key] = e.value
    return { value: { isSet: true, version: 2 } }
  })
  on('store.get', (_, e) => ({ value: e.key === 'clientId' ? 'a1b2c3d4e5f6a7b8c9d0' : undefined }))
  // These sessions run on macOS: the Keychain answers below.
  on('session.info', () => ({ value: { platform: 'macos', transcriptPath: '' } }))
  on('process.run', (_, e) => ({
    value: {
      exitCode: e.argv[0] === 'security' ? 0 : 1,
      stdout: e.argv[0] === 'security' ? 'REFRESH-TOKEN\n' : '',
      stderr: '',
      isStdoutTruncated: false,
      isStderrTruncated: false,
    },
  }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })

  const calls: Call[] = []
  const reply = (status: number, body: unknown) => ({
    value: { status, ok: status < 300, headers: {}, text: body === undefined ? '' : JSON.stringify(body) },
  })
  on('http.fetch', (_, e) => {
    const method = e.init?.method ?? 'GET'
    calls.push({ method, url: e.url, body: typeof e.init?.body === 'string' ? e.init.body : '' })
    if (e.url.startsWith('https://accounts.spotify.com/')) {
      return reply(200, { access_token: 'ACCESS', expires_in: 3600 })
    }
    const url = new URL(e.url)
    const path = url.pathname
    if (path === '/v1/search') {
      const q = url.searchParams.get('q') ?? ''
      if (url.searchParams.get('type') === 'artist') {
        return reply(200, { artists: { items: [{ uri: 'spotify:artist:tr', name: 'Arijit Singh Tribute' }, { uri: ARIJIT.uri, name: ARIJIT.name }], next: null } })
      }
      if (q.startsWith('artist:')) {
        const isFirst = url.searchParams.get('offset') === null
        return reply(200, {
          tracks: {
            items: isFirst ? [json(TUM), json(OTHER), json(TUM_AGAIN)] : [json(CHANNA)],
            next: isFirst ? 'https://api.spotify.com/v1/search?offset=10' : null,
          },
        })
      }
      return reply(200, { tracks: { items: [json(TUM), json(OTHER)], next: 'https://api.spotify.com/v1/search?offset=10' } })
    }
    if (path === '/v1/me/player/devices') {
      return reply(200, { devices: [{ id: 'mac1', is_active: true, is_restricted: false, type: 'Computer' }] })
    }
    if (path === '/v1/me/player/play' || path === '/v1/me/player/queue') return reply(204, undefined)

    return reply(404, { error: { status: 404, message: 'not in this script' } })
  })

  return calls
}

const run = (command: 'spotify-search' | 'spotify-artist', args: string) =>
  ({ command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as const

const searches = (calls: Call[]) =>
  calls.filter(c => c.url.includes('/v1/search')).map(c => new URL(c.url).searchParams)

test('/spotify-search asks Spotify once for ten songs and lists them for the person alone', async ($, on) => {
  const calls = fakeSpotify(on, [])
  const done = await $.command.run(run('spotify-search', '  tum hi ho '))

  const asked = searches(calls)
  expect(asked.length).toBe(1)
  expect(asked[0]?.get('q')).toBe('tum hi ho')
  expect(asked[0]?.get('type')).toBe('track')
  expect(asked[0]?.get('limit')).toBe('10')
  expect(done.isTextDisplayOnly).toBe(true)
  const list = readSongs(done.text ?? '')
  expect(list?.heading).toBe('♫ Spotify search “tum hi ho” · 2 songs')
  expect(list?.rows).toEqual([TUM, OTHER])
  expect(list?.note).toContain('Add more words')
})

test('/spotify-search with no words, or logged out, says what to do and asks Spotify nothing', async ($, on) => {
  const calls = fakeSpotify(on, [], 'out')
  expect((await $.command.run(run('spotify-search', ' '))).text).toContain('Type what to look for')
  expect((await $.command.run(run('spotify-search', 'tum'))).text).toBe(
    'Log in to Spotify first with /spotify-login, then run /spotify-search.',
  )
  expect((await $.command.run(run('spotify-artist', 'arijit'))).text).toBe(
    'Log in to Spotify first with /spotify-login, then run /spotify-artist.',
  )
  expect(calls.length).toBe(0)
})

test('/spotify-artist finds the artist, then two pages of their songs', async ($, on) => {
  const calls = fakeSpotify(on, [])
  const done = await $.command.run(run('spotify-artist', 'arijit singh'))

  const asked = searches(calls)
  expect(asked.map(a => a.get('type'))).toEqual(['artist', 'track', 'track'])
  expect(asked[0]?.get('q')).toBe('arijit singh')
  expect(asked[1]?.get('q')).toBe('artist:Arijit Singh')
  expect(asked[2]?.get('offset')).toBe('10')
  expect(done.isTextDisplayOnly).toBe(true)
  const list = readSongs(done.text ?? '')
  expect(list?.heading).toBe('♫ Songs by Arijit Singh · 2')
  expect(list?.artist).toEqual(ARIJIT)
  expect(list?.rows).toEqual([TUM, CHANNA])
})

test('/spotify-artist with no name uses the artist playing, else asks for one', async ($, on) => {
  const calls = fakeSpotify(on, [], 'in', 'Arijit Singh')
  await $.command.run(run('spotify-artist', ''))
  expect(searches(calls)[0]?.get('q')).toBe('Arijit Singh')
})

test('/spotify-artist with no name and nothing playing asks for a name', async ($, on) => {
  const calls = fakeSpotify(on, [])
  const done = await $.command.run(run('spotify-artist', ''))
  expect(done.text).toContain('Name an artist')
  expect(calls.length).toBe(0)
})

test('the card plays a song, queues a song, plays them all and plays the artist', async ($, on) => {
  const toasts: string[] = []
  const calls = fakeSpotify(on, toasts)
  const ui = await $.ui.mount({
    plugin: 'spotify',
    component: 'CommandOutput',
    surface: 'terminal',
    props: {
      command: 'spotify-artist',
      args: 'arijit',
      text: songsText('Songs by Arijit Singh · 2', ARIJIT, [TUM, CHANNA], ''),
      isErrored: false,
    },
  })
  expect(await ui.find({ key: 'play-artist' })).toBeDefined()

  await $.ui.press({ plugin: 'spotify', key: 'song-1' })
  const plays = () => calls.filter(c => c.url.includes('/v1/me/player/play'))
  expect(plays()[0]?.url).toContain('device_id=mac1')
  expect(JSON.parse(plays()[0]?.body ?? '{}')).toEqual({ uris: [CHANNA.uri] })
  expect(toasts.at(-1)).toBe('Playing Channa Mereya — Pritam, Arijit Singh.')

  await $.ui.press({ plugin: 'spotify', key: 'queue-0' })
  const queued = calls.find(c => c.url.includes('/v1/me/player/queue'))
  expect(queued?.method).toBe('POST')
  expect(new URL(queued?.url ?? 'https://x').searchParams.get('uri')).toBe(TUM.uri)
  expect(toasts.at(-1)).toBe('Added Tum Hi Ho to your queue.')

  await $.ui.press({ plugin: 'spotify', key: 'play-all' })
  expect(JSON.parse(plays()[1]?.body ?? '{}')).toEqual({ uris: [TUM.uri, CHANNA.uri] })

  await $.ui.press({ plugin: 'spotify', key: 'play-artist' })
  expect(JSON.parse(plays()[2]?.body ?? '{}')).toEqual({ context_uri: ARIJIT.uri })
  expect(toasts.at(-1)).toBe('Playing Arijit Singh on Spotify.')
  await ui.unmount()
})

test('a search card has no Play artist, and a message row stays plain', async $ => {
  const search = await $.ui.mount({
    plugin: 'spotify',
    component: 'CommandOutput',
    surface: 'terminal',
    props: { command: 'spotify-search', args: 'tum', text: songsText('Spotify search “tum” · 1 song', null, [TUM], ''), isErrored: false },
  })
  expect(await search.find({ key: 'song-0' })).toBeDefined()
  expect(await search.find({ key: 'play-artist' })).toBeUndefined()
  await search.unmount()

  const plain = await $.ui.mount({
    plugin: 'spotify',
    component: 'CommandOutput',
    surface: 'terminal',
    props: { command: 'spotify-search', args: 'zzz', text: 'Spotify found no songs for “zzz”.', isErrored: false },
  })
  expect(await plain.find({ key: 'song-0' })).toBeUndefined()
  await plain.unmount()
})
