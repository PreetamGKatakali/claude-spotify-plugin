// Catches Spotify's redirect after the browser login. A mod cannot listen on a port itself,
// so a few lines of Python (standard library only; macOS has python3 with the Command Line
// Tools, which git needs too) serve http://127.0.0.1:<port>/callback once, then exit.
import type { EngineInterface } from 'claude-code'

export const CALLBACK_PORT = 8974
export const REDIRECT_URI = `http://127.0.0.1:${CALLBACK_PORT}/callback`
const WAIT_SECONDS = 300

const SERVER = String.raw`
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

export type Callback = { code: string } | { failure: string }

/**
 * Starts the one-shot server, calls `onReady` once it listens (open the browser then, not
 * before), and resolves with the code Spotify sent back, or why there is none.
 */
export async function waitForCallback(
  $: EngineInterface,
  state: string,
  onReady: () => Promise<void>,
): Promise<Callback> {
  let stdout = ''
  let stderr = ''
  let isReady = false
  try {
    const child = $.process.spawn({
      argv: ['python3', '-c', SERVER, String(CALLBACK_PORT), state, String(WAIT_SECONDS)],
    })
    for await (const piece of child) {
      if (piece.stream === 'stderr') {
        stderr += piece.text
        continue
      }
      stdout += piece.text
      if (!isReady && stdout.includes('READY\n')) {
        isReady = true
        await onReady()
      }
      const line = stdout.split('\n').find(l => l.startsWith('RESULT '))
      if (line !== undefined) return readResult(line.slice('RESULT '.length))
    }
  } catch (err) {
    return { failure: `couldn't start the login helper (python3): ${String(err).slice(0, 120)}` }
  }
  if (stderr.includes('Address already in use')) {
    return { failure: `port ${CALLBACK_PORT} is in use; is another /spotify-login still open?` }
  }

  return { failure: `the login helper stopped: ${stderr.trim().split('\n').pop() ?? 'no output'}` }
}

function readResult(json: string): Callback {
  let found: { code?: unknown; error?: unknown }
  try {
    found = JSON.parse(json) as { code?: unknown; error?: unknown }
  } catch {
    return { failure: 'the login helper answered something unreadable' }
  }
  if (typeof found.code === 'string' && found.code !== '') return { code: found.code }
  if (found.error === 'timeout') return { failure: 'no answer from the browser within 5 minutes' }
  if (found.error === 'access_denied') return { failure: 'you cancelled the login on Spotify' }

  return { failure: `Spotify answered "${String(found.error ?? 'no code')}"` }
}
