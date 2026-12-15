// One way to call the Web API: the token, one retry after a refresh, and errors in words.
import type { EngineInterface } from 'claude-code'

import { accessToken } from './auth'
import { formEncode } from './pkce'

const API = 'https://api.spotify.com/v1'

export type ApiResult = { ok: true; body: unknown } | { ok: false; status: number; problem: string }

function problemFor(status: number): string {
  if (status === 0) return 'not logged in to Spotify (run /spotify-login)'
  if (status === 401) return 'Spotify login was refused (run /spotify-login)'
  if (status === 403) return 'Spotify refused it (403): is this account added to the app in the Spotify dashboard?'
  if (status === 429) return 'Spotify is rate-limiting requests; try again in a minute'

  return `Spotify answered ${status}`
}

export async function spotifyApi(
  $: EngineInterface,
  method: 'GET' | 'PUT' | 'POST' | 'DELETE',
  path: string,
  query: Record<string, string> = {},
  body?: unknown,
): Promise<ApiResult> {
  const qs = formEncode(query)
  const url = `${API}${path}${qs === '' ? '' : `?${qs}`}`
  for (const isRetry of [false, true]) {
    const token = await accessToken($, isRetry)
    if (token === null) return { ok: false, status: 0, problem: problemFor(0) }
    const res = await $.http
      .fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        timeoutMs: 15_000,
      })
      .catch(() => null)
    if (res === null) return { ok: false, status: -1, problem: "couldn't reach Spotify" }
    if (res.status === 401 && !isRetry) continue
    if (!res.ok) return { ok: false, status: res.status, problem: problemFor(res.status) }
    let parsed: unknown = null
    try {
      parsed = res.text === '' ? null : JSON.parse(res.text)
    } catch {
      parsed = res.text
    }
    return { ok: true, body: parsed }
  }

  return { ok: false, status: 401, problem: problemFor(401) }
}
