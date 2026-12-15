import { expect, test } from 'claude-code/testing'

import { authorizeUrl, isClientId, SCOPES } from '../src/spotify/auth'
import { REDIRECT_URI } from '../src/spotify/callback'
import { isLikeable } from '../src/spotify/library'
import { base64Url, challengeFor, randomToken } from '../src/spotify/pkce'

test('the PKCE challenge matches RFC 7636 appendix B', async () => {
  expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  )
})

test('base64url has no padding and no + or /', async () => {
  expect(base64Url(Uint8Array.from([251, 255]))).toBe('-_8')
  expect(base64Url(Uint8Array.from([1, 2, 3]))).toBe('AQID')
  expect(base64Url(Uint8Array.from([1]))).toBe('AQ')
})

test('a 64-byte verifier is within PKCE length and alphabet', async () => {
  const verifier = randomToken(64)
  expect(verifier.length).toBe(86)
  expect(/^[A-Za-z0-9_-]+$/.test(verifier)).toBe(true)
  expect(randomToken(64)).not.toBe(verifier)
})

test('the authorize URL carries the loopback redirect, S256 and every scope', async () => {
  const url = authorizeUrl('abc123abc123abc123abc123abc123ab', 'CHAL', 'STATE')
  expect(url.startsWith('https://accounts.spotify.com/authorize?')).toBe(true)
  expect(url).toContain(`redirect_uri=${encodeURIComponent(REDIRECT_URI)}`)
  expect(url).toContain('code_challenge_method=S256')
  expect(url).toContain('code_challenge=CHAL')
  expect(url).toContain('state=STATE')
  expect(url).toContain(`scope=${encodeURIComponent(SCOPES.join(' '))}`)
  expect(REDIRECT_URI).toBe('http://127.0.0.1:8974/callback')
})

test('client IDs and likeable URIs', async () => {
  expect(isClientId('0123456789abcdef0123456789abcdef')).toBe(true)
  expect(isClientId('https://developer.spotify.com')).toBe(false)
  expect(isLikeable('spotify:track:44LaY2y6wRRlSRjsqbKnuU')).toBe(true)
  expect(isLikeable('spotify:local:Artist:Album:Song:200')).toBe(false)
  expect(isLikeable('spotify:episode:abc')).toBe(false)
})
