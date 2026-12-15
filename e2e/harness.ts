// System tests: the plugin's own code for each operating system, run against that system's
// real programs (python3 or PowerShell, the Keychain, DPAPI or secret-tool, playerctl,
// osascript). The browser is played by this script, which sends the requests a browser
// sends at the end of a Spotify login. Nothing here talks to Spotify.
//
//   E2E_SETUP=local      this Mac, as its owner uses it: the saved login is never touched
//   E2E_SETUP=ci         a throwaway machine (GitHub Actions), any system
//   E2E_SETUP=bare       Linux with none of the optional programs (no python3, playerctl,
//                        secret-tool)
//   E2E_SETUP=full       Linux with python3, playerctl, a keyring and the MPRIS stand-in
import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { createServer } from 'node:net'

import { readAppleScript } from '../plugins/spotify/src/player/applescript'
import { readPlayerctl, sendPlayerctl } from '../plugins/spotify/src/player/playerctl'
import { forgetOs } from '../plugins/spotify/src/platform/os'
import { powershell } from '../plugins/spotify/src/platform/powershell'
import { REDIRECT_URI, takeAddress, waitForCallback } from '../plugins/spotify/src/spotify/callback'
import { deleteRefreshToken, PROTECT, readRefreshToken, saveRefreshToken } from '../plugins/spotify/src/spotify/secrets'
import { readMarket } from '../plugins/spotify/src/spotify/search'
import { realSystem } from './system'
import type { Os } from './system'

const os: Os = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : 'linux'
const setup = process.env.E2E_SETUP ?? 'local'
const onGitHub = process.env.GITHUB_ACTIONS === 'true'
const failures: string[] = []

function report(word: 'PASS' | 'FAIL' | 'SKIP', name: string, note: string): void {
  console.log(`${word} ${name}${note === '' ? '' : ` — ${note}`}`)
  if (onGitHub && word !== 'SKIP') {
    const text = `${name}${note === '' ? '' : ` — ${note}`}`.replace(/\r?\n/g, ' ')
    console.log(`::${word === 'PASS' ? 'notice' : 'error'} title=${word} on ${os}::${text}`)
  }
}

async function check(name: string, body: () => Promise<string | void>): Promise<void> {
  forgetOs()
  try {
    report('PASS', name, (await body()) ?? '')
  } catch (err) {
    failures.push(name)
    report('FAIL', name, err instanceof Error ? err.message : String(err))
  }
}

function skip(name: string, why: string): void {
  report('SKIP', name, why)
}

function expect(isTrue: boolean, what: string): void {
  if (!isTrue) throw new Error(what)
}

/** One GET as a browser sends it, on a connection of its own. */
function get(url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(url, { agent: false, headers: { Connection: 'close' } }, res => {
      let body = ''
      res.on('data', (d: Buffer) => (body += d.toString()))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
    })
    req.on('error', reject)
    req.setTimeout(10_000, () => req.destroy(new Error(`no answer from ${url}`)))
    req.end()
  })
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

type Ran = { exitCode: number; stdout: string; stderr: string }

/** A program run through the test `$`, as the plugin runs it. */
function runOn($: unknown, argv: string[], stdin?: string): Promise<Ran> {
  return ($ as { process: { run: (a: string[], i: { stdin?: string }) => Promise<Ran> } }).process.run(argv, { stdin })
}

async function loginHelper(): Promise<void> {
  if (setup === 'bare') {
    skip('login helper catches the redirect', 'no python3 here, by design')
    return
  }
  await check('login helper catches the redirect, and answers an old link and a stray request', async () => {
    const { $ } = realSystem(os)
    const state = 'St4te_-x9'
    const seen: { status: number; body: string }[] = []
    const got = await waitForCallback($, state, async () => {
      seen.push(await get(`${REDIRECT_URI}?code=old&state=older`))
      seen.push(await get('http://127.0.0.1:8974/favicon.ico'))
      seen.push(await get(`${REDIRECT_URI}?code=AQB.c0de_-x%2F9&state=${state}`))
    })
    expect(JSON.stringify(got) === JSON.stringify({ code: 'AQB.c0de_-x/9' }), `result ${JSON.stringify(got)}`)
    expect(seen[0]?.status === 400 && seen[0].body.includes('out of date'), `old link: ${seen[0]?.status}`)
    expect(seen[1]?.status === 404, `stray request: ${seen[1]?.status}`)
    expect(seen[2]?.status === 200 && seen[2].body.includes('Connected to Claude Code'), `redirect: ${seen[2]?.status}`)

    return 'old link 400, stray 404, redirect 200 with the code'
  })
  await check('login helper reports a login cancelled on Spotify', async () => {
    const { $ } = realSystem(os)
    const state = 'cancelState'
    const got = await waitForCallback($, state, async () => {
      await get(`${REDIRECT_URI}?error=access_denied&state=${state}`)
    })
    expect(JSON.stringify(got) === JSON.stringify({ failure: 'you cancelled the login on Spotify' }), JSON.stringify(got))
  })
}

