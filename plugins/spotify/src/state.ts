// The mod's session state, and the only file that reads or writes it: the engine lists a
// module's state by scanning for read/update on atoms declared in the same file, so every
// other file goes through these functions.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { AccountStatus, Found, Liked, Player } from '../types'

export const IDLE: Player = {
  status: 'loading',
  title: '',
  artist: '',
  album: '',
  uri: '',
  position: 0,
  duration: 0,
  error: '',
}

export const NO_LIKED: Liked = { uri: '', state: 'unknown' }

// Change the shape tag when Player's fields change: an older stored value then reads as IDLE.
const player = atom({ plugin: 'spotify', key: 'player' } as const, IDLE, { shape: 'player-2' })
const isHidden = atom({ plugin: 'spotify', key: 'isHidden' } as const, false)
const isOff = atom({ plugin: 'spotify', key: 'isOff' } as const, false)
const account = atom({ plugin: 'spotify', key: 'account' } as const, 'out' as AccountStatus)
const liked = atom({ plugin: 'spotify', key: 'liked' } as const, NO_LIKED)
const found = atom({ plugin: 'spotify', key: 'found' } as const, {} as Found)

/** The $.store key that carries /spotify-off into later sessions. */
const OFF_STORE_KEY = 'isOff'

export function getPlayer($: EngineInterface): Promise<Player> {
  return read($, player)
}

export async function setPlayer($: EngineInterface, change: (p: Player) => Player): Promise<void> {
  await update($, player, change)
}

export function getIsHidden($: EngineInterface): Promise<boolean> {
  return read($, isHidden)
}

export async function setIsHidden($: EngineInterface, hidden: boolean): Promise<void> {
  await update($, isHidden, () => hidden)
}

export function getIsOff($: EngineInterface): Promise<boolean> {
  return read($, isOff)
}

/** Sets the session's switch and remembers it for later sessions. */
export async function setIsOff($: EngineInterface, off: boolean): Promise<void> {
  await update($, isOff, () => off)
  await $.store.set(OFF_STORE_KEY, off)
}

/** At session start: brings back what /spotify-off or /spotify-on last left. */
export async function restoreIsOff($: EngineInterface): Promise<boolean> {
  const off = (await $.store.get(OFF_STORE_KEY)) === true
  await update($, isOff, () => off)

  return off
}

export function getAccount($: EngineInterface): Promise<AccountStatus> {
  return read($, account)
}

export async function setAccount($: EngineInterface, status: AccountStatus): Promise<void> {
  await update($, account, () => status)
}

export function getLiked($: EngineInterface): Promise<Liked> {
  return read($, liked)
}

export async function setLiked($: EngineInterface, change: (l: Liked) => Liked): Promise<void> {
  await update($, liked, change)
}

export function getFound($: EngineInterface): Promise<Found> {
  return read($, found)
}

export async function setFound($: EngineInterface, change: (f: Found) => Found): Promise<void> {
  await update($, found, change)
}
