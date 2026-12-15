// /suggest-songs' row in the transcript, drawn as a card from the command's own text.
// Logged in, each pick gets ▶ and the card gets Play all, Queue all and Save as playlist;
// logged out, it keeps Find #1 and says how to log in.
import type { On } from 'claude-code'

import { openAndRecheck } from '../player/controller'
import { getAccount, getFound } from '../state'
import { readCard } from '../suggest/card'
import { pickKey, playAll, playOne, queueAll, saveAll } from '../suggest/play-picks'

export function registerCard(on: On): void {
  on(
    'ui.render',
    { component: 'CommandOutput', props: { command: 'suggest-songs' } },
    async ($, e, next) => {
      const card = e.props.isErrored ? null : readCard(e.props.text)
      if (card === null) return next(e)

      const { Box, Text, Button } = $.ui.resolve(e)
      const isLoggedIn = (await getAccount($)) === 'in'
      const found = isLoggedIn ? await getFound($) : {}
      const first = card.picks[0]

      return (
        <Box flexDirection="column" borderStyle="round" borderColor="suggestion" paddingX={1}>
          <Box gap={1}>
            <Text color="suggestion" bold>
              ♫ suggest-songs
            </Text>
            <Text dimColor wrap="truncate-end">
              · {card.reason}
            </Text>
          </Box>
          <Text color="claude">{card.mood}</Text>
          {card.picks.map((pick, i) => {
            const isMissing = found[pickKey(pick)] === ''

            return (
              <Box key={`pick-${i}`} gap={1}>
                <Text dimColor>{String(i + 1).padStart(2, ' ')}</Text>
                {isLoggedIn &&
                  (isMissing ? (
                    <Text dimColor>·</Text>
                  ) : (
                    <Button key={`play-${i}`} plain label="▶" onPress={() => playOne($, pick)} />
                  ))}
                <Box flexShrink={0}>
                  <Text dimColor={isMissing}>
                    {pick.title} <Text dimColor>— {pick.artist}</Text>
                  </Text>
                </Box>
                <Text dimColor wrap="truncate-end">
                  {isMissing ? '· not on Spotify' : pick.why === '' ? '' : `· ${pick.why}`}
                </Text>
              </Box>
            )
          })}
          <Box gap={2} marginTop={1}>
            {isLoggedIn && (
              <Button key="play-all" label="▶ Play all" onPress={() => playAll($, card)} />
            )}
            {isLoggedIn && (
              <Button key="queue-all" label="+ Queue all" onPress={() => queueAll($, card)} />
            )}
            {isLoggedIn && (
              <Button key="save" label="Save as playlist" onPress={() => saveAll($, card)} />
            )}
            {!isLoggedIn && first !== undefined && (
              <Button
                key="find"
                label="Find #1 in Spotify"
                onPress={() =>
                  openAndRecheck(
                    $,
                    `spotify:search:${encodeURIComponent(`${first.title} ${first.artist}`)}`,
                  )
                }
              />
            )}
            <Button
              key="again"
              label="Reroll"
              onPress={() => {
                void $.command.run({ command: 'suggest-songs', args: e.props.args })
              }}
            />
          </Box>
          {!isLoggedIn && (
            <Text dimColor>Log in with /spotify-login to play, queue or save these from here.</Text>
          )}
        </Box>
      )
    },
  ).catch(($, e, next) => next(e))
}
