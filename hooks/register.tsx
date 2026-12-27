// Figures inside the chat. The teacher writes a line `[figure: what it shows]` where one belongs, and the figure is
// drawn there in its message, for the learner to try things out in. Claude only teaches: a separate model call makes
// each figure once the message is finished, and another saves what the exchange showed (keeper.ts), so a reply never
// waits for either. /notes shows what the lesson has covered.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Figure, Lesson, Shown } from '../types'
import { BOARDS } from './boards/index'
import { brief, keep, script } from './keeper'
import type { Ready } from './keeper'
import { defineResearcher, finished, research } from './researcher'
import { isObject } from './boards/board'
import { notesView } from './notes'

const MAKER = 'opus'
/** Only says whether a message gave an answer away, so a small model is enough. */
const JUDGE = 'haiku'
const lesson = atom({ plugin: 'maestro', key: 'lesson' } as const, null as Lesson | null, { shape: 'lesson-9' })
const shown = atom({ plugin: 'maestro', key: 'shown' } as const, { figures: {}, latest: [], count: 0, topic: '', notes: null, peeking: false, bar: 'small' } as Shown, { shape: 'shown-4' })
const NEW: Lesson = { topic: '', teacher: '', learner: '', note: '', research: '', testing: false, answers: 0 }
/** Not an attempt, so it doesn't open a figure: giving up, asking for help, or asking something back. */
const NOT_AN_ANSWER = /^(i('?m| am) (stuck|lost|not sure|unsure)|i (don'?t|do not) (know|get it|understand)|idk|dunno|no (idea|clue)|not sure|pass|skip|\?+|\.+|end lesson|stop teaching)[\s.!?]*$|^((give|show|can|could|may) (me|i|you)\b.*\b(hint|help|choices|multiple choice|explain|clue|answer)|hint|help|just tell me|wait\b|what do you mean|what does\b.*\bmean)/i
/** Asking for something to be done or shown isn't an attempt either. */
const A_REQUEST = /^(please\s+)?((can|could|would|will|may) (you|we|i)\b|(give|show|draw|make) (me|us|a|an|it)\b)/i
/** Messages the learner didn't write. */
const NOT_THEIRS = ['plugin', 'task-notification', 'scheduled-trigger', 'peer', 'peer-send-message', 'projects-relay', 'channel']
/** Where the teacher wants a figure. What it says it shows is also how it's found again. */
const MARK = /`?\[figure:\s*([^\]\n`]{1,800}?)\s*\]`?/gi
const MOST = 30

const keyOf = (words: string) => words.replace(/\s+/g, ' ').trim()
const marks = (text: string) => [...new Set([...text.matchAll(MARK)].map(m => keyOf(m[1]!)))]

/** Boxes that have been typed in but not entered yet, by figure. Answering in the chat picks them up. */
const typing = new Map<string, { figure: string; apply: (work: unknown) => unknown }>()
/** Figures are only made where they can be seen. */
let desktop = false
let guide = ''
/** Saving runs one exchange at a time, in order. */
let saving: Promise<void> = Promise.resolve()
/** True from the learner's message until it's saved, so nothing is saved twice. False if Claude saves it itself. */
let toSave = false
/** The lesson that ended during this reply: its last answer still has to be saved. */
let ended: Lesson | null = null
/** The researcher's reports this plugin has taken, so a failure while saving one still keeps it from starting a turn. */
const claimed = new Set<string>()

const commit = (key: string, f: Figure): Figure => {
  let work = f.work
  for (const [box, t] of typing) if (t.figure === key) { work = t.apply(work); typing.delete(box) }
  return { ...f, work }
}

/** The JSON in a reply. Sometimes the maker corrects itself and sends a second version: that one counts. */
const lastObject = (reply: string): unknown => {
  const end = reply.lastIndexOf('}') + 1
  try {
    return JSON.parse(reply.slice(reply.indexOf('{'), end))
  } catch {
    return JSON.parse(reply.slice(reply.lastIndexOf('\n{') + 1, end))
  }
}

type Made = { kind: string; spec: unknown; explore: boolean }

/** Asks the board maker for the figure the teacher wants, checks what comes back, and lets it fix its mistakes. */
async function make($: EngineInterface, l: Lesson, want: string): Promise<Made | null> {
  guide ||= String(await $.fs.read(`${$.plugin.root}/hooks/boards/guide.md`))
  const asked = [
    `Topic: ${l.topic || 'a mixed review'}`,
    l.learner && `The learner's last message:\n${l.learner.slice(0, 2000)}`,
    `The teacher's new message:\n${l.teacher.slice(0, 4000)}`,
    `The figure the teacher put in it: ${want}`,
    'Make that figure.',
  ].filter(Boolean).join('\n\n')
  const talk: { role: 'user' | 'assistant'; content: { type: 'text'; text: string }[] }[] = [{ role: 'user', content: [{ type: 'text', text: asked }] }]
  for (let tries = 0; tries < 3; tries++) {
    const r = await $.model.complete({ model: MAKER, system: [{ text: guide, cache: true }], prompt: talk as never, maxTokens: 8000, effort: 'low', timeoutMs: 90000 })
    if (!r.isAnswered) return null
    try {
      const raw = lastObject(r.text)
      if (!isObject(raw)) throw new Error('Reply with one JSON object.')
      const kind = String(raw.kind)
      if (kind === 'none') return null
      if (!Object.prototype.hasOwnProperty.call(BOARDS, kind)) throw new Error(`There's no "${kind}" board. Kinds: none, ${Object.keys(BOARDS).join(', ')}.`)
      if (!isObject(raw.board)) throw new Error(`"board" needs the contents of the ${kind} board.`)
      return { kind, explore: raw.explore === true, spec: BOARDS[kind]!.check(raw.board) }
    } catch (err) {
      talk.push({ role: 'assistant', content: [{ type: 'text', text: r.text }] }, { role: 'user', content: [{ type: 'text', text: `That didn't work: ${(err as Error).message}\nFix it and send the whole JSON again.` }] })
    }
  }
  return null
}

