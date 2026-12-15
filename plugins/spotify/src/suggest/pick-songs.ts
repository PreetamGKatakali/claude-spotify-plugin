import type { EngineInterface } from 'claude-code'

import { completePrompt, forkPrompt, PICKS_SCHEMA } from './prompts'

const RECENT_ROWS = 30
const ROW_CHARS = 300
const WORK_CHARS = 6000
const FALLBACK_MODEL = 'haiku'

export type Picked = { raw: string } | { failure: string }

/** The newest rows of the session as short plain lines, oldest first. */
async function recentWork($: EngineInterface): Promise<string> {
  const rows = await $.session.messages({ last: RECENT_ROWS })
  if (!Array.isArray(rows)) return ''
  const lines: string[] = []
  for (const row of rows) {
    const text = row.text.replace(/\s+/g, ' ').trim().slice(0, ROW_CHARS)
    const tools = row.toolUses.map(use => use.tool).join(', ')
    if (text !== '') lines.push(`${row.role}: ${text}`)
    if (tools !== '') lines.push(`${row.role} used tools: ${tools}`)
  }

  return lines.join('\n').slice(-WORK_CHARS)
}

/**
 * Asks for the picks. A fork comes first: it sees the whole session and shares its prompt
 * cache. Where there is no fork to share (`nothing-to-fork`), the recent rows go to Haiku.
 * `failure` is `nothing-to-read` when there is neither history nor a mood to go on.
 */
export async function pickSongs($: EngineInterface, ask: string): Promise<Picked> {
  const forked = await $.model.fork({ prompt: forkPrompt(ask), effort: 'low' })
  if (forked.isAnswered) return { raw: forked.text }
  if (forked.reason !== 'nothing-to-fork') return { failure: forked.reason }

  const work = await recentWork($).catch(() => '')
  if (work === '' && ask === '') return { failure: 'nothing-to-read' }
  const done = await $.model
    .complete({
      model: FALLBACK_MODEL,
      prompt: completePrompt(work, ask),
      maxTokens: 1500,
      schema: PICKS_SCHEMA,
    })
    .catch(() => null)
  if (done === null) return { failure: 'the model call was refused' }

  return done.isAnswered ? { raw: done.text } : { failure: done.reason }
}
