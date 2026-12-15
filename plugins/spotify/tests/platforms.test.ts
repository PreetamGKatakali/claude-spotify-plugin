// Windows and Linux, as far as a Mac can test them: the commands each system is asked to
// run, and what the plugin makes of their answers. The answers are scripted here, from the
// programs' documented output; none of these programs runs in the tests.
import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { keepCountedTime } from '../src/player/backend'
import { forgetBarSource } from '../src/player/backend'
import { parsePlayerctl, uriFromTrackId } from '../src/player/playerctl'
import { forgetRest, playerFromApi } from '../src/player/webplayer'
import { openersFor } from '../src/platform/open'
import { forgetOs } from '../src/platform/os'
import { encodeCommand, powershell } from '../src/platform/powershell'
import { helperFor, queryOf, takeAddress } from '../src/spotify/callback'
import { IDLE } from '../src/state'

test('PowerShell gets its script as base64 of UTF-16LE, and nothing else to parse', () => {
  expect(encodeCommand('a')).toBe('YQA=')
  expect(encodeCommand('dir')).toBe('ZABpAHIA')
  const argv = powershell("Write-Output 'hi'")
  expect(argv[0]).toBe('powershell.exe')
  expect(argv).toContain('-NoProfile')
  expect(argv[argv.length - 2]).toBe('-EncodedCommand')
  expect(argv.join(' ')).not.toContain('hi')
})

test('each system opens a link with its own command', () => {
  const url = 'https://accounts.spotify.com/authorize?a=1&b=2'
  expect(openersFor('macos', url)).toEqual([['open', url]])
  expect(openersFor('windows', url)).toEqual([['rundll32.exe', 'url.dll,FileProtocolHandler', url]])
  expect(openersFor('linux', url)).toEqual([['xdg-open', url]])
  expect(openersFor('wsl', url)).toEqual([['wslview', url], ['explorer.exe', url]])
})

test('the login helper is Python on macOS and Linux, PowerShell on Windows', () => {
  expect(helperFor('macos', 'S1')[0]).toBe('python3')
  expect(helperFor('linux', 'S1').slice(-3)).toEqual(['8974', 'S1', '300'])
  const windows = helperFor('windows', 'S1')
  expect(windows[0]).toBe('powershell.exe')
  expect(windows).not.toContain('python3')
})

test('a pasted address gives its code only to the login waiting for it', () => {
  expect(queryOf('http://127.0.0.1:8974/callback?code=AB%2BC&state=S1#_=_')).toEqual({ code: 'AB+C', state: 'S1' })
  expect(queryOf('  http://127.0.0.1:8974/callback?error=access_denied&state=S1 ')).toEqual({
    error: 'access_denied',
    state: 'S1',
  })
  expect(queryOf('https://example.com/callback?code=x')).toBeNull()
  expect(queryOf('http://127.0.0.1:8974/callback?code=%E0%A4')).toBeNull()
  const taken = takeAddress('http://127.0.0.1:8974/callback?code=x&state=S1')
  expect('problem' in taken && taken.problem).toContain('No Spotify login is waiting')
})

test('playerctl output becomes the bar: microseconds, MPRIS track ids', () => {
  // As playerctl 2.4 prints it: an object path in single quotes.
  const playing = parsePlayerctl("Playing\tNight Drive\tThe Static Hours\tLate\t61500000\t271000000\t'/com/spotify/track/abc123'\n")
  expect(playing).toEqual({
    status: 'playing',
    title: 'Night Drive',
    artist: 'The Static Hours',
    album: 'Late',
    uri: 'spotify:track:abc123',
    position: 61.5,
    duration: 271,
    error: '',
  })
  expect(parsePlayerctl('Paused\tA\tB\tC\t0\t1000000\tspotify:track:old1').status).toBe('paused')
  expect(parsePlayerctl('Stopped\t\t\t\t0\t0\t').status).toBe('stopped')
  expect(uriFromTrackId('spotify:track:old1')).toBe('spotify:track:old1')
  expect(uriFromTrackId('/com/spotify/track/abc123')).toBe('spotify:track:abc123')
  expect(uriFromTrackId('/com/spotify/ad/xyz')).toBe('')
})

test("a position stuck at 0 keeps the bar's own count, for the same track only", () => {
  const counted = { ...IDLE, status: 'playing' as const, uri: 'spotify:track:a', position: 42, duration: 200 }
  const stuck = { ...counted, position: 0 }
  expect(keepCountedTime(counted, stuck).position).toBe(42)
  expect(keepCountedTime(counted, { ...stuck, uri: 'spotify:track:b' }).position).toBe(0)
  expect(keepCountedTime(counted, { ...stuck, position: 3 }).position).toBe(3)
})

