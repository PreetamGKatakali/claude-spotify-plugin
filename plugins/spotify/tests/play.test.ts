import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { chooseDevice, devicesIn } from '../src/spotify/playback'
import { bestMatch, marketFrom, normalize, tracksIn } from '../src/spotify/search'
import { playlistName } from '../src/suggest/play-picks'

const item = (uri: string, name: string, ...artists: string[]) => ({
  uri,
  name,
  artists: artists.map(a => ({ name: a })),
})

test('names compare without accents, brackets or a remaster tail', () => {
  expect(normalize('Sigur Rós')).toBe('sigur ros')
  expect(normalize('Svefn-g-englar')).toBe('svefn g englar')
  expect(normalize('An Ending (Ascent) - Remastered 2005')).toBe('an ending')
  expect(normalize('Re: Stacks')).toBe('re stacks')
})

test('the match needs the title and one of the artists', () => {
  const tracks = tracksIn({
    tracks: {
      items: [
        item('spotify:track:cover', 'Mad World', 'Some Cover Band'),
        item('spotify:track:real', 'Mad World (feat. Gary Jules)', 'Michael Andrews', 'Gary Jules'),
      ],
    },
  })
  expect(bestMatch(tracks, 'Mad World', 'Gary Jules')?.uri).toBe('spotify:track:real')
  expect(bestMatch(tracks, 'Mad World', 'Tears for Fears')).toBeNull()
  expect(bestMatch(tracks, 'Hurt', 'Gary Jules')).toBeNull()
})

test('a search reply keeps only well-formed tracks', () => {
  const tracks = tracksIn({
    tracks: {
      items: [
        null,
        { uri: 'spotify:episode:x', name: 'A podcast', artists: [] },
        { uri: 'spotify:track:noartists', name: 'Broken' },
        item('spotify:track:ok', 'Holocene', 'Bon Iver'),
      ],
    },
  })
  expect(tracks.map(t => t.uri)).toEqual(['spotify:track:ok'])
  expect(tracksIn(null)).toEqual([])
})

test('the market comes from the region on macOS, Linux and Windows', () => {
  expect(marketFrom('en_IN')).toBe('IN')
  expect(marketFrom('en_US@rg=gbzzzz')).toBe('GB')
  expect(marketFrom('en')).toBeNull()
  expect(marketFrom('en_IN.UTF-8')).toBe('IN')
  expect(marketFrom('C.UTF-8')).toBeNull()
  expect(marketFrom('IN')).toBe('IN')
})

test('the device in use wins, then a computer; restricted ones are skipped', () => {
  const devices = devicesIn({
    devices: [
      { id: 'phone', is_active: false, is_restricted: false, type: 'Smartphone' },
      { id: 'mac', is_active: false, is_restricted: false, type: 'Computer' },
      { id: 'speaker', is_active: true, is_restricted: true, type: 'Speaker' },
    ],
  })
  expect(chooseDevice(devices)?.id).toBe('mac')
  expect(chooseDevice(devices.map(d => (d.id === 'phone' ? { ...d, isActive: true } : d)))?.id).toBe('phone')
  expect(chooseDevice([])).toBeNull()
})

test('the playlist is named after the mood', () => {
  expect(playlistName('sad, slow, reflective focus')).toBe('Sad, slow, reflective focus')
  expect(playlistName('  ')).toBe('Picked by Claude Code')
})

// A logged-in session whose Spotify answers from a script instead of the network.
type Call = { method: string; url: string; body: string }

