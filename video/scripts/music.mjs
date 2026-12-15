// An original score for the 49-second film, synthesized from scratch (no samples, no
// borrowed music), cued to the film's scenes and key presses. Writes public/music.wav.
//
// 102.86 BPM, so a bar is 7/3 s and the beat drops on bar 3, exactly as the session
// appears (frame 210 = 7 s). Chords: Am9 · Fmaj9 · Cmaj7 · G6, one bar each.
import { mkdirSync, writeFileSync } from 'node:fs'

const SR = 48000
const LENGTH = 49
const N = SR * LENGTH
const BAR = 7 / 3
const BEAT = BAR / 4
const SIX = BEAT / 4
const FPS = 30

const DROP = 3 // bar the groove starts (7 s)
const BREAK = 17 // bar the drums stop (39.67 s)
const FINAL = 19 // bar of the last hit (44.33 s)
const BARS = Math.ceil(LENGTH / BAR)

const CHORDS = [
  [57, 60, 64, 67, 71], // Am9
  [53, 57, 60, 64, 67], // Fmaj9
  [55, 60, 64, 67, 71], // Cmaj7
  [55, 59, 62, 64, 67], // G6
]
const ROOTS = [45, 41, 48, 43]

const hz = m => 440 * 2 ** ((m - 69) / 12)
const at = s => Math.max(0, Math.min(N - 1, Math.round(s * SR)))
const bus = () => [new Float32Array(N), new Float32Array(N)]

let seed = 7
function noise() {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 31 - 1
}

function polyblep(t, dt) {
  if (t < dt) {
    t /= dt
    return t + t - t * t - 1
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt
    return t * t + t + t + 1
  }
  return 0
}

/** A one-pole low-pass whose cutoff may change per sample. */
function lowpass(x, cutoff) {
  const y = new Float32Array(x.length)
  let s = 0
  for (let i = 0; i < x.length; i++) {
    const fc = typeof cutoff === 'function' ? cutoff(i / SR) : cutoff
    const a = 1 - Math.exp((-2 * Math.PI * fc) / SR)
    s += a * (x[i] - s)
    y[i] = s
  }
  return y
}

const highpass = (x, fc) => {
  const lp = lowpass(x, fc)
  return x.map((v, i) => v - lp[i])
}

function add([l, r], start, sig, gain = 1, pan = 0) {
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2
  const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2
  const i0 = at(start)
  for (let i = 0; i < sig.length && i0 + i < N; i++) {
    l[i0 + i] += sig[i] * gl
    r[i0 + i] += sig[i] * gr
  }
}

function rms([l, r], from = 0, to = LENGTH) {
  let sum = 0
  for (let i = at(from); i < at(to); i++) sum += l[i] * l[i] + r[i] * r[i]
  return Math.sqrt(sum / (2 * (at(to) - at(from))))
}

function scale(b, gain) {
  for (const ch of b) for (let i = 0; i < N; i++) ch[i] *= gain
}

/** Sets a bus to a target loudness, measured where it plays. */
function level(b, target, from, to) {
  const now = rms(b, from, to)
  if (now > 0) scale(b, target / now)
}

// ── Instruments ───────────────────────────────────────────────────────────────

function sawVoice(freq, seconds, attack, release) {
  const n = Math.round(seconds * SR)
  const out = new Float32Array(n)
  const dt = freq / SR
  let phase = (noise() + 1) / 2
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const env = Math.min(1, t / attack) * Math.min(1, (seconds - t) / release)
    out[i] = (2 * phase - 1 - polyblep(phase, dt)) * env
    phase += dt
    if (phase >= 1) phase -= 1
  }
  return out
}

function kick(punch = 1) {
  const n = Math.round(0.5 * SR)
  const out = new Float32Array(n)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    phase += (45 + 95 * Math.exp(-t / 0.04)) / SR
    const body = Math.sin(2 * Math.PI * phase) * Math.exp(-t / (0.26 * punch))
    const click = noise() * Math.exp(-t / 0.003) * 0.4
    out[i] = Math.tanh(1.6 * (body + click))
  }
  return out
}

function clap() {
  const n = Math.round(0.35 * SR)
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const bursts = [0, 0.011, 0.022].reduce((e, d) => e + (t >= d ? Math.exp(-(t - d) / 0.006) : 0), 0)
    raw[i] = noise() * (bursts * 0.6 + Math.exp(-t / 0.13))
  }
  return highpass(lowpass(raw, 3200), 900)
}

