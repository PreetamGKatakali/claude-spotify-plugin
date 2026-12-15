// The bar on Linux, by MPRIS through `playerctl`, while the Spotify app runs on this machine:
// no login needed, as with AppleScript on macOS. Without playerctl the bar uses the Web API.
import type { EngineInterface } from 'claude-code'

import type { Player } from '../../types'
import { IDLE } from '../state'
import type { Verb } from './applescript'

const TIMEOUT_MS = 5000
const SPOTIFY = '--player=spotify'
const FORMAT = [
  '{{status}}',
  '{{xesam:title}}',
  '{{xesam:artist}}',
  '{{xesam:album}}',
  '{{position}}',
  '{{mpris:length}}',
  '{{mpris:trackid}}',
].join('\t')

const COMMANDS: Record<Verb, string> = {
  'previous track': 'previous',
  playpause: 'play-pause',
  'next track': 'next',
}

/**
 * An MPRIS track id as a Spotify URI: `/com/spotify/track/<id>`, or already `spotify:…`.
 * playerctl prints an object path in single quotes ('/com/spotify/track/<id>').
 */
export function uriFromTrackId(printed: string): string {
  const id = printed.trim().replace(/^'(.*)'$/, '$1')
  const path = /^\/com\/spotify\/(track|episode)\/([A-Za-z0-9]+)$/.exec(id)
  if (path !== null) return `spotify:${path[1]}:${path[2]}`

  return /^spotify:(track|episode|local):/.test(id) ? id : ''
}

/** Turns FORMAT's output into a Player; MPRIS counts time in microseconds. */
export function parsePlayerctl(out: string): Player {
  const [state = '', title = '', artist = '', album = '', pos = '0', length = '0', id = ''] = out
    .replace(/\r?\n$/, '')
    .split('\t')
  if (state === 'Stopped' || title === '') return { ...IDLE, status: 'stopped' }

  return {
    status: state === 'Playing' ? 'playing' : 'paused',
    title,
    artist,
    album,
    uri: uriFromTrackId(id),
    position: (Number(pos) || 0) / 1e6,
    duration: (Number(length) || 0) / 1e6,
    error: '',
  }
}

/** `missing` when playerctl can't run (not installed): the bar then uses the Web API. */
export async function readPlayerctl($: EngineInterface): Promise<Player | 'missing'> {
  const ran = await $.process
    .run(['playerctl', SPOTIFY, 'metadata', '--format', FORMAT], { timeoutMs: TIMEOUT_MS })
    .catch(() => null)
  if (ran === null) return 'missing'
  if (ran.exitCode === 0) return parsePlayerctl(ran.stdout)
  // "No players found": the Spotify app isn't running.
  if (/no player/i.test(ran.stderr)) return { ...IDLE, status: 'closed' }

  return { ...IDLE, status: 'error', error: ran.stderr.trim().slice(0, 140) }
}

/** Sends a control; says what went wrong, or null. */
export async function sendPlayerctl($: EngineInterface, verb: Verb): Promise<string | null> {
  const ran = await $.process
    .run(['playerctl', SPOTIFY, COMMANDS[verb]], { timeoutMs: TIMEOUT_MS })
    .catch(() => null)

  return ran?.exitCode === 0 ? null : `Couldn't reach Spotify: ${ran?.stderr.trim().slice(0, 100) || 'playerctl did not run'}.`
}
