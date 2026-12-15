// The row above the prompt: the track and its controls, or one line saying what's wrong.
import type { On } from 'claude-code'

import { AUTOMATION_SETTINGS_URL } from '../player/applescript'
import { barSourceOf } from '../player/backend'
import { control, openAndRecheck, openSpotifyAndRecheck, poll, setHidden } from '../player/controller'
import { toggleLike } from '../player/likes'
import { isLikeable } from '../spotify/library'
import { getAccount, getIsHidden, getIsOff, getLiked, getPlayer } from '../state'

const BAR_WIDE = 22
const BAR_NARROW = 14

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Progress bar cells for this width: drop the bar first, then the artist. */
function barWidthFor(columns: number): number {
  if (columns >= 110) return BAR_WIDE
  if (columns >= 90) return BAR_NARROW
  return 0
}

export function registerBand(on: On): void {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await getIsOff($)) || (await getIsHidden($))) return next(e)
    const p = await getPlayer($)
    if (p.status === 'loading') return next(e)

    const { Box, Text, Button } = $.ui.resolve(e)

    if (p.status === 'closed') {
      return (
        <Box gap={2}>
          <Text dimColor>♫ Spotify isn't running.</Text>
          <Button
            key="open"
            plain
            hotkey="o"
            label="Open Spotify"
            onPress={() => openSpotifyAndRecheck($)}
          />
          <Button key="hide" plain hotkey="h" label="Hide" onPress={() => setHidden($, true)} />
        </Box>
      )
    }

    if (p.status === 'denied') {
      return (
        <Box gap={2}>
          <Text>
            <Text color="warning">♫ </Text>
            This terminal can't control Spotify yet.
            <Text dimColor> System Settings › Privacy & Security › Automation</Text>
          </Text>
          <Button
            key="settings"
            plain
            hotkey="s"
            label="Open settings"
            onPress={() => openAndRecheck($, AUTOMATION_SETTINGS_URL)}
          />
          <Button key="retry" plain hotkey="r" label="Retry" onPress={() => poll($)} />
        </Box>
      )
    }

    if (p.status === 'login') {
      return (
        <Box gap={2}>
          <Text dimColor>♫ Log in to Spotify to see what's playing here.</Text>
          <Button
            key="login"
            plain
            hotkey="i"
            label="Log in"
            onPress={() => {
              void $.command.run({ command: 'spotify-login', args: '' })
            }}
          />
          <Button key="hide" plain hotkey="h" label="Hide" onPress={() => setHidden($, true)} />
        </Box>
      )
    }

    if (p.status === 'error') {
      return (
        <Box gap={2}>
          <Text dimColor wrap="truncate-end">
            ♫ Couldn't read Spotify: {p.error}
          </Text>
          <Button key="retry" plain hotkey="r" label="Retry" onPress={() => poll($)} />
        </Box>
      )
    }

    if (p.status === 'stopped') {
      return (
        <Box gap={2}>
          <Text dimColor>
            {(await barSourceOf($)) === 'web'
              ? '♫ Nothing is playing on Spotify.'
              : '♫ Spotify is open. Nothing is playing.'}
          </Text>
          <Button
            key="toggle"
            plain
            hotkey="p"
            label="Play"
            onPress={() => control($, 'playpause')}
          />
        </Box>
      )
    }

    const isPlaying = p.status === 'playing'
    const isLoggedIn = (await getAccount($)) === 'in'
    const liked = await getLiked($)
    const isLiked = isLoggedIn && liked.uri === p.uri && liked.state === 'liked'
    const columns = e.props.bodyColumns
    const barWidth = barWidthFor(columns)
    const filled =
      p.duration > 0 ? Math.min(barWidth, Math.round((p.position / p.duration) * barWidth)) : 0

    return (
      <Box gap={1}>
        <Text color={isPlaying ? 'claude' : 'inactive'}>♫</Text>
        <Box flexShrink={1}>
          <Text wrap="truncate-end" dimColor={!isPlaying}>
            <Text bold>{p.title}</Text>
            {columns >= 70 && p.artist !== '' && <Text dimColor> · {p.artist}</Text>}
          </Text>
        </Box>
        {barWidth > 0 && (
          <Text>
            <Text color={isPlaying ? 'suggestion' : 'inactive'}>{'━'.repeat(filled)}</Text>
            <Text color="inactive">{'─'.repeat(barWidth - filled)}</Text>
          </Text>
        )}
        <Text dimColor>
          {isPlaying
            ? `${clock(p.position)} / ${clock(p.duration)}`
            : `paused · ${clock(p.position)}`}
        </Text>
        <Box flexGrow={1} />
        <Button
          key="prev"
          plain
          hotkey="b"
          label="⏮"
          onPress={() => control($, 'previous track')}
        />
        <Button
          key="toggle"
          plain
          hotkey="p"
          label={isPlaying ? '⏸' : '▶'}
          onPress={() => control($, 'playpause')}
        />
        <Button key="next" plain hotkey="n" label="⏭" onPress={() => control($, 'next track')} />
        {isLikeable(p.uri) && (
          <Button
            key="like"
            plain
            hotkey="l"
            label={isLiked ? '♥' : '♡'}
            dimColor={!isLoggedIn}
            onPress={() => toggleLike($, p.uri)}
          />
        )}
      </Box>
    )
  })
}
