// Leaves out of the teacher's note what this chat already holds. Everything in a note stays in the conversation and is
// paid for again with each later message, so the reports, the plan and the ideas are given in full only once. The help
// allowed, open questions, wrong beliefs and rules are never left out: repeating those is what keeps them in force.
import type { EngineInterface } from 'claude-code'

/** The last notes in this chat with `mark` in them, newest last, up to one that hasn't. Read from the conversation itself,
 * so what was compacted away, or taken back by editing an earlier message, is given again. Nothing when the chat is nearly
 * full: it could be compacted after the note is written and before Claude reads it. */
export async function earlier($: EngineInterface, mark: string): Promise<string> {
  const { breakdown } = (await $.session.usage({ breakdown: 'summary' })).context
  if (!breakdown || breakdown.totalTokens > (breakdown.autoCompactThreshold ?? Infinity) * 0.8) return ''
  const all = await $.session.messages({ as: 'api' })
  const notes = all.flatMap(m => (m.role === 'user' ? m.content : []))
    .flatMap(b => (b.type === 'text' ? [...String(b.text).matchAll(/<maestro-notes>\n([^]*?)\n<\/maestro-notes>/g)].map(m => m[1]!) : []))
  const other = notes.findLastIndex(n => !n.includes(mark))
  return notes.slice(other + 1).join('\n')
}

const HERE = ' (you are here)'

export function onlyNew(note: string, said: string): string {
  if (!said) return note
  const saidPlan = said.replaceAll(HERE, '')
  return note
    .replace(/<(material|research)>\n[^]*?\n<\/\1>/g, (all, tag: string) => (said.includes(all) ? `(It's in an earlier message of these notes, between ${tag} tags, and still holds.)` : all))
    .replace(/^Lesson plan: 1\. .*$/m, all => {
      const [before, after] = all.split(HERE)
      // The newest plan counts, in case it was changed and then changed back.
      if (after === undefined || !saidPlan.startsWith(`${before}${after}`, saidPlan.lastIndexOf('Lesson plan: 1. '))) return all
      return `Lesson plan: the one in your earlier notes. They are on step ${/^.*(?:^|\s)(\d+\. .*)$/.exec(before!)?.[1] ?? ''}. Follow the plan, and change it when their answers show you should.`
    })
    .replace(/^Ideas so far:\n((?:- .*\n?)+)/m, (_, list: string) => {
      const ideas = list.trimEnd().split('\n')
      const words = (i: string) => i.slice(0, i.lastIndexOf(' (') + 2)
      // What the last full list and the changes after it said. The newest mention of an idea counts, since its status changes.
      const full = said.lastIndexOf('Ideas so far:\n')
      const told = full < 0 ? [] : [...`${said.slice(full)}\n`.matchAll(/^Ideas so far:.*\n((?:- .*\n)+)/gm)].flatMap(m => m[1]!.trimEnd().split('\n'))
      const now = new Map(told.map(i => [words(i), i]))
      const fresh = ideas.filter(i => now.get(words(i)) !== i)
      const rest = ideas.length - fresh.length
      // One that was reworded or taken back is only corrected by a full list.
      if (!rest || [...now.keys()].some(w => !ideas.some(i => words(i) === w))) return `Ideas so far:\n${list}`
      return `Ideas so far: ${rest} as last listed in your earlier notes${fresh.length ? `, and these, new or changed since:\n${fresh.join('\n')}` : ''}\n`
    })
}
