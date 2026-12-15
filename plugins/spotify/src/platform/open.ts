// Opens a link: an https one in the browser, a spotify: one in the Spotify app. Each
// operating system has its own command for it.
import type { EngineInterface } from 'claude-code'

import { osOf } from './os'
import type { Os } from './os'

const TIMEOUT_MS = 10_000

/** The commands that open `target`, to try in order. */
export function openersFor(os: Os, target: string): string[][] {
  if (os === 'macos') return [['open', target]]
  // url.dll hands the link to the program registered for it: the default browser for https.
  if (os === 'windows') return [['rundll32.exe', 'url.dll,FileProtocolHandler', target]]
  // wslview (from wslu) opens it on the Windows side; explorer.exe is there without wslu.
  if (os === 'wsl') return [['wslview', target], ['explorer.exe', target]]

  return [['xdg-open', target]]
}

/** Opens `target`; false when no command could. */
export async function openTarget($: EngineInterface, target: string): Promise<boolean> {
  for (const argv of openersFor(await osOf($), target)) {
    const ran = await $.process.run(argv, { timeoutMs: TIMEOUT_MS }).catch(() => null)
    // explorer.exe can exit 1 even after opening the link, so starting at all counts.
    if (ran !== null && (ran.exitCode === 0 || argv[0] === 'explorer.exe')) return true
  }

  return false
}

/** Opens the Spotify app; on macOS `isBackground` leaves it behind the terminal. */
export async function openSpotifyApp($: EngineInterface, isBackground = false): Promise<boolean> {
  if ((await osOf($)) !== 'macos') return openTarget($, 'spotify:')
  const ran = await $.process
    .run(['open', ...(isBackground ? ['-g'] : []), '-a', 'Spotify'], { timeoutMs: TIMEOUT_MS })
    .catch(() => null)

  return ran?.exitCode === 0
}