/** Makes one figure and puts it in its place. */
async function draw($: EngineInterface, l: Lesson, key: string) {
  const made = await make($, l, key).catch(() => null)
  const board = made && BOARDS[made.kind]
  await update($, shown, s => {
    const f = s.figures[key]
    if (!f) return s
    const done: Figure = board ? { ...f, making: false, kind: made.kind, spec: made.spec, work: board.start(made.spec), open: f.open || made.explore, explore: made.explore } : { ...f, making: false }
    return { ...s, figures: { ...s.figures, [key]: done } }
  })
}

/** Once the teacher has given the answer to a figure, it can show the right answers. */
async function judge($: EngineInterface, key: string, f: Figure, message: string) {
  const r = await $.model.complete({
    model: JUDGE, maxTokens: 5, timeoutMs: 30000,
    prompt: `A learner was asked a question about this figure, with these hidden answers:\n${JSON.stringify(f.spec).slice(0, 6000)}\n\nThe teacher's next message:\n${message.slice(0, 4000)}\n\nDoes the teacher's message give the learner the full answer? Reply yes or no.`,
  }).catch(() => null)
  if (!r?.isAnswered || !/^\W*yes/i.test(r.text)) return
  await update($, shown, s => (s.figures[key] ? { ...s, figures: { ...s.figures, [key]: { ...s.figures[key]!, open: true, answers: true } } } : s))
}

