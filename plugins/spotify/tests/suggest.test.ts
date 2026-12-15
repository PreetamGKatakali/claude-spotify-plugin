import { expect, test } from 'claude-code/testing'

import { cardText, clean, parseReply, readCard } from '../src/suggest/card'

const REPLY = JSON.stringify({
  mood: 'calm focus',
  reason: 'refactoring auth',
  picks: [
    { title: 'Intro', artist: 'The xx', why: 'no lyrics' },
    { title: 'Kiara', artist: 'Bonobo', why: 'steady groove' },
  ],
})

test('a JSON reply becomes a card, and the card reads back from its own text', async () => {
  const card = parseReply(REPLY)
  expect(card).not.toBeNull()
  expect(card?.picks.length).toBe(2)
  expect(readCard(cardText(card!))).toEqual(card)
})

test('JSON wrapped in prose or a code fence still parses', async () => {
  const card = parseReply('Here you go:\n```json\n' + REPLY + '\n```')
  expect(card?.mood).toBe('calm focus')
})

test('picks without a title or an artist are dropped', async () => {
  const card = parseReply(
    JSON.stringify({ mood: 'x', reason: 'y', picks: [{ title: 'Only a title' }, { title: 'A', artist: 'B' }] }),
  )
  expect(card?.picks).toEqual([{ title: 'A', artist: 'B', why: '' }])
})

test('a reply that is not a song list gives no card', async () => {
  expect(parseReply('Sorry, I cannot help with that.')).toBeNull()
  expect(parseReply('{"mood":"x","picks":[]}')).toBeNull()
})

test("clean keeps a field on one line and out of the card's separators", async () => {
  expect(clean('A — B · C\nD')).toBe('A - B - C D')
  expect(clean(42)).toBe('')
})
