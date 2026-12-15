// Which way the bar reads and controls Spotify on this computer:
//   macOS: AppleScript to the Spotify app (no login).
//   Linux: MPRIS through playerctl when it's installed (no login), else the Web API.
//   Windows, WSL and anything else: the Web API (needs the login; the controls, Premium).
import type { EngineInterface } from 'claude-code'

import type { Player, PlayerStatus } from '../../types'
import { osOf } from '../platform/os'
import { getPlayer } from '../state'
import { readAppleScript, sendAppleScript } from './applescript'
import type { Verb } from './applescript'
import { readPlayerctl, sendPlayerctl } from './playerctl'
import { readWebPlayer, sendWebControl } from './webplayer'

export type BarSource = 'applescript' | 'playerctl' | 'web'

// Found missing once, playerctl isn't tried again this session.
let isPlayerctlMissing = false

export async function barSourceOf($: EngineInterface): Promise<BarSource> {
  const os = await osOf($)
  if (os === 'macos') return 'applescript'
  if (os === 'linux' && !isPlayerctlMissing) return 'playerctl'

  return 'web'
}

/**
 * Some Spotify builds for Linux have reported a position of 0 over MPRIS whatever the
 * time; then the bar keeps the time it counted itself for the same track.
 */
export function keepCountedTime(before: Player, read: Player): Player {
  const isStuck =
    read.status === 'playing' && read.position === 0 && before.uri === read.uri && before.position > 2

  return isStuck ? { ...read, position: before.position } : read
}

export async function readPlayer($: EngineInterface): Promise<Player> {
  const source = await barSourceOf($)
  if (source === 'applescript') return readAppleScript($)
  if (source === 'playerctl') {
    const read = await readPlayerctl($)
    if (read !== 'missing') return keepCountedTime(await getPlayer($), read)
    isPlayerctlMissing = true
  }

  return readWebPlayer($)
}

/** Sends a control; says what went wrong (for a toast), or null. */
export async function sendControl($: EngineInterface, verb: Verb, isPlaying: boolean): Promise<string | null> {
  const source = await barSourceOf($)
  if (source === 'applescript') {
    await sendAppleScript($, verb)
    return null
  }
  if (source === 'playerctl') return sendPlayerctl($, verb)

  return sendWebControl($, verb, isPlaying)
}

/** Seconds between reads: the Web API's limit is shared with search, so it is asked less. */
export async function pollEvery($: EngineInterface, status: PlayerStatus): Promise<number> {
  if ((await barSourceOf($)) === 'web') return status === 'playing' ? 5 : 10

  return status === 'playing' ? 3 : 5
}

/** How long Spotify takes to report a change after a control. */
export async function settleMs($: EngineInterface): Promise<number> {
  return (await barSourceOf($)) === 'web' ? 900 : 400
}

/** Forgets that playerctl was missing (tests). */
export function forgetBarSource(): void {
  isPlayerctlMissing = false
}
