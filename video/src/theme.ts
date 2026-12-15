import { Easing, interpolate } from 'remotion'

export const C = {
  bg0: '#05060A',
  bg1: '#0C0E19',
  panel: '#0E111A',
  panelHi: '#141826',
  edge: '#262B3D',
  text: '#ECEDF3',
  dim: '#8C92A6',
  faint: '#4B5168',
  accent: '#B7A4FF',
  accentDeep: '#7C67F2',
  warm: '#FF9160',
  heart: '#FF6B8E',
  ok: '#7FE3BC',
}

export const MONO = "'SF Mono', Menlo, Monaco, 'Courier New', monospace"
export const SANS = "-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif"

export const ease = Easing.bezier(0.16, 1, 0.3, 1)

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

/** 0 → 1 over [start, start + dur], eased. */
export function rise(frame: number, start: number, dur = 14): number {
  return interpolate(frame, [start, start + dur], [0, 1], { ...clamp, easing: ease })
}

/** 1 → 0 over [start, start + dur]. */
export function fall(frame: number, start: number, dur = 12): number {
  return interpolate(frame, [start, start + dur], [1, 0], { ...clamp, easing: ease })
}

export function between(frame: number, a: number, b: number): boolean {
  return frame >= a && frame < b
}

/** The part of `text` typed by `frame`, starting at `start`, `perFrame` characters a frame. */
export function typed(text: string, frame: number, start: number, perFrame = 0.7): string {
  return text.slice(0, Math.max(0, Math.floor((frame - start) * perFrame)))
}

export function lerp(frame: number, input: number[], output: number[]): number {
  return interpolate(frame, input, output, { ...clamp, easing: ease })
}