function hat(open) {
  const n = Math.round((open ? 0.3 : 0.06) * SR)
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) raw[i] = noise() * Math.exp(-(i / SR) / (open ? 0.09 : 0.022))
  return highpass(raw, 7000)
}

function pluck(freq, seconds = 0.32) {
  const n = Math.round(seconds * SR)
  const out = new Float32Array(n)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const tri = 1 - 4 * Math.abs(phase - 0.5)
    out[i] = (tri * 0.8 + Math.sin(4 * Math.PI * phase) * 0.2) * Math.exp(-t / 0.11) * Math.min(1, t / 0.003)
    phase = (phase + freq / SR) % 1
  }
  return out
}

function bassNote(freq, seconds) {
  const n = Math.round(seconds * SR)
  const out = new Float32Array(n)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const env = Math.min(1, t / 0.006) * Math.min(1, (seconds - t) / 0.04) * (0.65 + 0.35 * Math.exp(-t / 0.15))
    const s = Math.sin(2 * Math.PI * phase) + 0.5 * Math.sin(Math.PI * phase)
    out[i] = Math.tanh(1.8 * s) * env
    phase = (phase + freq / SR) % 2
  }
  return out
}

function riser(seconds) {
  const n = Math.round(seconds * SR)
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) raw[i] = noise() * (i / n) ** 2.2
  return lowpass(raw, t => 300 * (8000 / 300) ** Math.min(1, t / seconds))
}

function impact() {
  const n = Math.round(2.2 * SR)
  const out = new Float32Array(n)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    phase += (38 + 40 * Math.exp(-t / 0.08)) / SR
    out[i] = Math.sin(2 * Math.PI * phase) * Math.exp(-t / 0.9)
  }
  return out
}

function crash() {
  const n = Math.round(2.4 * SR)
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) raw[i] = noise() * Math.exp(-(i / SR) / 0.7)
  return highpass(raw, 4500)
}

function whoosh(seconds = 0.5) {
  const n = Math.round(seconds * SR)
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) raw[i] = noise() * Math.sin((Math.PI * i) / n) ** 2
  return lowpass(highpass(raw, 300), t => 5000 * (400 / 5000) ** (t / seconds))
}

function blip(freq, seconds = 0.05) {
  const n = Math.round(seconds * SR)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    out[i] = (Math.sin(2 * Math.PI * freq * t) * 0.7 + noise() * Math.exp(-t / 0.002)) * Math.exp(-t / 0.018)
  }
  return out
}

function tick() {
  const n = Math.round(0.02 * SR)
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) raw[i] = noise() * Math.exp(-(i / SR) / 0.0025)
  return highpass(raw, 2500)
}

// ── The arrangement ───────────────────────────────────────────────────────────

const pads = bus()
const bass = bus()
const arp = bus()
const kicks = bus()
const claps = bus()
const hats = bus()
const fx = bus()
const ui = bus()
const kickTimes = []

for (let bar = 0; bar < BARS; bar++) {
  const start = bar * BAR
  const chord = bar >= FINAL ? CHORDS[0] : CHORDS[bar % 4]
  const hold = bar >= FINAL ? LENGTH - start : BAR + 0.6
  if (bar >= FINAL && bar > FINAL) break
  for (const note of chord) {
    for (const [cents, pan] of [[-9, -0.6], [0, 0], [9, 0.6]]) {
      add(pads, start, sawVoice(hz(note) * 2 ** (cents / 1200), hold, 0.35, 0.7), 1, pan)
    }
  }
}

for (let bar = DROP; bar < BREAK; bar++) {
  const start = bar * BAR
  const root = hz(ROOTS[bar % 4])
  for (const [beat, len] of [[0, 0.55], [1.5, 0.3], [2, 0.5], [3.5, 0.3]]) add(bass, start + beat * BEAT, bassNote(root, len * BEAT * 2))
  for (const beat of [0, 2]) {
    add(kicks, start + beat * BEAT, kick())
    kickTimes.push(start + beat * BEAT)
  }
  if (bar % 2 === 1) {
    add(kicks, start + 2.75 * BEAT, kick(0.6), 0.55)
    kickTimes.push(start + 2.75 * BEAT)
  }
  if (bar >= DROP + 2) for (const beat of [1, 3]) add(claps, start + beat * BEAT, clap())
  for (let s = 0; s < 16; s += 2) {
    const swing = s % 4 === 2 ? 0.022 : 0
    const isOpen = s % 8 === 6 && bar % 2 === 0
    add(hats, start + s * SIX + swing, hat(isOpen), isOpen ? 0.6 : s % 4 === 0 ? 0.55 : 1, 0.25)
  }
  // A snare run into bar 11, where the film moves from the picks to search.
  if (bar === 10) for (let s = 12; s < 16; s++) add(claps, start + s * SIX, clap(), 0.35 + 0.15 * (s - 12))
}

