// The bar's heart: whether the playing track is in Liked Songs, and toggling it.
import type { EngineInterface } from 'claude-code'

import { isInLibrary, isLikeable, setInLibrary } from '../spotify/library'
import { getAccount, getLiked, NO_LIKED, setLiked } from '../state'

/** Asks Spotify about `uri` once per track: call it on every poll, it returns early. */
export async function trackLiked($: EngineInterface, uri: string): Promise<void> {
  const known = await getLiked($)
  if (known.uri === uri) return
  if (!isLikeable(uri) || (await getAccount($)) !== 'in') {
    await setLiked($, () => ({ ...NO_LIKED, uri }))
    return
  }
  await setLiked($, () => ({ uri, state: 'unknown' }))
  const answer = await isInLibrary($, uri)
  // Keep the answer only if the track hasn't changed while Spotify answered.
  await setLiked($, cur =>
    cur.uri !== uri ? cur : { uri, state: answer.ok ? (answer.isLiked ? 'liked' : 'not-liked') : 'unknown' },
  )
}

/** Forgets what is known, so the next poll asks again (after a login or logout). */
export async function forgetLiked($: EngineInterface): Promise<void> {
  await setLiked($, () => NO_LIKED)
}

export async function toggleLike($: EngineInterface, uri: string): Promise<void> {
  if ((await getAccount($)) !== 'in') {
    void $.ui.toast('Log in with /spotify-login to like songs from here.')
    return
  }
  if (!isLikeable(uri)) return
  const known = await getLiked($)
  const isLiked = !(known.uri === uri && known.state === 'liked')
  // Fill or empty the heart at once; put it back if Spotify says no.
  await setLiked($, () => ({ uri, state: isLiked ? 'liked' : 'not-liked' }))
  const done = await setInLibrary($, uri, isLiked)
  if (done.ok) {
    void $.ui.toast(isLiked ? 'Added to Liked Songs.' : 'Removed from Liked Songs.')
    return
  }
  await setLiked($, cur => (cur.uri === uri ? known : cur))
  void $.ui.toast(`Couldn't update Liked Songs: ${done.problem}.`)
}
