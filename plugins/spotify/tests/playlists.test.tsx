import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { listText, matching, readList } from '../src/playlists/list'
import { playlistsIn } from '../src/spotify/playlists'
import type { Playlist } from '../src/spotify/playlists'

const LATE: Playlist = { uri: 'spotify:playlist:late1', name: 'Late night coding', count: 42 }
const SAD: Playlist = { uri: 'spotify:playlist:sad2', name: 'Sad, slow, reflective focus', count: 7 }
const ONE: Playlist = { uri: 'spotify:playlist:one3', name: 'Just one · song', count: 1 }

test('a page keeps playlists in order and counts from items.total, else tracks.total', () => {
  const page = playlistsIn({
    total: 3,
    next: 'https://api.spotify.com/v1/me/playlists?offset=50&limit=50',
    items: [
      { uri: 'spotify:playlist:a', name: 'New field', items: { total: 12 } },
      null,
      { uri: 'spotify:album:x', name: 'Not a playlist' },
      { uri: 'spotify:playlist:b', name: 'Old field', tracks: { total: 3 } },
      { uri: 'spotify:playlist:c', name: '  ' },
    ],
  })
  expect(page.playlists).toEqual([
    { uri: 'spotify:playlist:a', name: 'New field', count: 12 },
    { uri: 'spotify:playlist:b', name: 'Old field', count: 3 },
    { uri: 'spotify:playlist:c', name: 'Untitled playlist', count: null },
  ])
  expect(page.total).toBe(3)
  expect(page.hasMore).toBe(true)
  expect(playlistsIn({ items: [], next: null }).hasMore).toBe(false)
  expect(playlistsIn(null).playlists).toEqual([])
})

test('the list reads back from its own text, as the row can arrive', () => {
  const text = listText([LATE, SAD, ONE], 3, '')
  const back = readList(text)
  expect(back?.heading).toBe('♫ Your Spotify playlists · 3')
  expect(back?.rows).toEqual([LATE, SAD, { ...ONE, name: 'Just one - song' }])
  expect(back?.note).toBe('')
  expect(readList(`spotify: ${text}`)?.rows.length).toBe(3)
  expect(readList(text.replace(/^(\d+)\./gm, '$1\\.'))?.rows.length).toBe(3)
  expect(readList(text.split('\n').map(l => `   ${l}`).join('\n'))?.rows.length).toBe(3)
})

test('a word narrows the list; a long one says how many it shows', () => {
  expect(matching([LATE, SAD], 'CODING')).toEqual([LATE])
  expect(readList(listText([LATE, SAD], 2, 'focus'))?.heading).toBe('♫ Your Spotify playlists matching “focus” · 1')
  expect(listText([LATE], 1, 'jazz')).toBe('No playlist name contains “jazz”. Run /spotify-playlists to see them all.')
  expect(listText([], 0, '')).toBe('No playlists in your Spotify library yet.')

  const many = Array.from({ length: 30 }, (_, i): Playlist => ({ uri: `spotify:playlist:p${i}`, name: `Mix ${i}`, count: i }))
  const long = readList(listText(many, 240, ''))
  expect(long?.rows.length).toBe(25)
  expect(long?.note).toBe('Showing 25 of 240. Narrow it down: /spotify-playlists <word>')
  expect(readList(listText(many, 240, 'Mix 1'))?.note).toBe('Searched the first 30 of 240.')
})

// A logged-in session whose Spotify answers from a script. `scope` is what the token reply
// says the login may do.
type Call = { method: string; url: string; body: string }