// The arpeggio: from bar 1, quiet, then full with the groove, quiet again in the break.
const ORDER = [0, 2, 4, 3, 1, 3, 2, 4]
for (let bar = 1; bar < FINAL + 1; bar++) {
  const start = bar * BAR
  const chord = bar >= FINAL ? CHORDS[0] : CHORDS[bar % 4]
  const gain = bar < DROP ? 0.35 : bar >= BREAK ? 0.5 : 1
  const steps = bar >= FINAL ? 4 : 16
  for (let s = 0; s < steps; s++) {
    const note = chord[ORDER[s % ORDER.length]] + 12
    add(arp, start + s * SIX, pluck(hz(note)), gain * (s % 4 === 0 ? 1 : 0.7), s % 2 === 0 ? -0.35 : 0.35)
  }
}

// Builds and hits: into the drop, after the break, and the last chord.
add(fx, DROP * BAR - 2.2, riser(2.2), 1)
add(fx, DROP * BAR, impact(), 1.6)
add(fx, DROP * BAR, crash(), 0.5, -0.2)
add(fx, 11 * BAR, crash(), 0.3, 0.2)
add(fx, FINAL * BAR - 2.2, riser(2.2), 1)
add(fx, FINAL * BAR, impact(), 1.8)
add(fx, FINAL * BAR, crash(), 0.6)
add(kicks, FINAL * BAR, kick(1.6), 1.2)
kickTimes.push(FINAL * BAR)

// Sounds the film's own actions make: whooshes at the cuts, clicks on each key press.
for (const frame of [104, 205, 1198, 1318]) add(fx, frame / FPS - 0.25, whoosh(), 0.8, frame % 2 === 0 ? -0.3 : 0.3)
const STORY = 210
for (const t of [95, 150, 190, 414, 704, 800]) add(ui, (STORY + t) / FPS, blip(1900), 1, 0.15)
for (const t of [255, 745, 888, 945]) {
  add(ui, (STORY + t) / FPS, blip(1300), 1, 0.15)
  add(ui, (STORY + t) / FPS + 0.045, blip(1700), 0.7, 0.15)
}
for (const [from, chars, perFrame] of [[215, 14, 0.6], [590, 22, 0.45], [872, 25, 2], [928, 18, 1.6]]) {
  for (let c = 1; c <= chars; c += perFrame > 1 ? 3 : 1) add(ui, (STORY + from + c / perFrame) / FPS, tick(), 0.5 + 0.3 * noise(), 0.1)
}

// ── Mixing ────────────────────────────────────────────────────────────────────

// The pads open up into the drop, breathe through the groove, close in the break.
const padCut = t => {
  if (t < DROP * BAR) return 400 + 1500 * (t / (DROP * BAR)) ** 2
  if (t < BREAK * BAR) return 2300 + 500 * Math.sin(t * 0.9)
  if (t < FINAL * BAR) return 900
  return 2000 * Math.exp(-(t - FINAL * BAR) / 2.5) + 500
}
for (let ch = 0; ch < 2; ch++) pads[ch] = lowpass(lowpass(pads[ch], padCut), padCut)
for (let ch = 0; ch < 2; ch++) arp[ch] = lowpass(arp[ch], t => (t < DROP * BAR || t > BREAK * BAR ? 1400 : 3600))

// Everything tonal ducks under the kick, for the pulse.
const duck = new Float32Array(N).fill(1)
for (const k of kickTimes) {
  for (let i = at(k); i < Math.min(N, at(k + 0.4)); i++) duck[i] = Math.min(duck[i], 1 - 0.6 * Math.exp(-(i / SR - k) / 0.11))
}
for (const b of [pads, bass, arp]) for (const ch of b) for (let i = 0; i < N; i++) ch[i] *= duck[i]

// A ping-pong echo on the arpeggio, three sixteenths apart.
{
  const d = at(3 * SIX)
  const [l, r] = arp
  for (let i = d; i < N; i++) {
    l[i] += r[i - d] * 0.32
    r[i] += l[i - d] * 0.32
  }
}

