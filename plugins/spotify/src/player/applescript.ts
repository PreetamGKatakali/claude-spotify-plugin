// Everything that talks to the Spotify desktop app goes through here, by AppleScript.
// No login and no Web API: Spotify's own scripting dictionary (Spotify.app/Contents/Resources/Spotify.sdef).
import type { EngineInterface } from 'claude-code'

import type { Player } from '../../types'
import { IDLE } from '../state'

export type Verb = 'previous track' | 'playpause' | 'next track'

export const AUTOMATION_SETTINGS_URL =
  'x-apple.systempreferences:com.apple.preference.security?Privacy_Automation'

const TIMEOUT_MS = 5000

// The `is running` check needs no Apple event, so reading never launches Spotify.
// (`pState`, not `st`: AppleScript reserves `st` for ordinals.)
const READ_SCRIPT = [
  'if application "Spotify" is running then',
  '  tell application "Spotify"',
  '    set pState to player state as string',
  '    if pState is "stopped" then return "stopped"',
  '    set t to current track',
  '    return pState & tab & (name of t) & tab & (artist of t) & tab & (album of t) & tab & (player position as string) & tab & ((duration of t) as string) & tab & (id of t)',
  '  end tell',
  'else',
  '  return "closed"',
  'end if',
].join('\n')

/** Turns READ_SCRIPT's output into a Player. */
export function parseRead(out: string): Player {
  const text = out.trim()
  if (text === 'closed' || text === 'stopped') {
    return { ...IDLE, status: text }
  }
  const [state = '', title = '', artist = '', album = '', pos = '0', dur = '0', uri = ''] =
    text.split('\t')

  return {
    status: state === 'playing' ? 'playing' : 'paused',
    title,
    artist,
    album,
    uri,
    // Some locales print the position with a decimal comma.
    position: Number(pos.replace(',', '.')) || 0,
    // Spotify reports the duration in milliseconds.
    duration: (Number(dur) || 0) / 1000,
    error: '',
  }
}

export async function readPlayer($: EngineInterface): Promise<Player> {
  try {
    const ran = await $.process.run(['osascript', '-e', READ_SCRIPT], { timeoutMs: TIMEOUT_MS })
    if (ran.exitCode === 0) return parseRead(ran.stdout)
    // -1743: macOS has not allowed this terminal app to control Spotify.
    if (ran.stderr.includes('-1743')) return { ...IDLE, status: 'denied' }

    return { ...IDLE, status: 'error', error: ran.stderr.trim().slice(0, 140) }
  } catch (err) {
    return { ...IDLE, status: 'error', error: String(err).slice(0, 140) }
  }
}

export async function sendVerb($: EngineInterface, verb: Verb): Promise<void> {
  await $.process
    .run(['osascript', '-e', `tell application "Spotify" to ${verb}`], { timeoutMs: TIMEOUT_MS })
    .catch(() => undefined)
}

/** Runs macOS `open` with these arguments: an app (`-a Spotify`) or a URL. */
export async function runOpen($: EngineInterface, args: string[]): Promise<void> {
  await $.process.run(['open', ...args], { timeoutMs: TIMEOUT_MS }).catch(() => undefined)
}
