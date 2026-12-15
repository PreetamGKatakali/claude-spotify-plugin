import { expect, test } from 'claude-code/testing'

import { parseRead } from '../src/player/applescript'

test('a playing track reads with its position in seconds and its length from milliseconds', async () => {
  const p = parseRead('playing\tTera Fitoor\tArijit Singh\tAlbum\t29.5\t240000\n')
  expect(p.status).toBe('playing')
  expect(p.title).toBe('Tera Fitoor')
  expect(p.position).toBe(29.5)
  expect(p.duration).toBe(240)
})

test('the track URI comes last', async () => {
  expect(parseRead('playing\tA\tB\tC\t1\t1000\tspotify:track:44LaY2y6wRRlSRjsqbKnuU\n').uri).toBe(
    'spotify:track:44LaY2y6wRRlSRjsqbKnuU',
  )
})

test('a decimal comma in the position still reads', async () => {
  expect(parseRead('paused\tA\tB\tC\t12,75\t1000').position).toBe(12.75)
})

test('closed and stopped read as themselves', async () => {
  expect(parseRead('closed\n').status).toBe('closed')
  expect(parseRead('stopped').status).toBe('stopped')
})