test("the Web API's player answer becomes the bar, songs and podcasts", () => {
  expect(
    playerFromApi({
      is_playing: true,
      progress_ms: 30500,
      item: {
        name: 'Night Drive',
        uri: 'spotify:track:abc',
        duration_ms: 200000,
        artists: [{ name: 'The Static Hours' }, { name: 'Mira Vale' }],
        album: { name: 'Late' },
      },
    }),
  ).toEqual({
    status: 'playing',
    title: 'Night Drive',
    artist: 'The Static Hours, Mira Vale',
    album: 'Late',
    uri: 'spotify:track:abc',
    position: 30.5,
    duration: 200,
    error: '',
  })
  const episode = playerFromApi({
    is_playing: false,
    progress_ms: 1000,
    item: { name: 'Episode 4', uri: 'spotify:episode:e4', duration_ms: 60000, show: { name: 'A Show' } },
  })
  expect([episode.status, episode.artist]).toEqual(['paused', 'A Show'])
  expect(playerFromApi(null).status).toBe('stopped')
  expect(playerFromApi({ is_playing: false, item: null }).status).toBe('stopped')
})

// A session on another system, with Spotify and the system's programs answering from a script.
type Ran = { argv: string[]; stdin: string | undefined }
type Fake = { runs: Ran[]; urls: string[]; stored: Record<string, unknown>; held: Record<string, unknown>; toasts: string[] }