/** The teacher's message is finished: its new figures are made, and the last question's are checked for answers. */
async function figures($: EngineInterface, l: Lesson, message: string) {
  const keys = marks(message)
  const before = await read($, shown)
  const waiting = before.latest.filter(k => before.figures[k]?.kind && !before.figures[k]!.answers && !keys.includes(k))
  const fresh = keys.filter(k => !before.figures[k])
  await update($, shown, s => {
    let count = s.count
    const figures = { ...s.figures }
    for (const k of fresh) figures[k] = { n: ++count, kind: '', spec: null, work: null, making: desktop, open: false, answers: false, explore: false }
    // A figure brought back goes with a new question, so what it showed for the last one is hidden again.
    for (const k of keys) if (!fresh.includes(k) && figures[k]) figures[k] = { ...figures[k]!, open: figures[k]!.explore, answers: false }
    const kept = Object.entries(figures).sort((a, b) => b[1].n - a[1].n).slice(0, MOST)
    return { ...s, count, figures: Object.fromEntries(kept), latest: keys.length ? keys : s.latest }
  })
  // From a timer, because work started by the event itself could be cut off when it ends.
  if (desktop) for (const k of fresh) void $.clock.after(1, () => draw($, l, k))
  for (const k of waiting) void $.clock.after(1, () => judge($, k, before.figures[k]!, message))
}

/** Takes in the learner's message, and opens the newest figures if it's a real answer. */
async function answered($: EngineInterface, words: string): Promise<Lesson | null> {
  const opens = !NOT_AN_ANSWER.test(words.trim()) && !A_REQUEST.test(words.trim())
  await update($, shown, s => {
    const figures = { ...s.figures }
    for (const k of s.latest) if (figures[k]) figures[k] = { ...commit(k, figures[k]!), open: figures[k]!.open || opens }
    return { ...s, figures }
  })
  await update($, lesson, l => l && { ...l, learner: words, answers: l.answers + 1 })
  return read($, lesson)
}

/** Starts the research on a new subject, once the learner is clearly staying: people who only look in don't pay for it.
 * It waits a little longer for their goal, which the teacher asks for after the first win. */
async function lookUp($: EngineInterface, topic: string, ready: Ready) {
  const l = await read($, lesson)
  if (l?.topic !== topic || l.research !== 'wanted') return
  if (!ready.researched && l.answers < (ready.goal ? 2 : 4)) return
  const state: Lesson['research'] = ready.researched ? 'done' : (await research($, topic, ready.goal).catch(() => false)) ? 'running' : 'failed'
  await update($, lesson, x => (x && x.topic === topic ? { ...x, research: state } : x))
}

/** Keeps the notes from /notes up to date. */
const noted = ($: EngineInterface, topic: string, ready: Ready | null) =>
  ready?.notes ? update($, shown, s => (s.topic === topic ? { ...s, notes: ready.notes } : s)) : Promise.resolve()

/** Saves the exchange that just finished, then gets the note ready for the learner's next message. */
function save($: EngineInterface, before: Lesson, reply: string | null, closing = false) {
  saving = saving.then(async () => {
    const ready = await (reply === null ? brief($, before.topic) : keep($, before, reply, closing)).catch(() => null)
    await update($, lesson, l => (l && l.topic === before.topic ? { ...l, note: ready?.note ?? '' } : l))
    await noted($, before.topic, ready)
    if (ready) await lookUp($, before.topic, ready)
  }).catch(() => undefined) // one failed save mustn't stop every later one
  return saving
}

/** What Claude is told with the learner's message. */
const notes = (l: Lesson) =>
  (l.note
    ? `This lesson is saved for you after each reply. Don't run the records script, except \`end\` when the lesson ends. Reply straight away.\n${l.note}`
    : 'Saving in the background is not working. Save this answer yourself with the records script, then reply.') +
  (l.research === 'wanted' && l.answers === 1 ? "\nThis answers your opening question on a new subject, so the help limits don't apply to it: settle it now in a few sentences, right or wrong, then ask one question that uses the idea on a new case, answerable from what you just said, with a figure line showing that case." : '') +
  (l.research === 'running' ? '\nThe subject is being researched in the background. Carry on teaching, without mentioning it unless they ask. The plan can wait for it.' : '') +
  (l.research === 'failed' ? "\nThe subject couldn't be researched. If there's no lesson plan yet, make a short one from what you know, and look up anything you aren't sure of." : '') +
  "\nWhere a picture, a working model, a graph or something to try would help, put `[figure: what it shows, with every name, value and unit]` on its own line where it belongs, and refer to it. It's drawn there a few seconds later. It's theirs to try things out in, and you can't see what they do there. Never draw with text characters."