const GROOVE = [DROP * BAR, BREAK * BAR]
level(pads, 0.1, 0, LENGTH)
level(bass, 0.11, ...GROOVE)
level(arp, 0.045, ...GROOVE)
level(kicks, 0.13, ...GROOVE)
level(claps, 0.045, ...GROOVE)
level(hats, 0.022, ...GROOVE)
level(fx, 0.05, 0, LENGTH)
level(ui, 0.012, 0, LENGTH)

const mix = bus()
for (const b of [pads, bass, arp, kicks, claps, hats, fx, ui]) for (let ch = 0; ch < 2; ch++) for (let i = 0; i < N; i++) mix[ch][i] += b[ch][i]

// A small room: four combs and two all-passes per side, fed by the pads, arp and claps.
function reverb(input, offset) {
  const combs = [1557, 1617, 1491, 1422].map(d => Math.round(((d + offset) * SR) / 44100))
  const out = new Float32Array(N)
  for (const d of combs) {
    const buf = new Float32Array(d)
    let damp = 0
    for (let i = 0, j = 0; i < N; i++, j = (j + 1) % d) {
      const y = buf[j]
      damp = y * 0.65 + damp * 0.35
      buf[j] = input[i] + damp * 0.8
      out[i] += y / 4
    }
  }
  for (const d of [225, 556].map(v => Math.round(((v + offset) * SR) / 44100))) {
    const buf = new Float32Array(d)
    for (let i = 0, j = 0; i < N; i++, j = (j + 1) % d) {
      const b = buf[j]
      const x = out[i]
      buf[j] = x + b * 0.5
      out[i] = b - x * 0.5
    }
  }
  return out
}
for (let ch = 0; ch < 2; ch++) {
  const send = new Float32Array(N)
  for (let i = 0; i < N; i++) send[i] = pads[ch][i] * 0.6 + arp[ch][i] + claps[ch][i] * 0.8
  const wet = reverb(send, ch * 23)
  for (let i = 0; i < N; i++) mix[ch][i] += wet[i] * 0.28
}

// Master: in over 0.3 s, out over the last 2.5 s, gently limited; the groove sits near
// -14 dBFS RMS (a usual level for video online), peaks no higher than -1 dB.
let peak = 0
for (let ch = 0; ch < 2; ch++) {
  for (let i = 0; i < N; i++) {
    const t = i / SR
    const fade = Math.min(1, t / 0.3) * Math.min(1, (LENGTH - t) / 2.5)
    mix[ch][i] = Math.tanh(mix[ch][i] * 1.1) * fade
    peak = Math.max(peak, Math.abs(mix[ch][i]))
  }
}
const grooveRms = rms(mix, ...GROOVE)
const gain = Math.min(0.89 / peak, 10 ** (-14 / 20) / grooveRms)

const data = Buffer.alloc(44 + N * 4)
data.write('RIFF', 0)
data.writeUInt32LE(36 + N * 4, 4)
data.write('WAVEfmt ', 8)
data.writeUInt32LE(16, 16)
data.writeUInt16LE(1, 20)
data.writeUInt16LE(2, 22)
data.writeUInt32LE(SR, 24)
data.writeUInt32LE(SR * 4, 28)
data.writeUInt16LE(4, 32)
data.writeUInt16LE(16, 34)
data.write('data', 36)
data.writeUInt32LE(N * 4, 40)
for (let i = 0; i < N; i++) {
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix[0][i] * gain)) * 32767), 44 + i * 4)
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix[1][i] * gain)) * 32767), 46 + i * 4)
}
mkdirSync(new URL('../public/', import.meta.url), { recursive: true })
writeFileSync(new URL('../public/music.wav', import.meta.url), data)

const sections = [
  ['intro', 0, DROP * BAR],
  ['groove', ...GROOVE],
  ['break', BREAK * BAR, FINAL * BAR],
  ['final', FINAL * BAR, LENGTH],
]
for (const [name, from, to] of sections) {
  const loud = rms([mix[0].map(v => v * gain), mix[1].map(v => v * gain)], from, to)
  console.log(`${name.padEnd(7)} ${from.toFixed(1).padStart(5)}–${to.toFixed(1).padStart(4)} s  rms ${(20 * Math.log10(loud)).toFixed(1)} dBFS`)
}
console.log(`peak before gain ${peak.toFixed(2)}; wrote public/music.wav (${(data.length / 1e6).toFixed(1)} MB)`)
