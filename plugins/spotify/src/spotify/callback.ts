// Catches Spotify's redirect after the browser login. A mod cannot listen on a port itself,
// so a small helper serves http://127.0.0.1:<port>/callback once, then exits: a few lines of
// Python 3 (standard library only) on macOS and Linux, PowerShell on Windows. Where the
// helper can't run, or the browser can't reach it, the person pastes the address the browser
// landed on instead (/spotify-login <address>): it carries the same code.
import type { EngineInterface, HookStream, ProcessSpawnChunk, ProcessSpawnResult } from 'claude-code'

import { osOf } from '../platform/os'
import type { Os } from '../platform/os'
import { powershell } from '../platform/powershell'

export const CALLBACK_PORT = 8974
export const REDIRECT_URI = `http://127.0.0.1:${CALLBACK_PORT}/callback`
const WAIT_SECONDS = 300

const PYTHON = String.raw`
import sys, json, time, urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer
port, state, wait = int(sys.argv[1]), sys.argv[2], int(sys.argv[3])
found = {}
PAGE = ('<!doctype html><meta charset="utf-8"><title>Claude Code - Spotify</title>'
  '<body style="margin:0;height:100vh;display:grid;place-items:center;background:#121212;'
  'color:#fff;font-family:-apple-system,system-ui,sans-serif"><div style="text-align:center">'
  '<div style="font-size:44px;color:#1ed760">{icon}</div><h2>{title}</h2>'
  '<p style="color:#b3b3b3">{line}</p></div>')
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path != '/callback':
            self.send_response(404); self.end_headers(); return
        query = dict(urllib.parse.parse_qsl(url.query))
        if query.get('state') != state:
            self.page(400, 'x', 'This login link is out of date', 'Run /spotify-login in Claude Code again.'); return
        found.update(query)
        if 'code' in query:
            self.page(200, '♫', 'Connected to Claude Code', 'You can close this tab and go back to your terminal.')
        else:
            self.page(200, 'x', 'Spotify login cancelled', 'Run /spotify-login in Claude Code to try again.')
    def page(self, status, icon, title, line):
        body = PAGE.format(icon=icon, title=title, line=line).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Connection', 'close')
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *args):
        pass
server = HTTPServer(('127.0.0.1', port), Handler)
server.timeout = 1
print('READY', flush=True)
deadline = time.time() + wait
while not found and time.time() < deadline:
    server.handle_request()
print('RESULT ' + json.dumps(found or {'error': 'timeout'}), flush=True)
`

/** The same helper in Windows PowerShell 5.1, on a plain TCP socket (no admin rights needed). */
function windowsHelper(state: string): string {
  return String.raw`
$ErrorActionPreference = 'Stop'
$state = '${state}'
$deadline = (Get-Date).AddSeconds(${WAIT_SECONDS})
$page = '<!doctype html><meta charset="utf-8"><title>Claude Code - Spotify</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#121212;color:#fff;font-family:system-ui,sans-serif"><div style="text-align:center"><div style="font-size:44px;color:#1ed760">{0}</div><h2>{1}</h2><p style="color:#b3b3b3">{2}</p></div>'
$crlf = [string][char]13 + [char]10
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, ${CALLBACK_PORT})
try { $listener.Start() } catch { [Console]::Error.WriteLine('Address already in use'); exit 3 }
[Console]::Out.WriteLine('READY')
$found = $null
while ($null -eq $found -and (Get-Date) -lt $deadline) {
  if (-not $listener.Pending()) { Start-Sleep -Milliseconds 200; continue }
  $client = $listener.AcceptTcpClient()
  try {
    $client.ReceiveTimeout = 3000
    $stream = $client.GetStream()
    $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII)
    $first = $reader.ReadLine()
    do { $header = $reader.ReadLine() } while (-not [string]::IsNullOrEmpty($header))
    $status = '404 Not Found'
    $body = ''
    if ($first -match '^GET /callback\?(\S*) HTTP/') {
      $query = @{}
      foreach ($pair in ($Matches[1] -split '&')) {
        $kv = $pair -split '=', 2
        $value = ''
        if ($kv.Count -gt 1) { $value = [Uri]::UnescapeDataString($kv[1].Replace('+', ' ')) }
        $query[[Uri]::UnescapeDataString($kv[0])] = $value
      }
      if ($query['state'] -ne $state) {
        $status = '400 Bad Request'
        $body = $page -f 'x', 'This login link is out of date', 'Run /spotify-login in Claude Code again.'
      } elseif ($query.ContainsKey('code')) {
        $status = '200 OK'
        $found = @{ code = $query['code'] }
        $body = $page -f '&#9835;', 'Connected to Claude Code', 'You can close this tab and go back to your terminal.'
      } else {
        $status = '200 OK'
        $found = @{ error = [string]$query['error'] }
        $body = $page -f 'x', 'Spotify login cancelled', 'Run /spotify-login in Claude Code to try again.'
      }
    }
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
    $head = [System.Text.Encoding]::ASCII.GetBytes('HTTP/1.1 ' + $status + $crlf + 'Content-Type: text/html; charset=utf-8' + $crlf + 'Content-Length: ' + $bytes.Length + $crlf + 'Connection: close' + $crlf + $crlf)
    $stream.Write($head, 0, $head.Length)
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Flush()
  } catch {
  } finally {
    $client.Close()
  }
}
$listener.Stop()
if ($null -eq $found) { $found = @{ error = 'timeout' } }
[Console]::Out.WriteLine('RESULT ' + (ConvertTo-Json $found -Compress))
`
}

