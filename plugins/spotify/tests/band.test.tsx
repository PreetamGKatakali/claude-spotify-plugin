import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { AccountStatus, Liked, Player } from '../types'

const URI = 'spotify:track:44LaY2y6wRRlSRjsqbKnuU'
const PLAYING: Player = {
  status: 'playing',
  title: 'Tera Fitoor',
  artist: 'Arijit Singh',
  album: 'Genius',
  uri: URI,
  position: 72,
  duration: 271,
  error: '',
}

const BAND = {
  plugin: 'spotify',
  surface: 'terminal',
  component: 'AbovePrompt',
  props: {
    bodyColumns: 120,
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 4,
    scroll: { offset: 0, bodyRows: 4 },
    view: {},
  },
} as const

// The kit stands for the engine's state: answer each key as a session would hold it.
function seed(on: On, player: Player, account: AccountStatus, liked: Liked): void {
  const held: Record<string, unknown> = {
    player: { shape: 'player-2', value: player },
    account,
    liked,
  }
  on('state.get', (_, e) => ({ value: { value: held[e.key], version: e.key in held ? 1 : 0 } }))
}

test('logged out: the heart shows empty and dim', async ($, on) => {
  seed(on, PLAYING, 'out', { uri: '', state: 'unknown' })
  const ui = await $.ui.mount(BAND)
  const heart = await ui.find({ key: 'like' })
  expect(heart?.props.label).toBe('♡')
  expect(heart?.props.dimColor).toBe(true)
  await ui.unmount()
})

test('logged in and liked: the heart is full', async ($, on) => {
  seed(on, PLAYING, 'in', { uri: URI, state: 'liked' })
  const ui = await $.ui.mount(BAND)
  const heart = await ui.find({ key: 'like' })
  expect(heart?.props.label).toBe('♥')
  expect(heart?.props.dimColor).toBe(false)
  await ui.unmount()
})

test('liked answer for another track does not fill the heart', async ($, on) => {
  seed(on, PLAYING, 'in', { uri: 'spotify:track:other', state: 'liked' })
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'like' }))?.props.label).toBe('♡')
  await ui.unmount()
})

test('a local file gets no heart, and the controls stay', async ($, on) => {
  seed(on, { ...PLAYING, uri: 'spotify:local:a:b:c:200' }, 'in', { uri: '', state: 'unknown' })
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ key: 'like' })).toBeUndefined()
  expect(await ui.find({ key: 'next' })).toBeDefined()
  await ui.unmount()
})
