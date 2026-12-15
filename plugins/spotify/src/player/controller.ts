// Keeps `player` in step with Spotify: a one-second tick counts the position locally and
// asks Spotify for the truth every few seconds. Also the controls and the on/off switches.
import type { EngineInterface } from 'claude-code'

import type { Player } from '../../types'
import {
  getIsHidden,
  getIsOff,
  getPlayer,
  restoreIsOff,
  setIsHidden,
  setIsOff,
  setPlayer,
} from '../state'
import { restoreAccount } from '../spotify/auth'
import { readPlayer, runOpen, sendVerb } from './applescript'
import type { Verb } from './applescript'
import { trackLiked } from './likes'

const POLL_EVERY_PLAYING = 3
const POLL_EVERY_IDLE = 5
// Spotify takes a moment to switch tracks before it reports the new one.
const SETTLE_AFTER_CONTROL_MS = 400
const SETTLE_AFTER_OPEN_MS = 2000

// Module variables start over at a reload; that is fine for all three.
let isPolling = false
let ticks = 0
let lastStatus: string | undefined

/** While the bar is hidden (not off), the track shows in the status line instead. */
export async function syncStatusLine($: EngineInterface, p: Player): Promise<void> {
  const hidden = await getIsHidden($)
  const off = await getIsOff($)
  const hasTrack = p.status === 'playing' || p.status === 'paused'
  const text =
    !off && hidden && hasTrack
      ? `♫ ${p.title} — ${p.artist}${p.status === 'paused' ? ' (paused)' : ''}`
      : undefined
  if (text !== lastStatus) {
    lastStatus = text
    void $.ui.status(text)
  }
}

export async function poll($: EngineInterface): Promise<void> {
  if (isPolling) return
  isPolling = true
  try {
    const next = await readPlayer($)
    await setPlayer($, () => next)
    await syncStatusLine($, next)
    if (next.status === 'playing' || next.status === 'paused') void trackLiked($, next.uri)
  } finally {
    isPolling = false
  }
}

async function onTick($: EngineInterface): Promise<void> {
  if (await getIsOff($)) return
  ticks += 1
  const p = await getPlayer($)
  if (p.status === 'playing' && p.duration > 0) {
    await setPlayer($, cur =>
      cur.status === 'playing'
        ? { ...cur, position: Math.min(cur.duration, cur.position + 1) }
        : cur,
    )
  }
  if (ticks % (p.status === 'playing' ? POLL_EVERY_PLAYING : POLL_EVERY_IDLE) === 0) {
    await poll($)
  }
}

/** Called once the session has started: restores /spotify-off and starts the tick. */
export async function startPlayer($: EngineInterface): Promise<void> {
  const wasOff = await restoreIsOff($)
  await restoreAccount($)
  if (!wasOff) void poll($)
  $.clock.every(1000, () => {
    void onTick($)
  })
}

export async function control($: EngineInterface, verb: Verb): Promise<void> {
  if (verb === 'playpause') {
    // Flip at once so the button answers before Spotify does.
    await setPlayer($, (p): Player => {
      if (p.status === 'playing') return { ...p, status: 'paused' }
      if (p.status === 'paused') return { ...p, status: 'playing' }
      return p
    })
  }
  await sendVerb($, verb)
  $.clock.after(SETTLE_AFTER_CONTROL_MS, () => {
    void poll($)
  })
}

export async function openAndRecheck($: EngineInterface, args: string[]): Promise<void> {
  await runOpen($, args)
  $.clock.after(SETTLE_AFTER_OPEN_MS, () => {
    void poll($)
  })
}

export async function setHidden($: EngineInterface, hidden: boolean): Promise<void> {
  await setIsHidden($, hidden)
  await syncStatusLine($, await getPlayer($))
}

export async function setOff($: EngineInterface, off: boolean): Promise<void> {
  await setIsOff($, off)
  if (off) {
    await syncStatusLine($, await getPlayer($))
    return
  }
  await setIsHidden($, false)
  await poll($)
}
