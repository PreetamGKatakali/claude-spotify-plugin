import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const TEXT = [
  '♫ focused, steady, low-vocal coding',
  'Read from this session: building a Spotify mod',
  '',
  '1. Time — Hans Zimmer · slow build for deep focus',
  '2. Awake — Tycho · warm instrumental flow state',
].join('\n')

const SITE = { plugin: 'spotify', component: 'CommandOutput' } as const

// How the row's text has been seen to arrive, or could.
const VARIANTS = {
  'is exactly what the command returned': TEXT,
  'carries the plugin name': `spotify: ${TEXT}`,
  'is indented': TEXT.split('\n')
    .map(line => `   ${line}`)
    .join('\n'),
  'has escaped list numbers': TEXT.replace(/^(\d+)\./gm, '$1\\.'),
}

for (const surface of ['terminal', 'desktop'] as const) {
  for (const [how, text] of Object.entries(VARIANTS)) {
    test(`${surface}: the card draws when the row text ${how}`, async $ => {
      const ui = await $.ui.mount({
        ...SITE,
        surface,
        props: { command: 'suggest-songs', args: '', text, isErrored: false },
      })
      expect(await ui.find({ key: 'again' })).toBeDefined()
      expect(await ui.find({ key: 'find' })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /Hans Zimmer/ })).toBeDefined()
      await ui.unmount()
    })
  }

  test(`${surface}: a message row stays plain`, async $ => {
    const ui = await $.ui.mount({
      ...SITE,
      surface,
      props: {
        command: 'suggest-songs',
        args: '',
        text: 'Nothing to read yet.',
        isErrored: false,
      },
    })
    expect(await ui.find({ key: 'again' })).toBeUndefined()
    await ui.unmount()
  })
}

// Logged in: each pick gets ▶, the card gets Play all, Queue all and Save; a pick Spotify
// lacks is marked and loses its ▶.
function seedLoggedIn(on: On, found: Record<string, string>): void {
  const held: Record<string, unknown> = { account: 'in', found }
  on('state.get', (_, e) => ({ value: { value: held[e.key], version: e.key in held ? 1 : 0 } }))
}

test('logged in: play buttons replace Find #1', async ($, on) => {
  seedLoggedIn(on, {})
  const ui = await $.ui.mount({
    ...SITE,
    surface: 'terminal',
    props: { command: 'suggest-songs', args: '', text: TEXT, isErrored: false },
  })
  for (const key of ['play-0', 'play-1', 'play-all', 'queue-all', 'save', 'again']) {
    expect(await ui.find({ key })).toBeDefined()
  }
  expect(await ui.find({ key: 'find' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /spotify-login/ })).toBeUndefined()
  await ui.unmount()
})

test('logged in: a pick Spotify lacks says so and has no play button', async ($, on) => {
  seedLoggedIn(on, { 'Awake — Tycho': '', 'Time — Hans Zimmer': 'spotify:track:time' })
  const ui = await $.ui.mount({
    ...SITE,
    surface: 'terminal',
    props: { command: 'suggest-songs', args: '', text: TEXT, isErrored: false },
  })
  expect(await ui.find({ key: 'play-0' })).toBeDefined()
  expect(await ui.find({ key: 'play-1' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /not on Spotify/ })).toBeDefined()
  await ui.unmount()
})

test('logged out: Find #1 and the login hint stay', async $ => {
  const ui = await $.ui.mount({
    ...SITE,
    surface: 'terminal',
    props: { command: 'suggest-songs', args: '', text: TEXT, isErrored: false },
  })
  expect(await ui.find({ key: 'find' })).toBeDefined()
  expect(await ui.find({ key: 'play-all' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /spotify-login/ })).toBeDefined()
  await ui.unmount()
})