function fakeSpotify(on: On, toasts: string[], scope: string | undefined, account = 'in'): Call[] {
  const held: Record<string, unknown> = { account, found: {} }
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
      return reply(200, { access_token: `ACCESS-${scope ?? 'none'}`, expires_in: 3600, ...(scope === undefined ? {} : { scope }) })
    }
    const path = e.url.split('?')[0]?.replace('https://api.spotify.com', '') ?? ''
    if (path === '/v1/me/playlists') {
      const isFirst = e.url.includes('offset=0')
      return reply(200, {
        total: 3,
        next: isFirst ? 'https://api.spotify.com/v1/me/playlists?offset=50&limit=50' : null,
        items: isFirst
          ? [
              { uri: LATE.uri, name: LATE.name, items: { total: 42 } },
              { uri: SAD.uri, name: SAD.name, items: { total: 7 } },
            ]
          : [{ uri: 'spotify:playlist:old4', name: 'Old one', tracks: { total: 5 } }],
      })
    }
    if (path === '/v1/me/player/devices') {
      return reply(200, { devices: [{ id: 'mac1', is_active: true, is_restricted: false, type: 'Computer' }] })
    }
    if (path === '/v1/me/player/play') return reply(204, undefined)

    return reply(404, { error: { status: 404, message: 'not in this script' } })
  })

  return calls
}

// The person typing /spotify-playlists with no word, on an ordinary terminal.
const RUN = {
  command: 'spotify-playlists',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 120 },
} as const

const FULL_SCOPE = 'user-library-read playlist-modify-private playlist-read-private'

test('the command reads every page and lists the playlists', async ($, on) => {
  const calls = fakeSpotify(on, [], FULL_SCOPE)
  const done = await $.command.run(RUN)

  const pages = calls.filter(c => c.url.includes('/v1/me/playlists'))
  expect(pages.length).toBe(2)
  expect(pages.every(c => c.url.includes('limit=50'))).toBe(true)
  expect(pages[1]?.url).toContain('offset=50')
  expect(done.isTextDisplayOnly).toBe(true)
  const list = readList(done.text ?? '')
  expect(list?.rows.map(p => p.name)).toEqual(['Late night coding', 'Sad, slow, reflective focus', 'Old one'])
  expect(list?.rows[2]?.count).toBe(5)
})

test('a login without the playlist scope is asked to log in again', async ($, on) => {
  const calls = fakeSpotify(on, [], 'user-library-read playlist-modify-private')
  const done = await $.command.run(RUN)

  expect(done.text).toContain('Run /spotify-login once more')
  expect(calls.some(c => c.url.includes('/v1/me/playlists'))).toBe(false)
})

test('logged out, the command says to log in', async ($, on) => {
  fakeSpotify(on, [], FULL_SCOPE, 'out')
  const done = await $.command.run(RUN)

  expect(done.text).toBe('Log in to Spotify first with /spotify-login, then run /spotify-playlists.')
})

test('▶ on a row plays that playlist on the device in use', async ($, on) => {
  const toasts: string[] = []
  const calls = fakeSpotify(on, toasts, FULL_SCOPE)
  const ui = await $.ui.mount({
    plugin: 'spotify',
    component: 'CommandOutput',
    surface: 'terminal',
    props: { command: 'spotify-playlists', args: '', text: listText([LATE, SAD], 2, ''), isErrored: false },
  })
  expect(await ui.find({ key: 'refresh' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /42 songs/ })).toBeDefined()

  await $.ui.press({ plugin: 'spotify', key: 'playlist-1' })

  const play = calls.find(c => c.url.includes('/v1/me/player/play'))
  expect(play?.method).toBe('PUT')
  expect(play?.url).toContain('device_id=mac1')
  expect(JSON.parse(play?.body ?? '{}')).toEqual({ context_uri: 'spotify:playlist:sad2' })
  expect(toasts.at(-1)).toBe('Playing “Sad, slow, reflective focus”.')
  await ui.unmount()
})

test('a message row stays plain', async $ => {
  const ui = await $.ui.mount({
    plugin: 'spotify',
    component: 'CommandOutput',
    surface: 'terminal',
    props: { command: 'spotify-playlists', args: '', text: 'No playlists in your Spotify library yet.', isErrored: false },
  })
  expect(await ui.find({ key: 'refresh' })).toBeUndefined()
  await ui.unmount()
})
