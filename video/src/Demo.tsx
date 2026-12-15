// "claude-spotify": a 48-second product film. Every song and artist shown is fictional.
import type { ReactNode } from 'react'
import { AbsoluteFill, Html5Audio, Sequence, staticFile, useCurrentFrame } from 'remotion'

import {
  Accent,
  Background,
  Bar,
  Caption,
  Card,
  EyeOffIcon,
  HandIcon,
  KeyCap,
  KeyIcon,
  LockIcon,
  Pill,
  Prompt,
  Suggestions,
  Toast,
  Window,
} from './ui'
import type { Row } from './ui'
import { C, MONO, SANS, between, fall, lerp, rise, typed } from './theme'

/** The public repository. */
const REPO = 'PreetamGKatakali/claude-spotify-plugin'

const HOOK = 0
const REVEAL = 120
const STORY = 210
const STORY_LENGTH = 990
const PRIVACY = STORY + STORY_LENGTH
const CTA = PRIVACY + 120
export const DURATION = CTA + 150

// ── Scene 1: the problem ──────────────────────────────────────────────────────

const AppTile = ({ label, x, y, rot, shown }: { label: string; x: number; y: number; rot: number; shown: number }) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: 420,
      height: 260,
      borderRadius: 18,
      border: `1px solid ${C.edge}`,
      background: `linear-gradient(180deg, ${C.panelHi}, ${C.panel})`,
      boxShadow: '0 30px 80px rgba(0,0,0,0.5)',
      transform: `rotate(${rot}deg) scale(${0.85 + 0.15 * shown})`,
      opacity: shown * 0.9,
      fontFamily: SANS,
      color: C.faint,
      fontSize: 24,
      display: 'grid',
      placeItems: 'center',
    }}
  >
    {label}
  </div>
)

const Hook = () => {
  const f = useCurrentFrame()
  const away = fall(f, 104, 16)
  // ⌘⇥ cycles the three windows forward, one after another.
  const lead = Math.floor(Math.max(0, f - 50) / 14) % 3

  return (
    <AbsoluteFill style={{ opacity: away }}>
      {[
        { label: 'browser', x: 260, y: 560, rot: -7 },
        { label: 'music app', x: 750, y: 610, rot: 2 },
        { label: 'chat', x: 1240, y: 560, rot: 7 },
      ].map((t, i) => (
        <AppTile key={t.label} {...t} y={t.y - (between(f, 50, 104) && lead === i ? 40 : 0)} shown={rise(f, 40 + i * 5, 16)} />
      ))}
      <Caption
        start={0}
        end={140}
        style={{ left: 0, right: 0, top: 240, textAlign: 'center' }}
        title={
          <>
            You're deep in a bug.
            <br />
            <span style={{ opacity: rise(f, 34, 16) }}>
              Your music is <Accent color={C.warm}>three windows away.</Accent>
            </span>
          </>
        }
      />
      <KeyCap
        keys="⌘ ⇥"
        label="again, and again"
        shown={rise(f, 52, 10) * fall(f, 100, 8)}
        style={{ left: 0, right: 0, top: 470, bottom: 'auto', justifyContent: 'center' }}
      />
    </AbsoluteFill>
  )
}

const Reveal = () => {
  const f = useCurrentFrame()

  return (
    <Caption
      start={0}
      end={96}
      style={{ left: 0, right: 0, top: 450, textAlign: 'center' }}
      title={
        <>
          What if it played <Accent>right where you work?</Accent>
        </>
      }
      sub={<span style={{ opacity: rise(f, 24, 16) }}>A plugin for Claude Code. Open source.</span>}
    />
  )
}

// ── Scenes 2 to 5: one continuous Claude Code session ─────────────────────────

const PICKS: Row[] = [
  { title: 'Low Tide Logic', artist: 'Mira Vale', note: 'slow build, no words' },
  { title: 'Paper Satellites', artist: 'Kilo North', note: 'steady pulse' },
  { title: 'Quiet Compiler', artist: 'June Atlas', note: 'warm, unhurried' },
  { title: 'Glass Hours', artist: 'Oren Pike', note: 'room to think' },
  { title: 'Slow Orbit', artist: 'Lumen Fields', note: 'long and even' },
  { title: 'Night Ferry', artist: 'Sora Bay', note: 'soft landing' },
]

const TYPEAHEAD: Row[] = [
  { title: 'Thunder Hill', artist: 'Mira Vale' },
  { title: 'Through the Haze', artist: 'Kilo North' },
  { title: 'Thin Air Hymns', artist: 'Sora Bay' },
  { title: 'Thursday Lights', artist: 'June Atlas' },
  { title: 'The Hollow Hour', artist: 'Oren Pike' },
]