function fakeSpotify(on: On, toasts: string[]): Call[] {
  const held: Record<string, unknown> = { account: 'in', found: {} }
  on('state.get', (_, e) => ({ value: { value: held[e.key], version: e.key in held ? 1 : 0 } }))
  on('state.set', (_, e) => {
    held[e.key] = e.value
    return { value: { isSet: true, version: 2 } }
  })
  on('store.get', (_, e) => ({ value: e.key === 'clientId' ? 'a1b2c3d4e5f6a7b8c9d0' : undefined }))
  // These sessions run on macOS: the Keychain answers below.
  on('session.info', () => ({ value: { platform: 'macos', transcriptPath: '' } }))
  on('process.run', (_, e) => {
    const out = (stdout: string, exitCode = 0) => ({
      value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
    })
    if (e.argv[0] === 'security') return out('REFRESH-TOKEN\n')
    if (e.argv[0] === 'defaults') return out('en_IN\n')

    return out('', 1)
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })

  const calls: Call[] = []
  const reply = (status: number, body: unknown) => ({
    value: {
      status,
      ok: status < 300,
      headers: {},
      text: body === undefined ? '' : JSON.stringify(body),
    },
  })
  on('http.fetch', (_, e) => {
    const method = e.init?.method ?? 'GET'
    const body = typeof e.init?.body === 'string' ? e.init.body : ''
    calls.push({ method, url: e.url, body })
    if (e.url.startsWith('https://accounts.spotify.com/')) {
      return reply(200, { access_token: 'ACCESS', expires_in: 3600 })
    }
    const path = e.url.split('?')[0]?.replace('https://api.spotify.com', '') ?? ''
    if (path === '/v1/search') {
      if (e.url.includes('q=Holocene')) {
        return reply(200, { tracks: { items: [item('spotify:track:holo', 'Holocene', 'Bon Iver')] } })
      }
      if (e.url.includes('q=Fade')) {
        return reply(200, { tracks: { items: [item('spotify:track:fade', 'Fade Into You', 'Mazzy Star')] } })
      }
      return reply(200, { tracks: { items: [item('spotify:track:other', 'Saturn', 'Stevie Wonder')] } })
    }
    if (path === '/v1/me/player/devices') {
      return reply(200, { devices: [{ id: 'mac1', is_active: false, is_restricted: false, type: 'Computer' }] })
    }
    if (path === '/v1/me/player/play') return reply(204, undefined)

    return reply(404, { error: { status: 404, message: 'not in this script' } })
  })

  return calls
}

// A card as /suggest-songs writes it; the press runs the button with the plugin's own $.
const CARD_TEXT = [
  '♫ sad, slow, reflective focus',
  'Read from this session: asked for sad',
  '',
  '1. Holocene — Bon Iver',
  '2. Saturn — Sleeping At Last',
  '3. Fade Into You — Mazzy Star',
].join('\n')

test('Play all plays the songs Spotify has, in order, and names the missing one', async ($, on) => {
  const toasts: string[] = []
  const calls = fakeSpotify(on, toasts)
  const ui = await $.ui.mount({
    plugin: 'spotify',
    component: 'CommandOutput',
    surface: 'terminal',
    props: { command: 'suggest-songs', args: '', text: CARD_TEXT, isErrored: false },
  })

  await $.ui.press({ plugin: 'spotify', key: 'play-all' })

  const searches = calls.filter(c => c.url.includes('/v1/search'))
  expect(searches.length).toBe(3)
  expect(searches.every(c => c.url.includes('market=IN'))).toBe(true)
  const play = calls.find(c => c.url.includes('/v1/me/player/play'))
  expect(play?.method).toBe('PUT')
  expect(play?.url).toContain('device_id=mac1')
  expect(JSON.parse(play?.body ?? '{}')).toEqual({ uris: ['spotify:track:holo', 'spotify:track:fade'] })
  expect(toasts.at(-1)).toBe('Playing 2 of 3. Not on Spotify: Saturn.')
  await ui.unmount()

  // The lookups are kept: drawn again, the card marks Saturn and drops its play button.
  const again = await $.ui.mount({
    plugin: 'spotify',
    component: 'CommandOutput',
    surface: 'terminal',
    props: { command: 'suggest-songs', args: '', text: CARD_TEXT, isErrored: false },
  })
  expect(await again.find({ type: 'Text', text: /not on Spotify/ })).toBeDefined()
  expect(await again.find({ key: 'play-1' })).toBeUndefined()
  expect(await again.find({ key: 'play-2' })).toBeDefined()
  await again.unmount()
})