/** The helper's command line on this system. */
export function helperFor(os: Os, state: string): string[] {
  return os === 'windows'
    ? powershell(windowsHelper(state))
    : ['python3', '-c', PYTHON, String(CALLBACK_PORT), state, String(WAIT_SECONDS)]
}

export type Callback = { code: string } | { failure: string }
/** `down`: the helper couldn't run at all, so the pasted address is the only way back. */
type Heard = Callback | { down: string }

/** The query of an address on the redirect URI; null for any other address. */
export function queryOf(address: string): Record<string, string> | null {
  const text = address.trim().replace(/#.*$/, '')
  if (!text.startsWith(`${REDIRECT_URI}?`)) return null
  const query: Record<string, string> = {}
  for (const pair of text.slice(REDIRECT_URI.length + 1).split('&')) {
    const at = pair.indexOf('=')
    const [key, value] = at < 0 ? [pair, ''] : [pair.slice(0, at), pair.slice(at + 1)]
    try {
      query[decodeURIComponent(key.replace(/\+/g, ' '))] = decodeURIComponent(value.replace(/\+/g, ' '))
    } catch {
      return null
    }
  }

  return query
}

function resultOf(found: { code?: unknown; error?: unknown }): Callback {
  if (typeof found.code === 'string' && found.code !== '') return { code: found.code }
  if (found.error === 'timeout') return { failure: 'no answer from the browser within 5 minutes' }
  if (found.error === 'access_denied') return { failure: 'you cancelled the login on Spotify' }

  return { failure: `Spotify answered "${String(found.error ?? 'no code')}"` }
}

// The login waiting now, if any: a pasted address goes to it.
let waiting: { state: string; give: (heard: Callback) => void } | null = null

/** Whether a login in this module is waiting (one from before a reload is not). */
export function isWaiting(): boolean {
  return waiting !== null
}

/** Hands an address pasted with /spotify-login to the waiting login; says why not, if not. */
export function takeAddress(address: string): { isTaken: true } | { problem: string } {
  if (waiting === null) return { problem: 'No Spotify login is waiting for an address. Run /spotify-login first.' }
  const query = queryOf(address)
  if (query === null) {
    return { problem: `That isn't the address Spotify sends you back to. It starts with ${REDIRECT_URI}?` }
  }
  if (query.state !== waiting.state) {
    return { problem: 'That address is from an older login. Copy the address from the latest one.' }
  }
  waiting.give(resultOf(query))

  return { isTaken: true }
}

function lastLine(text: string): string {
  return text.trim().split('\n').pop()?.slice(0, 120) || 'no output'
}

type Helper = HookStream<ProcessSpawnChunk, ProcessSpawnResult>

async function listen(child: Helper, program: string, open: () => Promise<void>): Promise<Heard> {
  let out = ''
  let err = ''
  let isReady = false
  try {
    for await (const piece of child) {
      if (piece.stream === 'stderr') {
        err += piece.text
        continue
      }
      // Whole lines only (PowerShell ends them with \r\n), as a line can come in pieces.
      out += piece.text.replace(/\r/g, '')
      const lines = out.split('\n').slice(0, -1)
      if (!isReady && lines.includes('READY')) {
        isReady = true
        await open()
      }
      const result = lines.find(line => line.startsWith('RESULT '))
      if (result !== undefined) return readResult(result.slice('RESULT '.length))
    }
  } catch (error) {
    const text = String(error)
    return { down: /ENOENT|not found/i.test(text) ? `${program} isn't installed` : text.slice(0, 120) }
  }
  if (!isReady) {
    return { down: err.includes('Address already in use') ? `port ${CALLBACK_PORT} is in use` : lastLine(err) }
  }

  return { failure: `the login helper stopped: ${lastLine(err)}` }
}

function after<T>($: EngineInterface, ms: number, value: T): Promise<T> {
  return new Promise(resolve => {
    $.clock.after(ms, () => resolve(value))
  })
}

/**
 * Starts the helper, calls `onReady` once it listens (open the browser then, not before),
 * and resolves with the code Spotify sent back, by the helper or a pasted address, or why
 * there is none.
 */
export async function waitForCallback(
  $: EngineInterface,
  state: string,
  onReady: () => Promise<void>,
): Promise<Callback> {
  let give: (heard: Callback) => void = () => undefined
  const pasted = new Promise<Callback>(resolve => {
    give = resolve
  })
  waiting = { state, give }
  let isOpened = false
  const open = async () => {
    if (isOpened) return
    isOpened = true
    await onReady()
  }
  const argv = helperFor(await osOf($), state)
  const child = $.process.spawn({ argv })
  try {
    const heard = await Promise.race([listen(child, argv[0] ?? 'the helper', open), pasted])
    if (!('down' in heard)) return heard
    // No helper: the login still works in the browser, and ends at an address to paste.
    await open()
    void $.ui.toast(
      `The login helper couldn't start (${heard.down}). Approve in the browser, then copy the address it lands on and run /spotify-login <address>.`,
    )
    const late = { failure: 'no address pasted within 5 minutes' }

    return await Promise.race([pasted, after($, WAIT_SECONDS * 1000, late)])
  } finally {
    waiting = null
    // Ends the helper if it still runs (a pasted address won).
    void (child as AsyncGenerator<unknown, unknown>).return(undefined).catch(() => undefined)
  }
}

function readResult(json: string): Callback {
  let found: { code?: unknown; error?: unknown }
  try {
    found = JSON.parse(json) as { code?: unknown; error?: unknown }
  } catch {
    return { failure: 'the login helper answered something unreadable' }
  }

  return resultOf(found)
}
