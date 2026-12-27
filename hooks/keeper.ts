// Saves each exchange after Claude has replied, so a reply never waits for it. A separate model call works out what to
// record, and the records script checks and saves it.
import type { EngineInterface } from 'claude-code'

import type { Lesson, Notes } from '../types'

const KEEPER = 'sonnet'
let guide = ''

/** What's ready for the next reply: the note for the teacher, and what the researcher needs to know. */
export type Ready = { note: string; notes: Notes | null; goal: string; researched: boolean }

export async function script($: EngineInterface, args: string[], stdin?: string): Promise<Record<string, unknown>> {
  const r = await $.process.run(['node', `${$.plugin.root}/scripts/maestro.mjs`, ...args], { ...(stdin && { stdin }), timeoutMs: 15000 })
  if (r.exitCode !== 0) throw new Error(r.stderr.trim() || 'The records script failed.')
  return JSON.parse(r.stdout) as Record<string, unknown>
}

/** The note for the teacher's next reply, with nothing new saved. */
export async function brief($: EngineInterface, topic: string): Promise<Ready> {
  return (await script($, ['brief', ...(topic ? ['--topic', topic] : [])])) as Ready
}

/** A lesson plan is shown as a numbered list. Without one, what the keeper calls a plan is its own idea, and would stop
 * the teacher from being asked for a real one. */
const showsList = (reply: string) => (reply.match(/^\s*(\*\*)?\d+[.)]/gm) ?? []).length >= 3
function checked(text: string, reply: string): string {
  const x = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as Record<string, unknown>
  if (!showsList(reply)) delete x.plan
  return JSON.stringify(x)
}

/** Saves one exchange. `l` is the lesson as it was when the learner answered; `reply` is what Claude then said. */
export async function keep($: EngineInterface, l: Lesson, reply: string, closing: boolean): Promise<Ready> {
  guide ||= String(await $.fs.read(`${$.plugin.root}/hooks/keeper.md`))
  const named = l.topic ? ['--topic', l.topic] : []
  const { ideas, misconceptions, note, summary, equations } = await script($, ['brief', ...named])
  const asked = [
    `Topic: ${l.topic || 'a mixed review, so add no ideas'}`,
    /^Lesson plan: .*/m.exec(String(note))?.[0],
    `Saved ideas: ${JSON.stringify(ideas)}`,
    l.topic && `Their notes so far. Summary: ${summary || '(none)'} Equations: ${JSON.stringify(equations ?? [])}`,
    `Wrong beliefs being watched: ${JSON.stringify(misconceptions)}`,
    `The teacher's earlier message:\n${l.teacher.slice(0, 4000) || '(none)'}`,
    `The learner's message:\n${l.learner.slice(0, 4000)}`,
    `The teacher's new message:\n${reply.slice(0, 4000)}`,
  ].filter(Boolean).join('\n\n')
  const talk: { role: 'user' | 'assistant'; content: { type: 'text'; text: string }[] }[] = [{ role: 'user', content: [{ type: 'text', text: asked }] }]
  for (let tries = 0; ; tries++) {
    const r = await $.model.complete({ model: KEEPER, system: [{ text: guide, cache: true }], prompt: talk as never, maxTokens: 2000, effort: 'medium', timeoutMs: 30000 })
    if (!r.isAnswered) throw new Error('No answer from the record keeper.')
    try {
      return (await script($, ['turn', ...named, ...(closing ? ['--closing'] : [])], checked(r.text, reply))) as Ready
    } catch (err) {
      if (tries === 2) throw err
      talk.push({ role: 'assistant', content: [{ type: 'text', text: r.text }] }, { role: 'user', content: [{ type: 'text', text: `Nothing was saved: ${(err as Error).message}\nFix it and send the whole JSON again.` }] })
    }
  }
}