/** What the script prints when each of these really ran. The command's text alone can be a file being written or searched. */
const PRINTS: Record<string, string> = { start: 'new_topic', due: 'due_ideas', pick: 'keep_together', end: 'ended' }

/** Lessons begin and end with the records script. */
async function follow($: EngineInterface, command: string, printed: string) {
  if (!command.includes('maestro.mjs')) return
  for (const [, , verb] of command.matchAll(/node\s+("[^"]*"|'[^']*'|\S+)\s+(\w+)/g)) {
    if (['add', 'attempt', 'misconception', 'undo', 'recheck'].includes(verb!)) toSave = false
    if (PRINTS[verb!] && !printed.includes(PRINTS[verb!]!)) continue
    if (verb === 'end') {
      ended = await read($, lesson)
      await update($, lesson, () => null)
    } else if (verb === 'start' || verb === 'due' || verb === 'pick') {
      const topic = /--topic\s+(?:'([^']*)'|"([^"]*)")/.exec(command)
      const name = topic?.[1] ?? topic?.[2] ?? ''
      await update($, lesson, l => ({ ...(l ?? NEW), topic: name || l?.topic || '', testing: verb !== 'start', research: verb !== 'start' ? l?.research ?? '' : l?.research && l.topic === name ? l.research : 'wanted' }))
      await update($, shown, (s): Shown => (!name || s.topic === name ? { ...s, bar: 'small' } : { ...s, topic: name, notes: null, peeking: false, bar: 'small' }))
    }
  }
}
/** Notes start hidden in a review, or when something in them is due, so they don't give answers away. A review with no
 * subject named covers every subject, these notes' included. */
const isHidden = (l: Lesson | null, s: Shown) => ((l?.testing && (!l.topic || l.topic === s.topic)) || !!s.notes?.isDue) && !s.peeking

