// The refresh token lives in the macOS login Keychain, never in $.store (plain JSON on disk).
// It is written through `security -i` on stdin, so it never shows in a process list.
import type { EngineInterface } from 'claude-code'

const SERVICE = 'claude-code-spotify'
const ACCOUNT = 'refresh-token'
// Spotify's tokens are URL-safe; anything else would break the quoted `security -i` line.
const TOKEN_SHAPE = /^[A-Za-z0-9._~+/=-]+$/

export async function readRefreshToken($: EngineInterface): Promise<string | null> {
  const ran = await $.process
    .run(['security', 'find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w'], {
      timeoutMs: 5000,
    })
    .catch(() => null)
  const token = ran?.exitCode === 0 ? ran.stdout.trim() : ''

  return TOKEN_SHAPE.test(token) ? token : null
}

export async function saveRefreshToken($: EngineInterface, token: string): Promise<boolean> {
  if (!TOKEN_SHAPE.test(token)) return false
  const ran = await $.process
    .run(['security', '-i'], {
      stdin: `add-generic-password -U -s ${SERVICE} -a ${ACCOUNT} -w "${token}"\n`,
      timeoutMs: 5000,
    })
    .catch(() => null)

  return ran?.exitCode === 0
}

export async function deleteRefreshToken($: EngineInterface): Promise<void> {
  await $.process
    .run(['security', 'delete-generic-password', '-s', SERVICE, '-a', ACCOUNT], {
      timeoutMs: 5000,
    })
    .catch(() => undefined)
}
