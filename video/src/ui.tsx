import type { CSSProperties, ReactNode } from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'

import { C, MONO, SANS, fall, lerp, rise } from './theme'

/** A dark field with two slow glows, so the frame is never flat. */
export const Background = () => {
  const f = useCurrentFrame()
  const x = 30 + Math.sin(f / 90) * 8
  const y = 20 + Math.cos(f / 110) * 6

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(1100px 700px at ${x}% ${y}%, rgba(124,103,242,0.22), transparent 60%),
          radial-gradient(900px 600px at ${100 - x}% ${100 - y}%, rgba(255,145,96,0.12), transparent 60%),
          linear-gradient(160deg, ${C.bg1}, ${C.bg0})`,
      }}
    >
      <AbsoluteFill
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
          maskImage: 'radial-gradient(circle at 50% 40%, black, transparent 75%)',
        }}
      />
    </AbsoluteFill>
  )
}

/** A big line of kinetic type with a smaller one under it; in at `start`, out at `end`. */
export const Caption = ({
  title,
  sub,
  start,
  end,
  style,
}: {
  title: ReactNode
  sub?: ReactNode
  start: number
  end: number
  style?: CSSProperties
}) => {
  const f = useCurrentFrame()
  const shown = rise(f, start, 18) * fall(f, end - 12, 12)
  const lift = lerp(f, [start, start + 22], [36, 0])

  return (
    <div style={{ position: 'absolute', opacity: shown, transform: `translateY(${lift}px)`, ...style }}>
      <div style={{ fontFamily: SANS, fontWeight: 800, fontSize: 64, lineHeight: 1.05, color: C.text, letterSpacing: -1.5 }}>
        {title}
      </div>
      {sub !== undefined && (
        <div
          style={{
            fontFamily: SANS,
            fontSize: 28,
            lineHeight: 1.35,
            color: C.dim,
            marginTop: 22,
            opacity: rise(f, start + 8, 18),
          }}
        >
          {sub}
        </div>
      )}
    </div>
  )
}

export const Accent = ({ children, color = C.accent }: { children: ReactNode; color?: string }) => (
  <span style={{ color }}>{children}</span>
)

/** A terminal window: traffic lights, a title, and the session inside. */
export const Window = ({ children, title, style }: { children: ReactNode; title: string; style?: CSSProperties }) => (
  <div
    style={{
      position: 'absolute',
      background: `linear-gradient(180deg, ${C.panelHi}, ${C.panel})`,
      border: `1px solid ${C.edge}`,
      borderRadius: 18,
      boxShadow: '0 40px 120px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.03) inset',
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      ...style,
    }}
  >
    <div style={{ height: 46, display: 'flex', alignItems: 'center', gap: 9, padding: '0 18px', borderBottom: `1px solid ${C.edge}` }}>
      {['#FF5F57', '#FEBC2E', '#28C840'].map(c => (
        <div key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c }} />
      ))}
      <div style={{ flex: 1, textAlign: 'center', fontFamily: SANS, fontSize: 17, color: C.dim, marginRight: 60 }}>{title}</div>
    </div>
    <div style={{ flex: 1, position: 'relative', padding: '22px 30px', fontFamily: MONO, fontSize: 21, color: C.text }}>
      {children}
    </div>
  </div>
)

function time(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))

  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** A button in the bar: its key hint, then its label; `pressed` flashes it. */
const Key = ({ hint, label, pressed, color }: { hint: string; label: string; pressed: number; color?: string }) => (
  <span style={{ display: 'inline-flex', gap: 6, alignItems: 'baseline' }}>
    <span style={{ color: C.faint }}>{hint}:</span>
    <span
      style={{
        color: color ?? C.text,
        padding: '1px 8px',
        borderRadius: 6,
        background: `rgba(183,164,255,${0.28 * pressed})`,
        transform: `scale(${1 + 0.18 * pressed})`,
        display: 'inline-block',
      }}
    >
      {label}
    </span>
  </span>
)

/** The plugin's bar above the prompt. */
export const Bar = ({
  title,
  artist,
  at,
  length,
  isPaused,
  isLiked,
  pressPlay = 0,
  pressLike = 0,
  swap = 1,
}: {
  title: string
  artist: string
  at: number
  length: number
  isPaused: boolean
  isLiked: boolean
  pressPlay?: number
  pressLike?: number
  swap?: number
}) => {
  const done = Math.min(1, at / length)
  const cells = 22
  const filled = Math.round(done * cells)

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 22, whiteSpace: 'nowrap' }}>
      <span style={{ opacity: swap, transform: `translateY(${(1 - swap) * 10}px)`, display: 'inline-flex', gap: 12 }}>
        <span style={{ color: C.accent }}>♫</span>
        <span style={{ fontWeight: 700 }}>{title}</span>
        <span style={{ color: C.dim }}>· {artist}</span>
      </span>
      <span style={{ flex: 1, color: C.faint, overflow: 'hidden' }}>
        <span style={{ color: C.accent }}>{'━'.repeat(filled)}</span>
        {'─'.repeat(cells - filled)}
      </span>
      <span style={{ color: C.dim }}>
        {isPaused ? 'paused · ' : ''}
        {time(at)} / {time(length)}
      </span>
      <Key hint="b" label="⏮" pressed={0} />
      <Key hint="p" label={isPaused ? '▶' : '⏸'} pressed={pressPlay} />
      <Key hint="n" label="⏭" pressed={0} />
      <Key hint="l" label={isLiked ? '♥' : '♡'} pressed={pressLike} color={isLiked ? C.heart : C.text} />
    </div>
  )
}

/** The prompt box: rules above and below, the caret blinking after the text. */
export const Prompt = ({ text, flash = 0 }: { text: string; flash?: number }) => {
  const f = useCurrentFrame()
  const isOn = Math.floor(f / 15) % 2 === 0

  return (
    <div style={{ borderTop: `1px solid ${C.edge}`, borderBottom: `1px solid ${C.edge}`, padding: '14px 0' }}>
      <span style={{ color: C.dim }}>❯ </span>
      <span style={{ background: `rgba(183,164,255,${0.25 * flash})`, borderRadius: 4 }}>
        {text.startsWith('/') ? (
          <>
            <span style={{ color: C.accent }}>{text.split(' ')[0]}</span>
            {text.slice(text.split(' ')[0]?.length ?? 0)}
          </>
        ) : (
          text
        )}
      </span>
      <span style={{ display: 'inline-block', width: 12, height: 26, marginLeft: 2, verticalAlign: -5, background: isOn ? C.text : 'transparent' }} />
    </div>
  )
}

export type Row = { title: string; artist?: string; note?: string }

/** A card in the transcript: a heading, rows with ▶ and +, then buttons. */
export const Card = ({
  heading,
  sub,
  rows,
  buttons,
  shown,
  pressRow = -1,
  pressButton = -1,
  press = 0,
  hasQueue = true,
}: {
  heading: string
  sub?: string
  rows: Row[]
  buttons: string[]
  shown: number
  pressRow?: number
  pressButton?: number
  press?: number
  hasQueue?: boolean
}) => (
  <div
    style={{
      border: `2px solid ${C.accentDeep}`,
      borderRadius: 14,
      padding: '16px 22px',
      opacity: Math.min(1, shown * 1.6),
      transform: `translateY(${(1 - shown) * 24}px)`,
      background: 'rgba(124,103,242,0.05)',
    }}
  >
    <div style={{ color: C.accent, fontWeight: 700 }}>{heading}</div>
    {sub !== undefined && <div style={{ color: C.warm, marginTop: 4 }}>{sub}</div>}
    <div style={{ marginTop: 10 }}>
      {rows.map((r, i) => {
        const seen = Math.max(0, Math.min(1, shown * rows.length * 1.3 - i))
        const isPressed = i === pressRow ? press : 0

        return (
          <div key={r.title} style={{ display: 'flex', gap: 16, lineHeight: 1.7, opacity: seen, transform: `translateX(${(1 - seen) * 18}px)` }}>
            <span style={{ color: C.faint, width: 26, textAlign: 'right' }}>{i + 1}</span>
            <span
              style={{
                color: C.accent,
                background: `rgba(183,164,255,${0.3 * isPressed})`,
                borderRadius: 5,
                padding: '0 4px',
                transform: `scale(${1 + 0.25 * isPressed})`,
                display: 'inline-block',
              }}
            >
              ▶
            </span>
            {hasQueue && <span style={{ color: C.dim }}>+</span>}
            <span style={{ fontWeight: 600 }}>{r.title}</span>
            {r.artist !== undefined && <span style={{ color: C.dim }}>— {r.artist}</span>}
            {r.note !== undefined && <span style={{ color: C.faint }}>· {r.note}</span>}
          </div>
        )
      })}
    </div>
    <div style={{ display: 'flex', gap: 16, marginTop: 14 }}>
      {buttons.map((b, i) => {
        const isPressed = i === pressButton ? press : 0

        return (
          <span
            key={b}
            style={{
              border: `1px solid ${i === 0 ? C.accent : C.edge}`,
              color: i === 0 ? C.accent : C.text,
              borderRadius: 8,
              padding: '4px 14px',
              background: `rgba(183,164,255,${0.08 + 0.3 * isPressed})`,
              transform: `scale(${1 + 0.08 * isPressed})`,
              display: 'inline-block',
              fontSize: 19,
            }}
          >
            {b}
          </span>
        )
      })}
    </div>
  </div>
)

/** Typeahead rows under the prompt: the first one highlighted. */
export const Suggestions = ({ rows, shown, chosen = 0 }: { rows: Row[]; shown: number; chosen?: number }) => (
  <div style={{ marginTop: 8, opacity: shown }}>
    {rows.map((r, i) => (
      <div
        key={r.title}
        style={{
          display: 'flex',
          gap: 18,
          padding: '3px 12px',
          borderRadius: 6,
          background: i === 0 ? `rgba(183,164,255,${0.12 + 0.2 * chosen})` : 'transparent',
          transform: `translateY(${(1 - shown) * (8 + i * 6)}px)`,
        }}
      >
        <span style={{ color: i === 0 ? C.text : C.dim, fontWeight: i === 0 ? 700 : 400, minWidth: 330 }}>{r.title}</span>
        <span style={{ color: C.faint }}>{r.artist}</span>
      </div>
    ))}
  </div>
)

/** The one line by the prompt that each step replaces. */
export const Toast = ({ text, shown }: { text: string; shown: number }) => (
  <div style={{ opacity: shown, color: C.ok, transform: `translateX(${(1 - shown) * -12}px)` }}>✓ {text}</div>
)

/** The key just pressed, shown as a keycap with what it does. */
export const KeyCap = ({ keys, label, shown, style }: { keys: string; label: string; shown: number; style?: CSSProperties }) => (
  <div
    style={{
      position: 'absolute',
      right: 30,
      bottom: 26,
      display: 'flex',
      alignItems: 'center',
      gap: 14,
      opacity: shown,
      transform: `translateY(${(1 - shown) * 16}px) scale(${0.9 + 0.1 * shown})`,
      fontFamily: SANS,
      fontSize: 20,
      color: C.dim,
      ...style,
    }}
  >
    <span
      style={{
        minWidth: 44,
        textAlign: 'center',
        padding: '6px 12px',
        borderRadius: 10,
        border: `1px solid ${C.edge}`,
        borderBottomWidth: 4,
        background: C.panelHi,
        color: C.text,
        fontFamily: MONO,
        fontWeight: 700,
      }}
    >
      {keys}
    </span>
    {label}
  </div>
)

/** A rounded label with an icon, for the privacy scene. */
export const Pill = ({ icon, text, shown }: { icon: ReactNode; text: string; shown: number }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 22,
      padding: '26px 36px',
      borderRadius: 22,
      border: `1px solid ${C.edge}`,
      background: 'rgba(20,24,38,0.75)',
      fontFamily: SANS,
      fontSize: 34,
      fontWeight: 600,
      color: C.text,
      opacity: shown,
      transform: `translateY(${(1 - shown) * 40}px) scale(${0.94 + 0.06 * shown})`,
    }}
  >
    <div style={{ width: 54, height: 54, display: 'grid', placeItems: 'center', borderRadius: 14, background: 'rgba(183,164,255,0.14)' }}>{icon}</div>
    {text}
  </div>
)

const stroke = { fill: 'none', stroke: C.accent, strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export const LockIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24">
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" {...stroke} />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" {...stroke} />
  </svg>
)

export const KeyIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24">
    <circle cx="8" cy="15" r="4" {...stroke} />
    <path d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2" {...stroke} />
  </svg>
)

export const EyeOffIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24">
    <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" {...stroke} />
    <circle cx="12" cy="12" r="2.6" {...stroke} />
    <path d="M4 20L20 4" {...stroke} />
  </svg>
)

export const HandIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24">
    <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-1a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-1a5 5 0 0 1-4.2-2.3L4.5 14.6a1.5 1.5 0 0 1 2.4-1.8L8 14" {...stroke} />
  </svg>
)
