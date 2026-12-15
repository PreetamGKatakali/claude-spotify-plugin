// PKCE (RFC 7636) for Spotify's Authorization Code flow: no client secret, so nothing in
// the mod needs keeping hidden but the tokens themselves.
//
// The runtime has Web Crypto; its types are DOM types, which the mod's tsconfig leaves out.
type WebCrypto = {
  getRandomValues<T extends Uint8Array>(array: T): T
  subtle: { digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer> }
}
const webCrypto = (globalThis as unknown as { crypto: WebCrypto }).crypto

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

/** Base64url without padding, as PKCE and OAuth state want it. */
export function base64Url(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0
    const b = bytes[i + 1] ?? 0
    const c = bytes[i + 2] ?? 0
    const n = (a << 16) | (b << 8) | c
    const chars = [(n >> 18) & 63, (n >> 12) & 63, (n >> 6) & 63, n & 63]
    const kept = i + 2 < bytes.length ? 4 : i + 1 < bytes.length ? 3 : 2
    for (const k of chars.slice(0, kept)) out += ALPHABET[k]
  }

  return out
}

export function randomToken(byteCount: number): string {
  return base64Url(webCrypto.getRandomValues(new Uint8Array(byteCount)))
}

export async function challengeFor(verifier: string): Promise<string> {
  // The verifier is ASCII by construction, so its bytes are its char codes.
  const bytes = Uint8Array.from(verifier, ch => ch.charCodeAt(0))

  return base64Url(new Uint8Array(await webCrypto.subtle.digest('SHA-256', bytes)))
}

/** `a=1&b=2`, each part URL-encoded. */
export function formEncode(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&')
}
