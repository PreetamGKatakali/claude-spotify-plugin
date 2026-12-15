// The operating system the session runs on, as the engine reports it; asked once.
import type { EngineInterface } from 'claude-code'

/** `wsl` is Linux under Windows: Linux programs, with the browser and Spotify on Windows. */
export type Os = 'macos' | 'windows' | 'linux' | 'wsl' | 'unknown'

let known: Os | undefined

export async function osOf($: EngineInterface): Promise<Os> {
  if (known !== undefined) return known
  const info = await $.session.info().catch(() => null)
  if (info === null) return 'unknown'
  const platform = info.platform
  known =
    platform === 'macos' || platform === 'windows' || platform === 'linux' || platform === 'wsl'
      ? platform
      : 'unknown'

  return known
}

/** Forgets the answer, so the next call asks again (tests switch systems between cases). */
export function forgetOs(): void {
  known = undefined
}
