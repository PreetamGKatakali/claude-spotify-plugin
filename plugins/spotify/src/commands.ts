import type { EngineInterface, On } from 'claude-code'

import { setHidden, setOff } from './player/controller'
import { forgetLiked } from './player/likes'
import { REDIRECT_URI } from './spotify/callback'
import { getClientId, isClientId, login, logout, setClientId } from './spotify/auth'
import { listPlaylists } from './playlists/list'
import { artistSongs, searchSongs } from './songs/list'
import { getAccount, getIsHidden, getIsOff } from './state'
import { cardText, parseReply } from './suggest/card'
import { pickSongs } from './suggest/pick-songs'

/** Called from session.start, before the session takes its first prompt. */
export async function registerCommandSpecs($: EngineInterface): Promise<void> {
  await $.command.register({
    name: 'spotify',
    description: 'Show or hide the Spotify bar above the prompt',
  })
  await $.command.register({
    name: 'spotify-on',
    description: 'Turn the Spotify bar on (stays on in new sessions)',
  })
  await $.command.register({
    name: 'spotify-off',
    description: 'Turn the Spotify bar off and stop checking Spotify (stays off in new sessions)',
  })
  await $.command.register({
    name: 'spotify-login',
    description: 'Log in to Spotify for the ♡, playing picks and your playlists (first time: /spotify-login <client-id>)',
    argumentHint: '[client-id]',
  })
  await $.command.register({
    name: 'spotify-logout',
    description: 'Log out of Spotify and remove the token from the Keychain',
  })
  await $.command.register({
    name: 'spotify-playlists',
    description: 'List your Spotify playlists and play one (narrow it: /spotify-playlists <word>)',
    argumentHint: '[word]',
  })
  await $.command.register({
    name: 'spotify-search',
    description: 'Search Spotify for songs, then play or queue one',
    argumentHint: '<song, artist or words>',
  })
  await $.command.register({
    name: 'spotify-artist',
    description: "An artist's songs on Spotify, to play or queue (no name: the artist playing now)",
    argumentHint: '[artist]',
  })
  await $.command.register({
    name: 'suggest-songs',
    description: 'Claude picks songs that fit what you are working on (preview)',
    argumentHint: '[mood]',
  })
}

function say(text: string) {
  return { text, isTextDisplayOnly: true } as const
}

const SETUP = [
  'To connect Spotify (one time, needs Premium):',
  '1. Open https://developer.spotify.com/dashboard and click Create app.',
  `2. Give it any name and description. Redirect URI: ${REDIRECT_URI} (exactly). Tick Web API if asked. Save.`,
  '3. Copy the app\'s Client ID and run: /spotify-login <client-id>',
  'The Client ID is not a secret. Your login token is kept in the macOS Keychain.',
].join('\n')

export function registerCommandHandlers(on: On): void {
  on('command.run', { command: 'spotify' }, async $ => {
    if (await getIsOff($)) {
      await setOff($, false)
      return say('Spotify bar is back on. /spotify-off turns it off again.')
    }
    const hidden = !(await getIsHidden($))
    await setHidden($, hidden)

    return say(
      hidden
        ? 'Spotify bar hidden; the track now shows in the status line. Run /spotify to bring the bar back.'
        : 'Spotify bar is back above the prompt.',
    )
  })

  on('command.run', { command: 'spotify-on' }, async $ => {
    const wasOn = !(await getIsOff($)) && !(await getIsHidden($))
    await setOff($, false)

    return say(wasOn ? 'Spotify bar is already on.' : 'Spotify bar is on above the prompt.')
  })

  on('command.run', { command: 'spotify-off' }, async $ => {
    await setOff($, true)

    return say(
      'Spotify bar is off and Spotify is no longer checked. It stays off in new sessions until you run /spotify-on.',
    )
  })

  on('command.run', { command: 'spotify-login' }, async ($, e) => {
    const arg = e.args.trim()
    if (arg !== '') {
      if (!isClientId(arg)) return say(`That doesn't look like a Client ID.\n\n${SETUP}`)
      await setClientId($, arg)
    }
    const clientId = await getClientId($)
    if (clientId === null) return say(SETUP)
    if ((await getAccount($)) === 'waiting') {
      return say('A Spotify login is already open in your browser. Finish it there (it waits up to 5 minutes).')
    }
    // The login outlives this command: the reply comes back as a toast.
    void (async () => {
      const done = await login($, clientId)
      await forgetLiked($)
      void $.ui.toast(done.text)
    })()

    return say('Opening Spotify in your browser. Approve there, and the bar\'s ♡ starts working.')
  })

  on('command.run', { command: 'spotify-logout' }, async $ => {
    await logout($)
    await forgetLiked($)

    return say('Logged out of Spotify, and the token is removed from the Keychain. You can also remove the app\'s access in your Spotify account settings.')
  })

  // For the person alone: their playlist names and searches stay out of the model's requests.
  on('command.run', { command: 'spotify-playlists' }, async ($, e) => say(await listPlaylists($, e.args)))
  on('command.run', { command: 'spotify-search' }, async ($, e) => say(await searchSongs($, e.args)))
  on('command.run', { command: 'spotify-artist' }, async ($, e) => say(await artistSongs($, e.args)))

  on('command.run', { command: 'suggest-songs' }, async ($, e) => {
    const picked = await pickSongs($, e.args.trim())
    if ('failure' in picked) {
      return say(
        picked.failure === 'nothing-to-read'
          ? 'Nothing to read yet. Start on a task, or name a mood: /suggest-songs calm focus'
          : `Claude couldn't pick songs this time (${picked.failure}). Try again.`,
      )
    }
    const card = parseReply(picked.raw)
    if (card === null) {
      return say("Claude's answer didn't come back as a song list. Try /suggest-songs again.")
    }

    // Not display-only: the model reads the picks too, so you can talk about them.
    return { text: cardText(card) }
  })
}