async function pastedAddress(): Promise<void> {
  const why = setup === 'bare' ? 'python3 missing' : `port ${8974} already taken`
  await check(`a pasted address finishes the login when the helper can't run (${why})`, async () => {
    const { $, toasts } = realSystem(os)
    // Elsewhere the helper is there, so something else holds its port first.
    const blocker = createServer()
    if (setup !== 'bare') await new Promise<void>(resolve => blocker.listen(8974, '127.0.0.1', resolve))
    try {
      const state = 'pasteState'
      let isOpened = false
      setTimeout(() => {
        takeAddress(`${REDIRECT_URI}?code=older&state=wrong`)
        takeAddress(`  ${REDIRECT_URI}?code=P4sted&state=${state}#_=_ `)
      }, 1500)
      const got = await waitForCallback($, state, async () => {
        isOpened = true
      })
      expect(JSON.stringify(got) === JSON.stringify({ code: 'P4sted' }), JSON.stringify(got))
      expect(isOpened, 'the browser was not opened')
      expect(toasts.some(t => t.includes('/spotify-login <address>')), `toasts: ${JSON.stringify(toasts)}`)

      return toasts[0]?.replace(/ Approve.*$/, '') ?? ''
    } finally {
      blocker.close()
    }
  })
}

async function secrets(): Promise<void> {
  if (os === 'macos' && setup === 'local') {
    await check('your saved Spotify login is still in the Keychain (not read, not changed)', async () => {
      const { $ } = realSystem(os)
      const ran = await (
        $ as unknown as { process: { run: (a: string[]) => Promise<{ exitCode: number }> } }
      ).process.run(['security', 'find-generic-password', '-s', 'claude-code-spotify', '-a', 'refresh-token'])
      return ran.exitCode === 0 ? 'found' : 'no saved login on this Mac (nothing to check)'
    })
    skip('token saved, read and removed', 'would replace your own Spotify login; run on GitHub instead')
    return
  }
  await check('token is saved, read back and removed in this system’s store', async () => {
    const { $, store } = realSystem(os)
    const token = 'AQD-e2e_Test.token~1'
    const kept = await saveRefreshToken($, token)
    const expected = os === 'macos' ? 'keychain' : os === 'windows' ? 'windows' : setup === 'bare' ? 'memory' : 'keyring'
    if (kept !== expected && os === 'windows') {
      // Why DPAPI refused, in PowerShell's own words (a test token, nothing secret).
      const ran = await runOn($, powershell(PROTECT), token)
      throw new Error(`kept in ${kept}: exit ${ran.exitCode}, ${ran.stdout.trim().length} chars out, stderr ${JSON.stringify(ran.stderr.slice(0, 400))}`)
    }
    expect(kept === expected, `kept in ${kept}, expected ${expected}`)
    expect((await readRefreshToken($)) === token, 'read back a different token')
    if (os === 'windows') {
      const sealed = store.get('protectedRefreshToken')
      expect(typeof sealed === 'string' && /^[0-9a-f]+$/i.test(sealed) && !sealed.includes(token), 'store holds no ciphertext')
    }
    await deleteRefreshToken($)
    expect((await readRefreshToken($)) === null, 'still there after removing it')

    return `kept in ${kept}`
  })
}

async function market(): Promise<void> {
  await check('the region for search comes from this system’s settings', async () => {
    const { $ } = realSystem(os)
    const found = await readMarket($)
    if (os === 'linux') expect(found === 'IN', `LANG=${process.env.LANG} gave ${found}`)
    else expect(found === null || /^[A-Z]{2}$/.test(found), `gave ${found}`)

    return `market ${found ?? 'none'}`
  })
}

