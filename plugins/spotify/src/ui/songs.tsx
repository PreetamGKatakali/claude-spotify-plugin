// /spotify-search's and /spotify-artist's rows in the transcript, drawn as a card from the
// command's own text: ▶ and + beside each song, then Play all, Queue all and (for an
// artist) Play artist.
import type { ClientElements, EngineInterface, On } from 'claude-code'

import { playArtist, playList, playSong, queueList, queueSong, readSongs } from '../songs/list'
import type { SongList } from '../songs/list'

type Drawn = Pick<ClientElements, 'Box' | 'Text' | 'Button'>

function songsCard($: EngineInterface, { Box, Text, Button }: Drawn, list: SongList) {
  const artist = list.artist

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="suggestion" paddingX={1}>
      <Text color="suggestion" bold>
        {list.heading}
      </Text>
      {list.rows.map((track, i) => (
        <Box key={`row-${i}`} gap={1}>
          <Text dimColor>{String(i + 1).padStart(2, ' ')}</Text>
          <Button key={`song-${i}`} plain label="▶" onPress={() => playSong($, track)} />
          <Button key={`queue-${i}`} plain label="+" onPress={() => queueSong($, track)} />
          <Text wrap="truncate-end">
            {track.name} <Text dimColor>— {track.artists.join(', ')}</Text>
          </Text>
        </Box>
      ))}
      <Box gap={2} marginTop={1}>
        <Button key="play-all" label="▶ Play all" onPress={() => playList($, list.rows)} />
        <Button key="queue-all" label="+ Queue all" onPress={() => queueList($, list.rows)} />
        {artist !== null && (
          <Button key="play-artist" label={`▶ Play ${artist.name}`} onPress={() => playArtist($, artist)} />
        )}
      </Box>
      {list.note !== '' && <Text dimColor>{list.note}</Text>}
    </Box>
  )
}

// Two hooks with the command spelled out, so the plugin's validation can name each.
export function registerSongsCards(on: On): void {
  on('ui.render', { component: 'CommandOutput', props: { command: 'spotify-search' } }, async ($, e, next) => {
    const list = e.props.isErrored ? null : readSongs(e.props.text)

    return list === null ? next(e) : songsCard($, $.ui.resolve(e), list)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'CommandOutput', props: { command: 'spotify-artist' } }, async ($, e, next) => {
    const list = e.props.isErrored ? null : readSongs(e.props.text)

    return list === null ? next(e) : songsCard($, $.ui.resolve(e), list)
  }).catch(($, e, next) => next(e))
}
