// Where the refresh token is kept: the operating system's own store for secrets, never
// $.store as it is ($.store is plain JSON on disk).
//   macOS: the login Keychain, written through `security -i` on stdin.
//   Windows: encrypted for this Windows account with DPAPI (PowerShell's
//     ConvertFrom-SecureString). $.store keeps only that ciphertext, which no other
//     account or computer can decrypt.
//   Linux: the Secret Service keyring (GNOME Keyring, KWallet), through `secret-tool`.
// Where none of these works (a server with no keyring, say), the token stays in memory and
// the login lasts until the session ends.
import type { EngineInterface } from 'claude-code'

import { osOf } from '../platform/os'
import { powershell } from '../platform/powershell'

export type KeptIn = 'keychain' | 'windows' | 'keyring' | 'memory'

const SERVICE = 'claude-code-spotify'
const ACCOUNT = 'refresh-token'
const PROTECTED_KEY = 'protectedRefreshToken'
const TIMEOUT_MS = 10_000
// Spotify's tokens are URL-safe; anything else would break the quoted `security -i` line.
const TOKEN_SHAPE = /^[A-Za-z0-9._~+/=-]+$/
// DPAPI's output as ConvertFrom-SecureString writes it.
const PROTECTED_SHAPE = /^[0-9a-fA-F]+$/

// Standard input reaches a -EncodedCommand script as $input (PowerShell's documented way);
// [Console]::In is the fallback.
const READ_STDIN = [
  "$text = (@($input) -join '').Trim()",
  "if ($text -eq '') { $text = [Console]::In.ReadToEnd().Trim() }",
]

/** Encrypts standard input for this Windows account; exported for the system tests. */
export const PROTECT = [
  "$ErrorActionPreference = 'Stop'",
  ...READ_STDIN,
  '$plain = $text',
  'ConvertFrom-SecureString -SecureString (ConvertTo-SecureString -String $plain -AsPlainText -Force)',
].join('\n')

const UNPROTECT = [
  "$ErrorActionPreference = 'Stop'",
  ...READ_STDIN,
  '$secure = ConvertTo-SecureString -String $text',
  '$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)',
  'try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }',
].join('\n')

// Only when the system store refused it: newer than anything the store still holds.
let inMemory: string | null = null

function run($: EngineInterface, argv: string[], stdin?: string) {
  return $.process
    .run(argv, { timeoutMs: TIMEOUT_MS, ...(stdin === undefined ? {} : { stdin }) })
    .catch(() => null)
}

function tokenIn(ran: { exitCode: number; stdout: string } | null): string | null {
  const token = ran?.exitCode === 0 ? ran.stdout.trim() : ''

  return TOKEN_SHAPE.test(token) ? token : null
}

async function readStored($: EngineInterface): Promise<string | null> {
  const os = await osOf($)
  if (os === 'macos') {
    return tokenIn(await run($, ['security', 'find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w']))
  }
  if (os === 'windows') {
    const kept = await $.store.get(PROTECTED_KEY)
    if (typeof kept !== 'string' || !PROTECTED_SHAPE.test(kept)) return null

    return tokenIn(await run($, powershell(UNPROTECT), kept))
  }
  if (os === 'linux' || os === 'wsl') {
    return tokenIn(await run($, ['secret-tool', 'lookup', 'service', SERVICE, 'account', ACCOUNT]))
  }

  return null
}

async function saveStored($: EngineInterface, token: string): Promise<KeptIn | null> {
  const os = await osOf($)
  if (os === 'macos') {
    const ran = await run($, ['security', '-i'], `add-generic-password -U -s ${SERVICE} -a ${ACCOUNT} -w "${token}"\n`)
    return ran?.exitCode === 0 ? 'keychain' : null
  }
  if (os === 'windows') {
    const ran = await run($, powershell(PROTECT), token)
    const sealed = ran?.exitCode === 0 ? ran.stdout.trim() : ''
    if (!PROTECTED_SHAPE.test(sealed)) return null
    await $.store.set(PROTECTED_KEY, sealed)

    return 'windows'
  }
  if (os === 'linux' || os === 'wsl') {
    const label = '--label=Claude Code: Spotify login'
    const ran = await run($, ['secret-tool', 'store', label, 'service', SERVICE, 'account', ACCOUNT], token)
    return ran?.exitCode === 0 ? 'keyring' : null
  }

  return null
}

export async function readRefreshToken($: EngineInterface): Promise<string | null> {
  return inMemory ?? (await readStored($))
}

/** Keeps the token where this system allows; null when the token itself looks wrong. */
export async function saveRefreshToken($: EngineInterface, token: string): Promise<KeptIn | null> {
  if (!TOKEN_SHAPE.test(token)) return null
  const kept = await saveStored($, token)
  inMemory = kept === null ? token : null

  return kept ?? 'memory'
}

export async function deleteRefreshToken($: EngineInterface): Promise<void> {
  inMemory = null
  const os = await osOf($)
  if (os === 'macos') await run($, ['security', 'delete-generic-password', '-s', SERVICE, '-a', ACCOUNT])
  if (os === 'windows') await $.store.delete(PROTECTED_KEY).catch(() => undefined)
  if (os === 'linux' || os === 'wsl') await run($, ['secret-tool', 'clear', 'service', SERVICE, 'account', ACCOUNT])
}