async function windowsOnly(): Promise<void> {
  if (os !== 'windows') return
  await check('PowerShell receives standard input', async () => {
    const { $ } = realSystem(os)
    const ran = await runOn($, powershell("Write-Output ('got ' + (@($input) -join '').Length)"), 'abc')
    expect(ran.stdout.trim() === 'got 3', `got ${JSON.stringify(ran.stdout)} ${JSON.stringify(ran.stderr.slice(0, 200))}`)
  })
  await check('PowerShell runs an encoded script with non-ASCII text intact', async () => {
    const { $ } = realSystem(os)
    const ran = await (
      $ as unknown as { process: { run: (a: string[]) => Promise<{ exitCode: number; stdout: string }> } }
    ).process.run(powershell("Write-Output ('ok ' + [int][char]'♫' + ' ' + [int][char]'é')"))
    expect(ran.exitCode === 0 && ran.stdout.trim() === 'ok 9835 233', `got ${JSON.stringify(ran.stdout)}`)
  })
}

async function linuxPlayer(): Promise<void> {
  if (os !== 'linux') return
  const { $ } = realSystem(os)
  if (setup === 'bare') {
    await check('without playerctl, the bar falls back to the Web API', async () => {
      expect((await readPlayerctl($)) === 'missing', 'playerctl seemed to run')
    })
    return
  }
  await check('playerctl with no Spotify running reads as closed', async () => {
    const read = await readPlayerctl($)
    expect(read !== 'missing' && read.status === 'closed', JSON.stringify(read))
  })
  const stub = spawn('python3', [new URL('../mpris-spotify.py', import.meta.url).pathname], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    await new Promise<void>((resolve, reject) => {
      stub.stdout.on('data', (d: Buffer) => d.toString().includes('MPRIS READY') && resolve())
      stub.on('exit', code => reject(new Error(`MPRIS stand-in exited ${code}`)))
    })
    await check('playerctl reads a playing track and its time', async () => {
      const read = await readPlayerctl($)
      expect(read !== 'missing', 'missing')
      if (read === 'missing') return
      // playerctl counts a playing track's time on from when it asked, so allow a moment over.
      expect(read.position >= 61.5 && read.position < 62.5, `position: ${read.position}`)
      const want = { status: 'playing', title: 'Night Drive', artist: 'The Static Hours', album: 'Late', uri: 'spotify:track:abc123', duration: 271 }
      for (const [key, value] of Object.entries(want)) {
        expect((read as Record<string, unknown>)[key] === value, `${key}: ${JSON.stringify((read as Record<string, unknown>)[key])}`)
      }
      return `${read.title} · ${read.artist} at ${read.position}s of ${read.duration}s`
    })
    await check('the bar controls go through playerctl: pause, next, previous', async () => {
      const steps: string[] = []
      for (const verb of ['playpause', 'next track', 'previous track'] as const) {
        const problem = await sendPlayerctl($, verb)
        expect(problem === null, `${verb}: ${problem}`)
        await wait(300)
        const read = await readPlayerctl($)
        if (read !== 'missing') steps.push(`${read.status} ${read.title}`)
      }
      expect(JSON.stringify(steps) === JSON.stringify(['paused Night Drive', 'paused Second Song', 'paused Night Drive']), JSON.stringify(steps))

      return steps.join(' → ')
    })
  } finally {
    stub.kill()
  }
}

async function macPlayer(): Promise<void> {
  if (os !== 'macos') return
  await check('AppleScript reads the Spotify app (or says why not)', async () => {
    const { $ } = realSystem(os)
    const read = await readAppleScript($)
    expect(['playing', 'paused', 'stopped', 'closed', 'denied', 'error'].includes(read.status), read.status)
    // The song itself is left out of the report.
    return read.status === 'error' ? `error: ${read.error}` : `status ${read.status}`
  })
}

console.log(`System tests on ${os} (${setup}), Node ${process.version}`)
await loginHelper()
await pastedAddress()
await secrets()
await market()
await windowsOnly()
await linuxPlayer()
await macPlayer()
console.log(failures.length === 0 ? 'All passed.' : `${failures.length} failed: ${failures.join('; ')}`)
process.exit(failures.length === 0 ? 0 : 1)
