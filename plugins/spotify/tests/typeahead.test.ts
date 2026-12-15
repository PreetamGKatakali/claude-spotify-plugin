import { expect, test } from 'claude-code/testing'

import { forgetTypeahead, lineAfterTaking, offerFor, songChoices, suggestionsFor, typedQuery } from '../src/songs/typeahead'
import type { Choice, Looked, Needs, Typed } from '../src/songs/typeahead'

/** The box with the cursor at the end, and the token as the engine cuts it. */
function box(text: string) {
  const start = text.search(/\S+$/)

  return { text, cursor: text.length, start: start === -1 ? text.length : start }
}

test('only the words after /spotify-search or /spotify-artist are read, from two letters', () => {
  expect(typedQuery(box('/spotify-search thu hi'))).toEqual({
    command: '/spotify-search',
    kind: 'song',
    words: 'thu hi',
    before: 'thu ',
  })
  expect(typedQuery(box('/spotify-artist arij'))?.kind).toBe('artist')
  expect(typedQuery(box('/spotify-search t'))).toBeNull()
  expect(typedQuery(box('/spotify-searc'))).toBeNull()
  expect(typedQuery(box('play /spotify-search tum'))).toBeNull()
  expect(typedQuery(box('/suggest-songs calm focus'))).toBeNull()
})

test('a row writes the rest of the line when the earlier words start it, else the whole line', () => {
  const choice = { label: 'Tum Hi Ho', description: 'Arijit Singh', line: 'Tum Hi Ho Arijit Singh' }

  const fits = box('/spotify-search tum hi')
  const rest = offerFor(fits, typedQuery(fits)!, choice)
  expect(rest.suggestion).toEqual({ text: 'Hi Ho Arijit Singh', label: 'Tum Hi Ho', description: 'Arijit Singh' })
  expect(rest.after).toBe('/spotify-search tum Hi Ho Arijit Singh')

  const typo = box('/spotify-search thu hi')
  const whole = offerFor(typo, typedQuery(typo)!, choice)
  expect(whole.suggestion.text).toBe('Tum Hi Ho Arijit Singh')
  expect(whole.after).toBe('/spotify-search thu Tum Hi Ho Arijit Singh')
  expect(whole.line).toBe('/spotify-search Tum Hi Ho Arijit Singh')
})

test('song rows show the title with its artists, each song once', () => {
  expect(
    songChoices([
      { uri: 'spotify:track:t1', name: 'Tum Hi Ho', artists: ['Arijit Singh'] },
      { uri: 'spotify:track:t1b', name: 'Tum Hi Ho', artists: ['Arijit Singh'] },
      { uri: 'spotify:track:t2', name: 'Tu Hi Hai', artists: ['Rahat Fateh Ali Khan', 'Pritam'] },
    ]),
  ).toEqual([
    { label: 'Tum Hi Ho', description: 'Arijit Singh', line: 'Tum Hi Ho Arijit Singh' },
    { label: 'Tu Hi Hai', description: 'Rahat Fateh Ali Khan, Pritam', line: 'Tu Hi Hai Rahat Fateh Ali Khan' },
  ])
})

const TUM: Choice = { label: 'Tum Hi Ho', description: 'Arijit Singh', line: 'Tum Hi Ho Arijit Singh' }

/** Stand-ins for the login, the pause and Spotify: each pause waits for `release`. */
function fakeNeeds(options: { isLoggedIn?: boolean; answer?: Looked } = {}) {
  const asked: Typed[] = []
  const held: Array<() => void> = []
  const needs: Needs = {
    isLoggedIn: async () => options.isLoggedIn ?? true,
    pause: () => new Promise(resolve => held.push(resolve)),
    lookUp: async typed => {
      asked.push(typed)
      return options.answer ?? { choices: [TUM] }
    },
  }
  const release = async () => {
    // Let each started call reach its pause, then end every pause.
    for (let i = 0; i < 5; i++) await Promise.resolve()
    held.splice(0).forEach(go => go())
  }

  return { needs, asked, release }
}

test('a pause in typing asks Spotify; taking the row sets the whole line', async () => {
  forgetTypeahead()
  const { needs, asked, release } = fakeNeeds()

  const asking = suggestionsFor(needs, box('/spotify-search thu hi'))
  await release()
  const rows = await asking

  expect(asked.map(t => t.words)).toEqual(['thu hi'])
  expect(rows).toEqual([{ text: 'Tum Hi Ho Arijit Singh', label: 'Tum Hi Ho', description: 'Arijit Singh' }])
  // The engine writes the row over "hi"; the line is then set right, the typo gone.
  expect(lineAfterTaking('/spotify-search thu Tum Hi Ho Arijit Singh ')).toBe('/spotify-search Tum Hi Ho Arijit Singh')
  expect(lineAfterTaking('/spotify-search thu Tum Hi Ho Arijit Singh')).toBeNull()

  // The same words again are answered from memory, with no pause.
  expect((await suggestionsFor(needs, box('/spotify-search thu hi'))).length).toBe(1)
  expect(asked.length).toBe(1)
})

test('keys typed in a row ask Spotify once, for the last words', async () => {
  forgetTypeahead()
  const { needs, asked, release } = fakeNeeds()

  const first = suggestionsFor(needs, box('/spotify-search tu'))
  const second = suggestionsFor(needs, box('/spotify-search tum'))
  await release()

  expect(await first).toEqual([])
  expect((await second).length).toBe(1)
  expect(asked.map(t => t.words)).toEqual(['tum'])
})

test('a row that already fits leaves the line as it is', async () => {
  forgetTypeahead()
  const { needs, release } = fakeNeeds({ answer: { choices: [{ label: 'Arijit Singh', description: 'artist', line: 'Arijit Singh' }] } })

  const asking = suggestionsFor(needs, box('/spotify-artist arij'))
  await release()
  expect((await asking)[0]?.text).toBe('Arijit Singh')
  expect(lineAfterTaking('/spotify-artist Arijit Singh')).toBeNull()
})

test('logged out, or elsewhere in the prompt, nothing is suggested and Spotify is not asked', async () => {
  forgetTypeahead()
  const out = fakeNeeds({ isLoggedIn: false })
  expect(await suggestionsFor(out.needs, box('/spotify-search tum hi'))).toEqual([])
  const elsewhere = fakeNeeds()
  expect(await suggestionsFor(elsewhere.needs, box('please fix the tests'))).toEqual([])
  expect(out.asked.length + elsewhere.asked.length).toBe(0)
})

test('a search cut short (the next key, offline) leaves typing again free to ask', async () => {
  forgetTypeahead()
  const { needs, asked, release } = fakeNeeds({ answer: { isRateLimited: false } })

  const cut = suggestionsFor(needs, box('/spotify-search tum'))
  await release()
  expect(await cut).toEqual([])

  const again = suggestionsFor(needs, box('/spotify-search tu'))
  await release()
  await again
  expect(asked.map(t => t.words)).toEqual(['tum', 'tu'])
})

test('after Spotify rate-limits a search, suggestions rest for a minute', async () => {
  forgetTypeahead()
  const { needs, asked, release } = fakeNeeds({ answer: { isRateLimited: true } })

  const failing = suggestionsFor(needs, box('/spotify-search tum'))
  await release()
  expect(await failing).toEqual([])

  const resting = suggestionsFor(needs, box('/spotify-search tum hi'))
  await release()
  expect(await resting).toEqual([])
  expect(asked.length).toBe(1)
})
