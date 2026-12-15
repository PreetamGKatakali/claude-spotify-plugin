export type PlayerStatus =
  | 'loading'
  | 'playing'
  | 'paused'
  | 'stopped'
  | 'closed'
  | 'denied'
  | 'error'
  /** The bar reads Spotify through the Web API here, and nobody is logged in. */
  | 'login'

export type Player = {
  status: PlayerStatus
  title: string
  artist: string
  album: string
  /** The track's Spotify URI (`spotify:track:…`; `spotify:local:…` for a local file). */
  uri: string
  /** Seconds into the track. */
  position: number
  /** Track length in seconds. */
  duration: number
  /** Why the last read failed, when `status` is `error`. */
  error: string
}

/** The Spotify login (Web API): `waiting` while the browser login is open. */
export type AccountStatus = 'out' | 'waiting' | 'in'

/** Whether `uri` is in the person's Liked Songs; `unknown` until Spotify answers. */
export type Liked = { uri: string; state: 'unknown' | 'liked' | 'not-liked' }

/**
 * Picks looked up on Spotify, by `pickKey` ("title — artist"): the track URI, or '' when
 * Spotify has no match. A pick not looked up yet has no entry.
 */
export type Found = Record<string, string>

declare module 'claude-code' {
  interface PluginState {
    spotify: {
      player: Shaped<Player>
      /** Bar folded into the status line for this session (/spotify, the bar's Hide). */
      isHidden: boolean
      /** Everything off, Spotify not polled; kept across sessions (/spotify-off). */
      isOff: boolean
      account: AccountStatus
      liked: Liked
      found: Found
    }
  }
}