const RESULTS: Row[] = [
  { title: 'Thunder Hill', artist: 'Mira Vale' },
  { title: 'Thunder Hill (Live)', artist: 'Mira Vale' },
  { title: 'Hill Country Thunder', artist: 'Kilo North' },
  { title: 'Thunderline', artist: 'June Atlas' },
]

const BY_ARTIST: Row[] = [
  { title: 'Low Tide Logic', artist: 'Mira Vale' },
  { title: 'Thunder Hill', artist: 'Mira Vale' },
  { title: 'Salt and Static', artist: 'Mira Vale' },
  { title: 'Weather Report', artist: 'Mira Vale, Kilo North' },
]

const PLAYLISTS: Row[] = [
  { title: 'Late night coding', note: '42 songs' },
  { title: 'Deep focus', note: '30 songs' },
  { title: 'Sunday refactor', note: '18 songs' },
  { title: 'Ship it', note: '25 songs' },
]

/** A press that flashes in and out around frame `at`. */
function pulse(t: number, at: number, width = 8): number {
  return Math.max(0, 1 - Math.abs(t - at) / width)
}

function barAt(t: number) {
  if (t < 420) {
    const paused = Math.max(0, Math.min(t, 150) - 95)
    return {
      title: 'Night Drive',
      artist: 'The Static Hours',
      at: 71 + (t - paused) / 30,
      length: 238,
      isPaused: t >= 95 && t < 150,
      isLiked: t >= 190,
      swap: 1,
    }
  }
  if (t < 805) {
    return { title: 'Low Tide Logic', artist: 'Mira Vale', at: (t - 420) / 30, length: 214, isPaused: false, isLiked: false, swap: rise(t, 420, 14) }
  }

  return { title: 'Thunder Hill', artist: 'Mira Vale', at: (t - 805) / 30, length: 201, isPaused: false, isLiked: false, swap: rise(t, 805, 14) }
}

const KEYS: Array<{ from: number; to: number; keys: string; label: string }> = [
  { from: 84, to: 128, keys: 'p', label: 'pause' },
  { from: 140, to: 176, keys: 'p', label: 'play' },
  { from: 180, to: 222, keys: 'l', label: 'add to Liked Songs' },
  { from: 246, to: 280, keys: '⏎', label: 'run /suggest-songs' },
  { from: 396, to: 446, keys: 'click', label: '▶ Play all' },
  { from: 696, to: 734, keys: 'tab', label: 'take the suggestion' },
  { from: 736, to: 770, keys: '⏎', label: 'search' },
  { from: 786, to: 834, keys: 'click', label: '▶ beside a song' },
  { from: 878, to: 904, keys: '⏎', label: '/spotify-artist' },
  { from: 932, to: 960, keys: '⏎', label: '/spotify-playlists' },
]

function promptAt(t: number): { text: string; flash: number } {
  if (between(t, 215, 255)) return { text: typed('/suggest-songs', t, 215, 0.6), flash: 0 }
  if (between(t, 590, 710)) return { text: typed('/spotify-search thu hi', t, 590, 0.45), flash: 0 }
  if (between(t, 710, 745)) return { text: '/spotify-search Thunder Hill Mira Vale', flash: fall(t, 712, 22) }
  if (between(t, 872, 888)) return { text: typed('/spotify-artist mira vale', t, 872, 2), flash: 0 }
  if (between(t, 928, 945)) return { text: typed('/spotify-playlists', t, 928, 1.6), flash: 0 }

  return { text: '', flash: 0 }
}

const Said = ({ children }: { children: string }) => (
  <div style={{ color: C.dim, marginBottom: 10 }}>
    <span style={{ color: C.faint }}>› </span>
    {children}
  </div>
)

const Done = ({ children, color = C.text }: { children: string; color?: string }) => (
  <div style={{ marginBottom: 6, color }}>
    <span style={{ color: C.warm }}>● </span>
    {children}
  </div>
)

const Layer = ({ shown, children }: { shown: number; children: ReactNode }) => (
  <div
    style={{
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      opacity: shown,
      transform: `translateY(${(1 - Math.min(1, shown)) * 30}px)`,
      display: shown <= 0 ? 'none' : 'block',
    }}
  >
    {children}
  </div>
)

