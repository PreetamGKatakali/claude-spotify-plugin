// Playing and queueing through the Web API (Premium). Spotify plays on a device: the one in
// use, else this computer's app, which is opened first when no device is there at all.
import type { EngineInterface } from 'claude-code'

import { openSpotifyApp } from '../platform/open'
import { spotifyApi } from './api'

export type Device = { id: string; isActive: boolean; isRestricted: boolean; type: string }
export type Done = { ok: true } | { ok: false; problem: string }

const WAKE_TRIES = 10
const WAKE_STEP_MS = 1000

export function devicesIn(body: unknown): Device[] {
  const list = (body as { devices?: unknown } | null)?.devices
  if (!Array.isArray(list)) return []
  const devices: Device[] = []
  for (const item of list) {
    const d = item as { id?: unknown; is_active?: unknown; is_restricted?: unknown; type?: unknown } | null
    if (typeof d?.id !== 'string' || d.id === '') continue
    devices.push({
      id: d.id,
      isActive: d.is_active === true,
      isRestricted: d.is_restricted === true,
      type: typeof d.type === 'string' ? d.type : '',
    })
  }

  return devices
}

/** The device in use, else a computer, else any; never one that refuses remote control. */
export function chooseDevice(devices: Device[]): Device | null {
  const open = devices.filter(d => !d.isRestricted)

  return (
    open.find(d => d.isActive) ?? open.find(d => d.type.toLowerCase() === 'computer') ?? open[0] ?? null
  )
}

function wait($: EngineInterface, ms: number): Promise<void> {
  return new Promise(resolve => {
    $.clock.after(ms, resolve)
  })
}

async function findDevice($: EngineInterface): Promise<{ id: string } | { problem: string }> {
  for (let i = 0; i < WAKE_TRIES; i++) {
    const res = await spotifyApi($, 'GET', '/me/player/devices')
    if (!res.ok) return { problem: res.problem }
    const device = chooseDevice(devicesIn(res.body))
    if (device !== null) return { id: device.id }
    // No device yet: open the app on this computer once, then give it a few seconds to appear.
    if (i === 0) await openSpotifyApp($, true)
    await wait($, WAKE_STEP_MS)
  }

  return { problem: 'no Spotify device answered. Open Spotify on this computer or your phone, then try again' }
}

export function playProblem(status: number, problem: string): string {
  if (status === 403) return 'Spotify refused to play (403). Playing from Claude Code needs Spotify Premium'
  if (status === 404) return 'Spotify found no device to play on. Open Spotify, then try again'

  return problem
}

/** Carries on where playback stopped, on the device in use, else one woken for it. */
export async function resumePlayback($: EngineInterface): Promise<Done> {
  const device = await findDevice($)
  if ('problem' in device) return { ok: false, problem: device.problem }
  const res = await spotifyApi($, 'PUT', '/me/player/play', { device_id: device.id })

  return res.ok ? { ok: true } : { ok: false, problem: playProblem(res.status, res.problem) }
}

/** Starts these tracks now, in this order, replacing what was playing. */
export async function playTracks($: EngineInterface, uris: string[]): Promise<Done> {
  const device = await findDevice($)
  if ('problem' in device) return { ok: false, problem: device.problem }
  const res = await spotifyApi($, 'PUT', '/me/player/play', { device_id: device.id }, { uris })

  return res.ok ? { ok: true } : { ok: false, problem: playProblem(res.status, res.problem) }
}

/** Starts a playlist (or album) from its first track, replacing what was playing. */
export async function playContext($: EngineInterface, contextUri: string): Promise<Done> {
  const device = await findDevice($)
  if ('problem' in device) return { ok: false, problem: device.problem }
  const res = await spotifyApi($, 'PUT', '/me/player/play', { device_id: device.id }, { context_uri: contextUri })

  return res.ok ? { ok: true } : { ok: false, problem: playProblem(res.status, res.problem) }
}

/** Adds these tracks after the current one, in this order; stops at the first refusal. */
export async function queueTracks($: EngineInterface, uris: string[]): Promise<Done & { added: number }> {
  const device = await findDevice($)
  if ('problem' in device) return { ok: false, problem: device.problem, added: 0 }
  let added = 0
  for (const uri of uris) {
    const res = await spotifyApi($, 'POST', '/me/player/queue', { uri, device_id: device.id })
    if (!res.ok) return { ok: false, problem: playProblem(res.status, res.problem), added }
    added += 1
  }

  return { ok: true, added }
}
