// Spotify login: Authorization Code with PKCE, as Spotify documents for apps without a
// backend (developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow).
// The access token (1 hour) stays in memory; the refresh token goes to the system's store
// for secrets (secrets.ts).
import type { EngineInterface } from 'claude-code'

import { openTarget } from '../platform/open'
import { getAccount, setAccount } from '../state'
import { REDIRECT_URI, waitForCallback } from './callback'
import { deleteRefreshToken, readRefreshToken, saveRefreshToken } from './secrets'
import type { KeptIn } from './secrets'
import { challengeFor, formEncode, randomToken } from './pkce'

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize'
const TOKEN_URL = 'https://accounts.spotify.com/api/token'
const CLIENT_ID_KEY = 'clientId'

/**
 * Library read/modify for the heart; playback and private playlists for playing and saving
 * /suggest-songs picks; reading playlists for /spotify-playlists.
 */
export const SCOPES = [
  'user-library-read',
  'user-library-modify',
  'user-read-playback-state',
  'user-modify-playback-state',
  'playlist-modify-private',
  'playlist-read-private',
]

// Spotify Client IDs are 32 hex characters; this only rules out pasted junk.
const CLIENT_ID_SHAPE = /^[A-Za-z0-9]{16,64}$/
// Refresh a minute early, so a call never goes out on a token about to lapse.
const EARLY_MS = 60_000

let access: { token: string; expiresAt: number } | null = null
// What Spotify says the current token may do; null until a token reply names it.
let granted: string[] | null = null
let refreshing: Promise<string | null> | null = null
// Where the last refresh token went: in memory alone, the login ends with the session.
let keptIn: KeptIn | null = null

export async function getClientId($: EngineInterface): Promise<string | null> {
  const id = await $.store.get(CLIENT_ID_KEY)
  return typeof id === 'string' && CLIENT_ID_SHAPE.test(id) ? id : null
}

export function isClientId(text: string): boolean {
  return CLIENT_ID_SHAPE.test(text)
}

export async function setClientId($: EngineInterface, id: string): Promise<void> {
  await $.store.set(CLIENT_ID_KEY, id)
}

export function authorizeUrl(clientId: string, challenge: string, state: string): string {
  return `${AUTHORIZE_URL}?${formEncode({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
    scope: SCOPES.join(' '),
  })}`
}

/** At session start: a refresh token kept from before means logged in. */
export async function restoreAccount($: EngineInterface): Promise<void> {
  const token = await readRefreshToken($)
  if (token !== null && (await getClientId($)) !== null) await setAccount($, 'in')
}

type TokenReply = {
  access_token?: unknown
  refresh_token?: unknown
  expires_in?: unknown
  scope?: unknown
  error?: unknown
}

async function postToken($: EngineInterface, fields: Record<string, string>) {
  const res = await $.http.fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formEncode(fields),
    timeoutMs: 15_000,
  })
  let reply: TokenReply = {}
  try {
    reply = JSON.parse(res.text) as TokenReply
  } catch {
    // Left empty: the status says what went wrong.
  }

  return { ok: res.ok, status: res.status, reply }
}

async function keep($: EngineInterface, reply: TokenReply): Promise<string | null> {
  if (typeof reply.access_token !== 'string') return null
  const seconds = typeof reply.expires_in === 'number' ? reply.expires_in : 3600
  access = { token: reply.access_token, expiresAt: Date.now() + seconds * 1000 - EARLY_MS }
  if (typeof reply.scope === 'string') granted = reply.scope.split(' ').filter(s => s !== '')
  // Spotify sends a new refresh token only sometimes; when it does, the old one stops working.
  if (typeof reply.refresh_token === 'string') keptIn = await saveRefreshToken($, reply.refresh_token)

  return access.token
}

export type LoginEnd = { isDone: boolean; text: string }

/**
 * Starts the browser login. Answers at once with the link (to show, for when no browser
 * opens) and with how the login ends, up to 5 minutes later, in words fit for a toast.
 */
export async function login(
  $: EngineInterface,
  clientId: string,
): Promise<{ url: string; ended: Promise<LoginEnd> }> {
  await setAccount($, 'waiting')
  const verifier = randomToken(64)
  const state = randomToken(16)
  const url = authorizeUrl(clientId, await challengeFor(verifier), state)
  const ended = finishLogin($, clientId, verifier, state, url).catch(async (err: unknown) => {
    await setAccount($, (await readRefreshToken($)) === null ? 'out' : 'in')
    return { isDone: false, text: `Spotify login didn't finish: ${String(err).slice(0, 120)}.` }
  })

  return { url, ended }
}

async function finishLogin(
  $: EngineInterface,
  clientId: string,
  verifier: string,
  state: string,
  url: string,
): Promise<LoginEnd> {
  const callback = await waitForCallback($, state, async () => {
    await openTarget($, url)
  })
  if ('failure' in callback) {
    await setAccount($, (await readRefreshToken($)) === null ? 'out' : 'in')
    return { isDone: false, text: `Spotify login didn't finish: ${callback.failure}.` }
  }

  const done = await postToken($, {
    grant_type: 'authorization_code',
    code: callback.code,
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
  }).catch(() => null)
  const token = done?.ok ? await keep($, done.reply) : null
  if (token === null || (await readRefreshToken($)) === null) {
    await setAccount($, 'out')
    const why =
      done === null
        ? 'no answer from Spotify'
        : token !== null
          ? "the login couldn't be read back from where this computer keeps it"
          : `Spotify answered ${done.status} ${String(done.reply.error ?? '')}`.trim()
    return { isDone: false, text: `Spotify login didn't finish: ${why}.` }
  }
  await setAccount($, 'in')
  const lasts =
    keptIn === 'memory'
      ? ' This login lasts until the session ends: no keyring was found to keep it (on Linux, install secret-tool and a keyring).'
      : ''

  return {
    isDone: true,
    text: `Logged in to Spotify. ♡ in the bar saves songs to your Liked Songs, and /spotify-playlists lists your playlists.${lasts}`,
  }
}

export async function logout($: EngineInterface): Promise<void> {
  access = null
  granted = null
  await deleteRefreshToken($)
  await setAccount($, 'out')
}

async function refresh($: EngineInterface): Promise<string | null> {
  const clientId = await getClientId($)
  const token = await readRefreshToken($)
  if (clientId === null || token === null) return null
  const done = await postToken($, {
    grant_type: 'refresh_token',
    refresh_token: token,
    client_id: clientId,
  }).catch(() => null)
  if (done === null) return null
  if (!done.ok) {
    // invalid_grant: the refresh token expired (6 months after login) or access was removed.
    if (done.reply.error === 'invalid_grant') {
      await logout($)
      void $.ui.toast('Your Spotify login has expired. Run /spotify-login to log in again.')
    }
    return null
  }

  return keep($, done.reply)
}

/** A current access token, refreshed when due (or when `isForced`), or null when logged out. */
export async function accessToken($: EngineInterface, isForced = false): Promise<string | null> {
  if ((await getAccount($)) === 'out') return null
  if (!isForced && access !== null && Date.now() < access.expiresAt) return access.token
  // One refresh at a time: two callers at once share it.
  refreshing ??= refresh($).finally(() => {
    refreshing = null
  })

  return refreshing
}

/**
 * Whether Spotify says the login lacks `scope`, as a login from before the mod asked for it
 * does. False when logged out or when Spotify doesn't say: the call itself then tells.
 */
export async function isMissingScope($: EngineInterface, scope: string): Promise<boolean> {
  if ((await accessToken($)) === null) return false

  return granted !== null && !granted.includes(scope)
}
