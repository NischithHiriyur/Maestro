// Saves each exchange after Claude has replied, so a reply never waits for it. A separate model call works out what to
// record, and the records script checks and saves it.
import type { EngineInterface } from 'claude-code'

import type { Exchange, Notes } from '../types'
import type { OwnFile } from './reader'

const KEEPER = 'sonnet'
let guide = ''

/** What's ready for the next reply: the note for the teacher, and what the researcher and the reader need to
 * know. `files` are the learner's own that haven't been read yet, and `files_id` changes when their files do. */
export type Ready = { title?: string; note: string; notes: Notes | null; goal: string; researched: boolean; files: OwnFile[]; files_id: string }

export async function script($: EngineInterface, args: string[], stdin?: string): Promise<Record<string, unknown>> {
  const r = await $.process.run(['node', `${$.plugin.root}/scripts/maestro.mjs`, ...args], { ...(stdin && { stdin }), timeoutMs: 15000 })
  if (r.exitCode !== 0) throw new Error(r.stderr.trim() || 'The records script failed.')
  return JSON.parse(r.stdout) as Record<string, unknown>
}

/** Which subject a command is about, and whether it's a review or practice, where nothing is said about planning. */
export const about = (topic: string, testing: boolean) => [...(topic ? ['--topic', topic] : []), ...(testing ? ['--testing'] : [])]

/** The note for the teacher's next reply, with nothing new saved. */
export async function brief($: EngineInterface, topic: string, testing: boolean): Promise<Ready> {
  return (await script($, ['brief', ...about(topic, testing)])) as Ready
}

/** The subject was deleted, so there's nowhere to save to. */
export const isGone = (err: unknown) => /^No topic\b/.test((err as Error).message)

/** A lesson plan is shown as a numbered list. Without one, what the keeper calls a plan is its own idea, and would stop
 * the teacher from being asked for a real one. In a test, a numbered list is the questions. */
const showsList = (reply: string) => (reply.match(/^\s*(\*\*)?\d+[.)]/gm) ?? []).length >= 3
function checked(text: string, x: Exchange): string {
  const out = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as Record<string, unknown>
  if (x.testing || !showsList(x.reply)) delete out.plan
  // The rest of that reply is about the other subject.
  if (x.switched) for (const key of ['goal', 'by', 'plan', 'plan_step', 'add', 'fix', 'summary', 'equations']) delete out[key]
  return JSON.stringify(out)
}

/** An exchange with only as much of each message as the record keeper is given, because state has a size limit. A test's
 * questions, answers and marking come in one message each. */
export const trimmed = (x: Exchange): Exchange => {
  const most = x.testing ? 20000 : 4000
  return { ...x, teacher: x.teacher.slice(0, most), learner: x.learner.slice(0, most), reply: x.reply.slice(0, most) }
}

/** Saves one exchange. `closing`: its lesson is over. `testing`: the lesson running now is a review or practice. */
export async function keep($: EngineInterface, x: Exchange, closing: boolean, testing: boolean): Promise<Ready> {
  guide ||= String(await $.fs.read(`${$.plugin.root}/hooks/keeper.md`))
  const { ideas, misconceptions, note, summary, equations } = await script($, ['brief', ...about(x.topic, testing)])
  const opening = [`Topic: ${x.topic || 'a mixed review, so add no ideas'}`, x.testing && 'This is a review or a practice test, so there is no lesson plan to save.', 'Saved ideas:'].filter(Boolean).join('\n\n')
  // The list only gets longer, so it comes first, a block for each idea: the next exchange pays a twentieth of the price for what hasn't changed.
  const saved = (ideas as unknown[]).map((i, n, all) => ({ type: 'text' as const, text: `\n${JSON.stringify(i)}`, ...(n === all.length - 1 && { cache_control: { type: 'ephemeral' } }) }))
  const asked = (saved.length ? '\n\n' : ' (none)\n\n') + [
    /^Lesson plan: .*/m.exec(String(note))?.[0],
    x.topic && `Their notes so far. Summary: ${summary || '(none)'} Equations: ${JSON.stringify(equations ?? [])}`,
    `Wrong beliefs being watched: ${JSON.stringify(misconceptions)}`,
    `The teacher's earlier message:\n${x.teacher || '(none)'}`,
    `The learner's message:\n${x.learner}`,
    `The teacher's new message:\n${x.reply}`,
    x.switched && "In that new message the teacher went on to another subject. Record only what the learner's message showed about this one: no goal, plan, summary, equations, fixes or new ideas.",
  ].filter(Boolean).join('\n\n')
  const talk: { role: 'user' | 'assistant'; content: { type: 'text'; text: string }[] }[] = [{ role: 'user', content: [{ type: 'text', text: opening }, ...saved, { type: 'text', text: asked }] }]
  for (let tries = 0; ; tries++) {
    const r = await $.model.complete({ model: KEEPER, system: [{ text: guide, cache: true }], prompt: talk as never, maxTokens: x.testing ? 6000 : 2000, effort: 'medium', timeoutMs: x.testing ? 90000 : 30000 })
    if (!r.isAnswered) {
      if (tries === 2) throw new Error('No answer from the record keeper.')
      continue
    }
    try {
      return (await script($, ['turn', ...about(x.topic, testing), '--turn', x.id, '--at', x.at, ...(closing ? ['--closing'] : [])], checked(r.text, x))) as Ready
    } catch (err) {
      if (tries === 2 || isGone(err)) throw err
      talk.push({ role: 'assistant', content: [{ type: 'text', text: r.text }] }, { role: 'user', content: [{ type: 'text', text: `Nothing was saved: ${(err as Error).message}\nFix it and send the whole JSON again.` }] })
    }
  }
}