function fakeSystem(on: On, platform: 'windows' | 'linux', answer: (argv: string[], stdin?: string) => { exitCode: number; stdout: string; stderr?: string } | 'cannot-start', account = 'in'): Fake {
  forgetOs()
  forgetBarSource()
  forgetRest()
  const fake: Fake = {
    runs: [],
    urls: [],
    stored: { clientId: 'a1b2c3d4e5f6a7b8c9d0', protectedRefreshToken: '01000000d08c9ddf0115' },
    // The ♡ already known for the track that plays, so the check a read starts ends at once.
    held: {
      account,
      found: {},
      liked: { uri: 'spotify:track:abc', state: 'not-liked' },
      player: { shape: 'player-2', value: { ...IDLE, status: 'stopped' } },
    },
    toasts: [],
  }
  on('session.info', () => ({ value: { platform, transcriptPath: '' } }))
  on('state.get', (_, e) => ({ value: { value: fake.held[e.key], version: e.key in fake.held ? 1 : 0 } }))
  on('state.set', (_, e) => {
    fake.held[e.key] = e.value
    return { value: { isSet: true, version: 2 } }
  })
  on('store.get', (_, e) => ({ value: fake.stored[e.key] }))
  on('store.set', (_, e) => {
    fake.stored[e.key] = e.value
    return { value: undefined }
  })
  on('process.run', (_, e) => {
    fake.runs.push({ argv: [...e.argv], stdin: e.init?.stdin })
    const got = answer([...e.argv], e.init?.stdin)
    if (got === 'cannot-start') throw new Error(`spawn ${e.argv[0]} ENOENT`)
    return { value: { stderr: '', ...got, isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.toast', (_, e) => {
    fake.toasts.push(e.text)
    return { value: undefined }
  })
  const reply = (status: number, body: unknown) => ({
    value: { status, ok: status < 300, headers: {}, text: body === undefined ? '' : JSON.stringify(body) },
  })
  on('http.fetch', (_, e) => {
    fake.urls.push(e.url)
    if (e.url.startsWith('https://accounts.spotify.com/')) {
      return reply(200, { access_token: 'ACCESS', expires_in: 3600, refresh_token: 'NEW-REFRESH' })
    }
    const path = new URL(e.url).pathname
    if (path === '/v1/me/player') {
      return reply(200, {
        is_playing: true,
        progress_ms: 5000,
        item: { name: 'Night Drive', uri: 'spotify:track:abc', duration_ms: 200000, artists: [{ name: 'The Static Hours' }] },
      })
    }
    if (path === '/v1/search') return reply(200, { tracks: { items: [], next: null } })
    if (path === '/v1/me/library/contains') return reply(200, [false])

    return reply(404, { error: { status: 404 } })
  })

  return fake
}

const run = (command: 'spotify-on' | 'spotify-search', args = '') =>
  ({ command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as const

const player = (fake: Fake) => (fake.held.player as { value: typeof IDLE }).value
const likedKnown = (fake: Fake) => (fake.held.liked as { state?: string } | undefined)?.state === 'not-liked'

/**
 * Lets the work a read leaves running (the ♡ check) finish before the session ends: a few
 * commands that do nothing (a search for no words answers at once).
 */
type Runs = { command: { run: (e: ReturnType<typeof run>) => Promise<unknown> } }

async function settle($: Runs, isDone: () => boolean = () => false, most = 3): Promise<void> {
  for (let i = 0; i < most && !isDone(); i++) await $.command.run(run('spotify-search', ''))
}

/** Waits, a no-op command at a time (at most 40), for what a background login leaves. */
const until = ($: Runs, isDone: () => boolean) => settle($, isDone, 40)

test('Windows: the token is decrypted by PowerShell from stdin, and a new one stored encrypted', async ($, on) => {
  const fake = fakeSystem(on, 'windows', (argv, stdin) => {
    if (argv[0] !== 'powershell.exe') return { exitCode: 1, stdout: '' }
    if (stdin === '01000000d08c9ddf0115') return { exitCode: 0, stdout: 'OLD-REFRESH\r\n' }
    if (stdin === 'NEW-REFRESH') return { exitCode: 0, stdout: '01000000aaaabbbb\r\n' }
    // The region, asked with no input.
    return { exitCode: 0, stdout: 'IN\r\n' }
  })
  await $.command.run(run('spotify-search', 'night drive'))

  const shells = fake.runs.filter(r => r.argv[0] === 'powershell.exe')
  expect(shells.map(r => r.stdin)).toContain('01000000d08c9ddf0115')
  expect(shells.map(r => r.stdin)).toContain('NEW-REFRESH')
  // Neither token is ever in a command line, and only ciphertext is stored.
  expect(fake.runs.some(r => r.argv.join(' ').includes('REFRESH'))).toBe(false)
  expect(fake.stored.protectedRefreshToken).toBe('01000000aaaabbbb')
  expect(JSON.stringify(fake.stored)).not.toContain('NEW-REFRESH')
  expect(fake.urls.find(u => u.includes('/v1/search'))).toContain('market=IN')
})

test('Windows: the bar reads what is playing through the Web API', async ($, on) => {
  const fake = fakeSystem(on, 'windows', (argv, stdin) =>
    argv[0] === 'powershell.exe' && stdin !== undefined ? { exitCode: 0, stdout: 'REFRESH\r\n' } : { exitCode: 0, stdout: '' },
  )
  await $.command.run(run('spotify-on'))
  await settle($)

  expect(fake.urls.some(u => u.startsWith('https://api.spotify.com/v1/me/player?'))).toBe(true)
  expect(player(fake)).toMatchObject({ status: 'playing', title: 'Night Drive', artist: 'The Static Hours', position: 5 })
  expect(fake.runs.some(r => r.argv[0] === 'osascript')).toBe(false)
})

test('Windows, logged out: the bar asks for the login and calls Spotify for nothing', async ($, on) => {
  const fake = fakeSystem(on, 'windows', () => ({ exitCode: 1, stdout: '' }), 'out')
  await $.command.run(run('spotify-on'))
  await settle($)

  expect(player(fake).status).toBe('login')
  expect(fake.urls.length).toBe(0)
})

test('Linux: the bar reads the Spotify app through playerctl, with no login', async ($, on) => {
  const fake = fakeSystem(
    on,
    'linux',
    argv =>
      argv[0] === 'playerctl'
        ? { exitCode: 0, stdout: 'Playing\tNight Drive\tThe Static Hours\tLate\t61000000\t200000000\t/com/spotify/track/abc\n' }
        : { exitCode: 1, stdout: '' },
    'out',
  )
  await $.command.run(run('spotify-on'))
  await settle($)

  const read = fake.runs.find(r => r.argv[0] === 'playerctl')
  expect(read?.argv.slice(0, 3)).toEqual(['playerctl', '--player=spotify', 'metadata'])
  expect(player(fake)).toMatchObject({ status: 'playing', uri: 'spotify:track:abc', position: 61, duration: 200 })
  expect(fake.urls.length).toBe(0)
})

test('Linux: Spotify not running reads as closed', async ($, on) => {
  const closed = fakeSystem(on, 'linux', () => ({ exitCode: 1, stdout: '', stderr: 'No players found' }), 'out')
  await $.command.run(run('spotify-on'))
  await settle($)
  expect(player(closed).status).toBe('closed')
})

test('Linux without playerctl: the Web API, the keyring through secret-tool', async ($, on) => {
  const fake = fakeSystem(on, 'linux', argv => {
    if (argv[0] === 'playerctl') return 'cannot-start'
    if (argv[0] === 'secret-tool' && argv[1] === 'lookup') return { exitCode: 0, stdout: 'REFRESH' }
    if (argv[0] === 'secret-tool' && argv[1] === 'store') return { exitCode: 0, stdout: '' }
    return { exitCode: 1, stdout: '' }
  })
  await $.command.run(run('spotify-on'))
  await settle($)

  expect(player(fake)).toMatchObject({ status: 'playing', title: 'Night Drive' })
  const store = fake.runs.find(r => r.argv[0] === 'secret-tool' && r.argv[1] === 'store')
  expect(store?.argv.slice(-4)).toEqual(['service', 'claude-code-spotify', 'account', 'refresh-token'])
  expect(store?.stdin).toBe('NEW-REFRESH')
})

const login = (args = '') =>
  ({ command: 'spotify-login', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as const

const stateIn = (text: string) => /[?&]state=([A-Za-z0-9_-]+)/.exec(text)?.[1] ?? ''

test('Windows login: the PowerShell helper hears the redirect, in pieces and with \\r\\n', async ($, on) => {
  const fake = fakeSystem(on, 'windows', (argv, stdin) =>
    argv[0] !== 'powershell.exe' || stdin === undefined
      ? { exitCode: 0, stdout: '' }
      : stdin === 'NEW-REFRESH'
        ? { exitCode: 0, stdout: '01000000cccc\r\n' }
        : { exitCode: 0, stdout: stdin === '01000000cccc' ? 'NEW-REFRESH\r\n' : '' },
  'out')
  let helper: string[] = []
  let state = ''
  on('process.spawn', async function* (_, e) {
    helper = [...e.argv]
    yield { stream: 'stdout' as const, text: 'REA' }
    yield { stream: 'stdout' as const, text: 'DY\r\n' }
    // The browser opened only now, with the login link.
    state = stateIn(fake.runs.find(r => r.argv[0] === 'rundll32.exe')?.argv[2] ?? '')
    yield { stream: 'stdout' as const, text: 'RESULT {"code":"C0DE"' }
    yield { stream: 'stdout' as const, text: '}\r\n' }
    return { value: { code: 0, signal: null } }
  })
  const reply = await $.command.run(login())
  // Logged in, the bar reads Spotify at once.
  // …and asks about the ♡ again, since a login changes what's known.
  await until($, () => player(fake).status === 'playing' && likedKnown(fake))
  await settle($)

  expect(helper[0]).toBe('powershell.exe')
  expect(state).not.toBe('')
  expect(reply.text).toContain(`state=${state}`)
  expect(fake.toasts.some(t => t.startsWith('Logged in to Spotify.'))).toBe(true)
  expect(fake.stored.protectedRefreshToken).toBe('01000000cccc')
  expect(fake.held.account).toBe('in')
})

test("Windows login with no helper: the address the browser landed on finishes it", async ($, on) => {
  const fake = fakeSystem(on, 'windows', (argv, stdin) =>
    argv[0] !== 'powershell.exe' || stdin === undefined
      ? { exitCode: 0, stdout: '' }
      : stdin === 'NEW-REFRESH'
        ? { exitCode: 0, stdout: '01000000dddd\r\n' }
        : { exitCode: 0, stdout: stdin === '01000000dddd' ? 'NEW-REFRESH\r\n' : '' },
  'out')
  // The five-minute limit, which this test never reaches: a wait that never ends.
  on('clock.after', () => new Promise<never>(() => undefined))
  on('process.spawn', async function* () {
    yield* []
    throw new Error('spawn powershell.exe ENOENT')
  })
  const reply = await $.command.run(login())
  await until($, () => fake.toasts.length > 0)
  expect(fake.toasts.some(t => t.includes('run /spotify-login <address>'))).toBe(true)
  expect(fake.runs.some(r => r.argv[0] === 'rundll32.exe')).toBe(true)
  const state = stateIn(reply.text ?? '')

  const wrong = await $.command.run(login(`http://127.0.0.1:8974/callback?code=C0DE&state=older`))
  expect(wrong.text).toContain('older login')
  const taken = await $.command.run(login(`http://127.0.0.1:8974/callback?code=C0DE&state=${state}`))
  expect(taken.text).toBe('Got it. Finishing the Spotify login…')
  // …and asks about the ♡ again, since a login changes what's known.
  await until($, () => player(fake).status === 'playing' && likedKnown(fake))
  await settle($)

  expect(fake.toasts.some(t => t.startsWith('Logged in to Spotify.'))).toBe(true)
  expect(fake.held.account).toBe('in')
  const exchange = fake.urls.filter(u => u.startsWith('https://accounts.spotify.com/'))
  expect(exchange.length).toBe(1)
})