const Session = () => {
  const t = useCurrentFrame()
  const bar = barAt(t)
  const prompt = promptAt(t)
  const key = KEYS.find(k => between(t, k.from, k.to))
  const enter = rise(t, 0, 22)

  // What the transcript shows, phase by phase, each layer crossfading into the next.
  // The earlier work stays faintly behind the search as it is typed.
  const work = Math.max(fall(t, 575, 14), between(t, 575, 760) ? 0.22 * fall(t, 745, 12) : 0)
  const search = rise(t, 748, 16) * fall(t, 870, 12)
  const artist = rise(t, 890, 12) * fall(t, 940, 8)
  const playlists = rise(t, 947, 12)

  const toast =
    t >= 418 && t < 580
      ? { text: 'Playing all 8.', shown: rise(t, 418, 10) * fall(t, 560, 14) }
      : t >= 803 && t < 870
        ? { text: 'Playing Thunder Hill — Mira Vale.', shown: rise(t, 803, 10) * fall(t, 858, 10) }
        : null
  const typeahead = rise(t, 662, 10) * fall(t, 708, 6)

  return (
    <AbsoluteFill>
      <Caption
        start={8}
        end={206}
        style={{ left: 96, top: 330, width: 500 }}
        title={
          <>
            Your music,
            <br />
            <Accent>above the prompt.</Accent>
          </>
        }
        sub="Play, pause, skip and like without leaving Claude Code."
      />
      <Caption
        start={214}
        end={570}
        style={{ left: 96, top: 300, width: 500 }}
        title={
          <>
            Claude picks
            <br />
            <Accent>the soundtrack.</Accent>
          </>
        }
        sub="/suggest-songs reads what you're working on and suggests 8 songs for it. You press play."
      />
      <Caption
        start={578}
        end={868}
        style={{ left: 96, top: 320, width: 500 }}
        title={
          <>
            Search
            <br />
            <Accent>as you type.</Accent>
          </>
        }
        sub="Suggestions while you type, typos fixed. ▶ to play, + to queue."
      />
      <Caption
        start={872}
        end={990}
        style={{ left: 96, top: 340, width: 500 }}
        title={
          <>
            Any artist.
            <br />
            <Accent>Every playlist.</Accent>
          </>
        }
        sub="/spotify-artist · /spotify-playlists"
      />

      <Window
        title="claude — ~/projects/api"
        style={{
          left: 650,
          top: 100,
          width: 1200,
          height: 880,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 60}px) scale(${0.94 + 0.06 * enter})`,
        }}
      >
        <div style={{ position: 'absolute', inset: '22px 30px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
            <Layer shown={work}>
              <Said>fix the flaky session tests</Said>
              <Done>Two tests shared one auth token across async runs.</Done>
              <Done>Gave each test its own token in auth/session.test.ts</Done>
              <Done color={C.ok}>14 passed · 0 failed</Done>
              {t >= 255 && <Said>/suggest-songs</Said>}
              {between(t, 255, 300) && (
                <div style={{ color: C.warm, opacity: 0.6 + 0.4 * Math.sin(t / 4) }}>✻ Reading your session…</div>
              )}
              {t >= 300 && (
                <Card
                  heading="♫ suggest-songs · you're untangling flaky async tests"
                  sub="calm, steady, deep focus"
                  rows={PICKS}
                  buttons={['▶ Play all', '+ Queue all', 'Save as playlist', 'Reroll']}
                  shown={rise(t, 300, 40)}
                  pressButton={0}
                  press={pulse(t, 414)}
                  hasQueue={false}
                />
              )}
            </Layer>
            <Layer shown={search}>
              <Said>/spotify-search Thunder Hill Mira Vale</Said>
              <Card
                heading="♫ Spotify search “Thunder Hill Mira Vale” · 4 songs"
                rows={RESULTS}
                buttons={['▶ Play all', '+ Queue all']}
                shown={rise(t, 752, 28)}
                pressRow={0}
                press={pulse(t, 800)}
              />
            </Layer>
            <Layer shown={artist}>
              <Said>/spotify-artist mira vale</Said>
              <Card heading="♫ Songs by Mira Vale · 20" rows={BY_ARTIST} buttons={['▶ Play all', '+ Queue all', '▶ Play Mira Vale']} shown={rise(t, 892, 22)} />
            </Layer>
            <Layer shown={playlists}>
              <Said>/spotify-playlists</Said>
              <Card heading="♫ Your Spotify playlists · 14" rows={PLAYLISTS} buttons={['Refresh']} shown={rise(t, 949, 22)} hasQueue={false} />
            </Layer>
          </div>

          <div style={{ marginTop: 18, opacity: rise(t, 18, 16), transform: `translateY(${(1 - rise(t, 18, 16)) * 20}px)` }}>
            <Bar {...bar} pressPlay={pulse(t, 95) + pulse(t, 150)} pressLike={pulse(t, 190)} />
          </div>
          <div style={{ marginTop: 12 }}>
            <Prompt text={prompt.text} flash={prompt.flash} />
          </div>
          <div style={{ height: 190, marginTop: 6, position: 'relative' }}>
            {typeahead > 0 ? (
              <Suggestions rows={TYPEAHEAD} shown={typeahead} chosen={pulse(t, 704, 6)} />
            ) : toast !== null ? (
              <Toast text={toast.text} shown={toast.shown} />
            ) : (
              <div style={{ color: C.faint, fontSize: 18 }}>⏵⏵ accept edits on</div>
            )}
          </div>
        </div>
        {key !== undefined && <KeyCap keys={key.keys} label={key.label} shown={rise(t, key.from, 6) * fall(t, key.to - 6, 6)} />}
      </Window>
    </AbsoluteFill>
  )
}

// ── Scene 6: trust ────────────────────────────────────────────────────────────

const Privacy = () => {
  const f = useCurrentFrame()
  const away = fall(f, 112, 10)
  const pills = [
    { icon: <LockIcon />, text: 'Token kept in your macOS Keychain' },
    { icon: <KeyIcon />, text: 'PKCE login: no client secret' },
    { icon: <EyeOffIcon />, text: 'Your library never goes to the model' },
    { icon: <HandIcon />, text: 'Claude suggests. You press play.' },
  ]

  return (
    <AbsoluteFill style={{ opacity: away }}>
      <Caption start={0} end={130} style={{ left: 0, right: 0, top: 290, textAlign: 'center' }} title={<>Private <Accent>by design.</Accent></>} />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 470,
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 720px)',
          justifyContent: 'center',
          gap: 28,
        }}
      >
        {pills.map((p, i) => (
          <Pill key={p.text} icon={p.icon} text={p.text} shown={rise(f, 14 + i * 9, 18)} />
        ))}
      </div>
    </AbsoluteFill>
  )
}

// ── Scene 7: call to action ───────────────────────────────────────────────────

const Cta = () => {
  const f = useCurrentFrame()
  const inner = rise(f, 0, 20)
  const box = rise(f, 18, 18)

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', fontFamily: SANS }}>
      <div style={{ color: C.accent, fontSize: 26, letterSpacing: 4, textTransform: 'uppercase', opacity: inner }}>
        Open source · MIT
      </div>
      <div
        style={{
          fontFamily: MONO,
          fontWeight: 800,
          fontSize: 120,
          color: C.text,
          letterSpacing: -4,
          marginTop: 14,
          opacity: inner,
          transform: `scale(${0.92 + 0.08 * inner})`,
        }}
      >
        claude<span style={{ color: C.accent }}>-</span>spotify
      </div>
      <div style={{ color: C.dim, fontSize: 32, marginTop: 6, opacity: rise(f, 10, 18) }}>Your music, inside Claude Code.</div>
      <div
        style={{
          marginTop: 56,
          padding: '24px 40px',
          borderRadius: 16,
          border: `1px solid ${C.edge}`,
          background: 'rgba(14,17,26,0.85)',
          fontFamily: MONO,
          fontSize: 32,
          fontVariantLigatures: 'none',
          color: C.text,
          opacity: box,
          transform: `translateY(${(1 - box) * 24}px)`,
        }}
      >
        <span style={{ color: C.dim }}>❯ </span>
        <span style={{ color: C.accent }}>/plugin install</span> spotify --marketplace {REPO}
      </div>
      <div style={{ marginTop: 30, color: C.dim, fontSize: 28, opacity: rise(f, 34, 16) }}>github.com/{REPO}</div>
      <div style={{ position: 'absolute', bottom: 48, color: C.faint, fontSize: 20, opacity: rise(f, 40, 16), textAlign: 'center', lineHeight: 1.5 }}>
        macOS and the Spotify desktop app; playing from Claude Code needs Spotify Premium.
        <br />
        Not affiliated with or endorsed by Spotify. Song and artist names shown are fictional.
      </div>
    </AbsoluteFill>
  )
}

export const Demo = () => (
  <AbsoluteFill style={{ background: C.bg0 }}>
    {/* The score is original, synthesized by scripts/music.mjs. */}
    <Html5Audio src={staticFile('music.wav')} />
    <Background />
    <Sequence from={HOOK} durationInFrames={REVEAL - HOOK + 20}>
      <Hook />
    </Sequence>
    <Sequence from={REVEAL} durationInFrames={STORY - REVEAL}>
      <Reveal />
    </Sequence>
    <Sequence from={STORY} durationInFrames={STORY_LENGTH}>
      <Session />
    </Sequence>
    <Sequence from={PRIVACY} durationInFrames={CTA - PRIVACY + 10}>
      <Privacy />
    </Sequence>
    <Sequence from={CTA}>
      <Cta />
    </Sequence>
  </AbsoluteFill>
)
