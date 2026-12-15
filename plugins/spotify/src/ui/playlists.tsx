// /spotify-playlists' row in the transcript, drawn as a card from the command's own text:
// ▶ beside each playlist, and Refresh.
import type { On } from 'claude-code'

import { playPlaylist, readList, songs } from '../playlists/list'

export function registerPlaylistsCard(on: On): void {
  on(
    'ui.render',
    { component: 'CommandOutput', props: { command: 'spotify-playlists' } },
    async ($, e, next) => {
      const list = e.props.isErrored ? null : readList(e.props.text)
      if (list === null) return next(e)

      const { Box, Text, Button } = $.ui.resolve(e)

      return (
        <Box flexDirection="column" borderStyle="round" borderColor="suggestion" paddingX={1}>
          <Text color="suggestion" bold>
            {list.heading}
          </Text>
          {list.rows.map((playlist, i) => (
            <Box key={`row-${i}`} gap={1}>
              <Text dimColor>{String(i + 1).padStart(2, ' ')}</Text>
              <Button key={`playlist-${i}`} plain label="▶" onPress={() => playPlaylist($, playlist)} />
              <Text wrap="truncate-end">{playlist.name}</Text>
              <Box flexShrink={0}>
                <Text dimColor>{playlist.count === null ? '' : `· ${songs(playlist.count)}`}</Text>
              </Box>
            </Box>
          ))}
          <Box gap={2} marginTop={1}>
            <Button
              key="refresh"
              label="Refresh"
              onPress={() => {
                void $.command.run({ command: 'spotify-playlists', args: e.props.args })
              }}
            />
          </Box>
          {list.note !== '' && <Text dimColor>{list.note}</Text>}
        </Box>
      )
    },
  ).catch(($, e, next) => next(e))
}