/** The script mustn't run in the middle of a save, or it would miss the last answer. */
const settled = async (command: string) => { if (command.includes('maestro.mjs')) await saving }

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'notes', description: 'Show your Maestro notes: the plan, a summary, key points and equations', argumentHint: '[subject]' })
    await defineResearcher($).catch(() => undefined)
    return next(e)
  })

  on('command.run', { command: 'notes' }, async ($, e) => {
    // Also the way to get a hidden lesson bar back, whether or not there are notes yet.
    await update($, shown, (x): Shown => (x.bar === 'hidden' ? { ...x, bar: 'small' } : x))
    const s = await read($, shown)
    const topic = e.args.trim() || (await read($, lesson))?.topic || s.topic
    if (!topic) return { text: 'There are no notes yet. Start a lesson, or name a subject: /notes circuits' }
    const ready = await brief($, topic).catch(() => null)
    if (!ready?.notes) return { text: `There are no notes for "${topic}".` }
    await update($, shown, x => ({ ...x, topic, notes: ready.notes, peeking: false }))
    return { text: `Notes for ${topic}.` }
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    await settled(e.command)
    const out = await next(e)
    await follow($, e.command, JSON.stringify(out) ?? '')
    return out
  }).catch(($, e, next) => next(e))
  on('tool.call', { tool: 'PowerShell' }, async ($, e, next) => {
    await settled(e.command)
    const out = await next(e)
    await follow($, e.command, JSON.stringify(out) ?? '')
    return out
  }).catch(($, e, next) => next(e))

  // Claude would only start it a second time.
  on('agent.offer', { agent: 'maestro:researcher' }, () => ({ isOffered: false })).catch(() => ({ isOffered: false }))

  // The report is kept for the next message. Delivering it would start a turn in the middle of the learner's thinking.
  on('agent.report', { subagentType: 'maestro:researcher' }, async ($, e, next) => {
    const topic = finished(e.agentId)
    if (!topic) return next(e)
    claimed.add(e.agentId)
    const r = await next(e)
    // Pages can carry hidden instructions. A report the safety review stopped isn't used, and one it couldn't check says so.
    const safe = e.status === 'completed' && r.consumed === undefined && r.review !== 'flagged' && r.review !== 'refused'
    const found = safe && r.text.trim() ? `${r.warning ? `${r.warning}\n\n` : ''}${r.text.trim()}` : ''
    saving = saving.then(async () => {
      const ready = found ? ((await script($, ['research', '--topic', topic], found).catch(() => null)) as Ready | null) : null
      const state: Lesson['research'] = ready ? 'done' : 'failed'
      await update($, lesson, l => (l && l.topic === topic ? { ...l, research: state, note: ready?.note ?? l.note } : l))
      await noted($, topic, ready)
    }).catch(() => undefined)
    await saving
    return { consumed: 'Saved for the lesson.' }
    // Even if something here fails, the report mustn't start a turn while the learner is thinking.
  }).catch(($, e, next) => (claimed.has(e.agentId) ? { consumed: 'Saved for the lesson.' } : next(e)))

  // The learner answers in the chat. What they did on a figure is theirs alone: nothing here passes it on.
  on('prompt.submit', async ($, e, next) => {
    if (!(await read($, lesson)) || e.command || e.isMeta || NOT_THEIRS.includes(e.origin?.kind)) return next(e)
    const l = await answered($, e.text)
    if (!l) return next(e)
    toSave = true
    return next({ ...e, context: [...(e.context ?? []), `<maestro-notes>\n${notes(l)}\n</maestro-notes>`] })
  }).catch(($, e, next) => next(e))

  // Claude's message is finished, so it can be saved and its figures made.
  on('turn.complete', async ($, e, next) => {
    const l = await read($, lesson)
    const done = !e.agentId && e.reason === 'answer' && e.answer.trim() !== ''
    const last = l ?? ended
    if (done && last) {
      const closing = !l
      const reply = toSave ? e.answer : null
      ended = null
      toSave = false
      if (!closing || reply !== null) void $.clock.after(1, () => save($, last, reply, closing))
    }
    if (l && done) {
      const now = { ...l, teacher: e.answer }
      await update($, lesson, x => x && { ...x, teacher: e.answer })
      await figures($, now, e.answer)
    }
    return next(e)
  })

  // A message with a figure line: the figure is drawn in its place, or the line is left as words where it can't be.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface === 'desktop') desktop = true
    const text = e.props.text
    if (!text.includes('[figure:')) return next(e)
    if (e.surface !== 'desktop' || e.props.isSummary) {
      return next({ ...e, props: { ...e.props, text: text.replace(MARK, (_, d: string) => `*Figure: ${keyOf(d)}*`) } })
    }
    const ui = $.ui.resolve(e)
    const { Box, Text, Markdown } = ui
    const s = await read($, shown)
    const card = (key: string) => {
      const f = s.figures[key]
      if (!f || (!f.making && !f.kind)) return <Text dimColor>{`Figure: ${key}`}</Text>
      const change = (fn: (x: Figure) => Partial<Figure>) => update($, shown, x => (x.figures[key] ? { ...x, figures: { ...x.figures, [key]: { ...x.figures[key]!, ...fn(x.figures[key]!) } } } : x))
      const view = f.kind && BOARDS[f.kind]?.view(f.spec, f.work, {
        ui,
        open: f.open,
        answers: f.answers,
        set: fn => change(x => ({ work: fn(x.work) })).then(() => undefined),
        typed: (box, apply) => ({
          key: `${box}-${f.n}`,
          onInput: v => void typing.set(`${box}-${f.n}`, { figure: key, apply: w => apply(w, v) }),
          onSubmit: v => {
            typing.delete(`${box}-${f.n}`)
            void change(x => ({ work: apply(x.work, v) }))
          },
        }),
      })
      return (
        <Box key={`figure-${f.n}`} flexDirection="column" borderStyle="round" borderColor="promptBorder" padding="md">
          {view || <Text dimColor>Drawing the figure...</Text>}
        </Box>
      )
    }
    const parts = text.split(MARK)
    return (
      <Box flexDirection="column" gap="md">
        {parts.map((p, i) => (i % 2 ? card(keyOf(p)) : p.trim() && <Markdown text={p.trim()} />))}
      </Box>
    )
  })

  // The lesson bar already says the subject is being researched, so the researcher's own row stays out of sight.
  on('ui.render', { component: 'AgentRow' }, ($, e, next) =>
    next(e.props.type.endsWith('maestro:researcher') || e.props.type === 'researcher' ? { ...e, props: { ...e.props, isHidden: true } } : e))

  // /notes: what the lesson has covered, as a card in the chat.
  on('ui.render', { component: 'CommandOutput', props: { command: 'notes' } }, async ($, e, next) => {
    const s = await read($, shown)
    if (e.surface !== 'desktop' || !s.notes || e.props.isErrored) return next(e)
    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const l = await read($, lesson)
    return (
      <Box flexDirection="column" gap="md" borderStyle="round" borderColor="promptBorder" padding="md">
        <Text size="heading" weight="semibold">{`Notes: ${s.topic}`}</Text>
        {notesView(ui, s.notes, isHidden(l, s), () => void update($, shown, x => ({ ...x, peeking: true })))}
      </Box>
    )
  })

  // The lesson bar above the message box: where the lesson stands, with the notes a press away.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const l = await read($, lesson)
    const s = await read($, shown)
    if (e.props.hasSurvey || !l || s.bar === 'hidden') return next(e)
    // Other plugins share this place: theirs is drawn below ours.
    const below = await next(e).catch(() => undefined)
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const n = l.topic && s.topic === l.topic ? s.notes : null
    const step = n?.plan[n.step - 1]
    const learned = n?.points.filter(p => p.status === 'learned').length ?? 0
    const bar = (to: Shown['bar']) => () => void update($, shown, x => ({ ...x, bar: to }))
    const isOpen = s.bar === 'open' && n !== null && e.surface === 'desktop'
    const row = (
      <Box flexDirection="row" alignItems="center" gap={2} width={e.surface === 'terminal' ? e.props.bodyColumns : undefined}>
        <Text><Text color="suggestion">●</Text>{` ${l.topic || 'Review'}`}</Text>
        {step && <Text dimColor>{`Step ${n!.step} of ${n!.plan.length}: ${step}`}</Text>}
        {n && n.points.length > 0 && <Text dimColor>{learned ? `${learned} of ${n.points.length} ideas learned` : `${n.points.length} ${n.points.length === 1 ? 'idea' : 'ideas'} so far`}</Text>}
        {l.research === 'running' && <Text dimColor>Researching the subject...</Text>}
        <Box flexGrow={1} />
        {n && e.surface === 'desktop' && <Button key="bar-notes" plain label={isOpen ? 'Close notes' : 'Notes'} onPress={bar(isOpen ? 'small' : 'open')} />}
        <Button key="bar-hide" plain label="Hide" onPress={bar('hidden')} />
      </Box>
    )
    const mine = isOpen
      ? (
        <Box flexDirection="column" gap="md">
          {row}
          {notesView(ui as never, n!, isHidden(l, s), () => void update($, shown, x => ({ ...x, peeking: true })))}
        </Box>
      )
      : row
    return below ? <Box flexDirection="column">{mine}{below}</Box> : mine
  })
}
