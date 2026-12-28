// Figures inside the chat. The teacher writes a line `[figure: what it shows]` where one belongs, and the figure is
// drawn there in its message, for the learner to try things out in. Claude only teaches: a separate model call makes
// each figure once the message is finished, and another saves what the exchange showed (keeper.ts), so a reply never
// waits for either. /notes shows what the lesson has covered.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Exchange, Figure, Lesson, Shown } from '../types'
import { BOARDS } from './boards/index'
import { KITS } from './kits/index'
import { about, brief, isGone, keep, script, trimmed } from './keeper'
import type { Ready } from './keeper'
import { study } from './reader'
import { defineResearcher, dropStopped, finished, isResearching, research } from './researcher'
import { isObject } from './boards/board'
import { notesView } from './notes'
import { earlier, onlyNew } from './once'
import { asksToSee, isAttempt } from './words'

const MAKER = 'opus'
/** Only says whether a message gave an answer away, so a small model is enough. */
const JUDGE = 'haiku'
const lesson = atom({ plugin: 'maestro', key: 'lesson' } as const, null as Lesson | null, { shape: 'lesson-12' })
const shown = atom({ plugin: 'maestro', key: 'shown' } as const, { figures: {}, latest: [], count: 0, topic: '', notes: null, peeking: false, bar: 'small' } as Shown, { shape: 'shown-6' })
/** What the learner has sent that no finished reply has answered yet, and the exchanges that aren't saved yet. */
const asked = atom({ plugin: 'maestro', key: 'asked' } as const, [] as Exchange[], { shape: 'exchange-1' })
const unsaved = atom({ plugin: 'maestro', key: 'unsaved' } as const, [] as Exchange[], { shape: 'exchange-1' })
/** The conversation's file can be edited, so what comes back from it is checked. */
const isExchange = (x: unknown): x is Exchange =>
  isObject(x) && ['id', 'at', 'topic', 'teacher', 'learner', 'during', 'reply'].every(k => typeof x[k] === 'string') &&
  typeof x.testing === 'boolean' && typeof x.switched === 'boolean' && Number.isInteger(x.tries) && /^[\da-f-]{36}$/.test(String(x.id)) && !isNaN(Date.parse(String(x.at)))
const sound = (all: unknown): Exchange[] => (Array.isArray(all) ? all.filter(isExchange) : [])
/** Both are kept with the conversation, so that closing the session doesn't lose them. The last write decides, so every
 * read and write goes through these. If they're too big to keep that way, they're still kept until the session closes. */
const getAsked = async ($: EngineInterface) => sound(await read($, asked))
const getUnsaved = async ($: EngineInterface) => sound(await read($, unsaved))
const setAsked = ($: EngineInterface, change: (all: Exchange[]) => Exchange[]) =>
  update($, asked, all => change(sound(all)), { lasts: 'transcript' }).catch(() => update($, asked, all => change(sound(all))))
const setUnsaved = ($: EngineInterface, change: (all: Exchange[]) => Exchange[]) =>
  update($, unsaved, all => change(sound(all)), { lasts: 'transcript' }).catch(() => update($, unsaved, all => change(sound(all))))
/** A copy of the lesson, without its note, that comes back when the conversation is reopened. The note can be long, and is asked for again. */
const kept = atom({ plugin: 'maestro', key: 'kept' } as const, null as Lesson | null, { shape: 'lesson-12' })
async function setLesson($: EngineInterface, change: (l: Lesson | null) => Lesson | null) {
  await update($, lesson, change)
  const l = await read($, lesson)
  await update($, kept, () => l && { ...l, note: '', teacher: l.teacher.slice(-20000), learner: l.learner.slice(0, 20000) }, { lasts: 'transcript' }).catch(() => undefined)
}
/** Answers before a figure can be followed by a new or changed one. Wording alone didn't keep Claude from drawing in every message. */
const GAP = 4
/** After this many failed rounds, an exchange waits for the next session. */
const ROUNDS = 5
const NEW: Lesson = { topic: '', teacher: '', learner: '', note: '', research: '', reading: '', files: '', why: '', testing: false, answers: 0, since: GAP }
/** It comes from a file that can be edited, so it's checked. */
const isLesson = (x: unknown): x is Lesson =>
  isObject(x) && Object.entries(NEW).every(([k, v]) => typeof x[k] === typeof v)
/** Messages the learner didn't write. */
const NOT_THEIRS = ['plugin', 'task-notification', 'scheduled-trigger', 'peer', 'peer-send-message', 'projects-relay', 'channel']
/** Where the teacher wants a figure. What it says it shows is also how it's found again. It can hold lists in square
 * brackets, up to two deep, and a bracket that's never closed, such as [0, 1). */
const MARK = /`?\[figure:\s*((?:[^[\]\n`]|\[(?!figure:)(?:[^[\]\n`]|\[[^[\]\n`]*\])*\]|\[(?!figure:)){1,800}?)\s*\]`?/gi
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
/** The learner has written since the last round of saving. */
let spoke = false
/** The chat was just opened or reopened, so the next note is given in full. */
let opened = true
/** The researcher's reports this plugin has taken, so a failure while saving one still keeps it from starting a turn. */
const claimed = new Set<string>()
/** How often each figure was brought back for a new question. */
const broughtBack = new Map<string, number>()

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

/** A line that starts with "same" changes a figure they already have. This finds which: the newest whose line has the name it gives, such as
 * "pendulum" in "same pendulum, now 2 m long", or else the newest one. */
function changing(want: string, figures: Shown['figures']): string | undefined {
  const name = /^same\s+([^,;:]+)/i.exec(want)?.[1]?.trim().toLowerCase()
  if (!name) return undefined
  const made = Object.entries(figures).filter(([k, f]) => k !== want && f.kind).sort((a, b) => b[1].n - a[1].n)
  return (made.find(([k]) => k.toLowerCase().includes(name)) ?? made[0])?.[0]
}

type Made = { kind: string; source: unknown; spec: unknown; explore: boolean }

/** Asks the board maker for the figure the teacher wants, checks what comes back, and lets it fix its mistakes. */
async function make($: EngineInterface, l: Lesson, want: string, old?: string): Promise<Made | null> {
  guide ||= String(await $.fs.read(`${$.plugin.root}/hooks/boards/guide.md`))
  const f = old === undefined ? undefined : (await read($, shown)).figures[old]
  const now = f && `The figure they have now, made for the line "${old}":\n${JSON.stringify({ kind: f.kind, ...(f.explore && { explore: true }), board: f.source })}`
  const asked = [
    `Topic: ${l.topic || 'a mixed review'}`,
    l.learner && `The learner's last message:\n${l.learner.slice(0, 2000)}`,
    `The teacher's new message:\n${l.teacher.slice(0, 4000)}`,
    `The figure the teacher put in it: ${want}`,
    now,
    now ? 'Change that figure as the line says.' : 'Make that figure.',
  ].filter(Boolean).join('\n\n')
  const talk: { role: 'user' | 'assistant'; content: { type: 'text'; text: string }[] }[] = [{ role: 'user', content: [{ type: 'text', text: asked }] }]
  const kits = new Set<string>()
  for (let tries = 0; tries < 3; tries++) {
    const r = await $.model.complete({ model: MAKER, system: [{ text: guide, cache: true }], prompt: talk as never, maxTokens: 8000, effort: 'low', timeoutMs: 90000 })
    if (!r.isAnswered) return null
    try {
      const raw = lastObject(r.text)
      if (!isObject(raw)) throw new Error('Reply with one JSON object.')
      const kind = String(raw.kind)
      if (kind === 'none') return null
      // A kit's instructions are only sent when they're wanted, so that other subjects don't pay for them.
      if (kind === 'kit' && Object.prototype.hasOwnProperty.call(KITS, String(raw.kit)) && !kits.has(String(raw.kit))) {
        kits.add(String(raw.kit))
        const how = String(await $.fs.read(`${$.plugin.root}/hooks/kits/${raw.kit}.md`))
        talk.push({ role: 'assistant', content: [{ type: 'text', text: r.text }] }, { role: 'user', content: [{ type: 'text', text: `${how}\n\nNow send the board.` }] })
        tries--
        continue
      }
      if (!Object.prototype.hasOwnProperty.call(BOARDS, kind)) throw new Error(`There's no "${kind}" board. Kinds: none, ${Object.keys(BOARDS).join(', ')}.`)
      if (!isObject(raw.board)) throw new Error(`"board" needs the contents of the ${kind} board.`)
      return { kind, source: raw.board, explore: raw.explore === true, spec: BOARDS[kind]!.check(raw.board) }
    } catch (err) {
      talk.push({ role: 'assistant', content: [{ type: 'text', text: r.text }] }, { role: 'user', content: [{ type: 'text', text: `That didn't work: ${(err as Error).message}\nFix it and send the whole JSON again.` }] })
    }
  }
  return null
}

/** Makes one figure and puts it in its place. */
async function draw($: EngineInterface, l: Lesson, key: string) {
  const old = changing(key, (await read($, shown)).figures)
  const made = await make($, l, key, old).catch(() => null)
  const board = made && BOARDS[made.kind]
  // Nothing was drawn, so the next one needn't wait.
  if (!board) await setLesson($, x => x && { ...x, since: GAP })
  await update($, shown, s => {
    const f = s.figures[key]
    if (!f) return s
    const done: Figure = board ? { ...f, making: false, kind: made.kind, source: made.source, spec: made.spec, work: board.start(made.spec), open: f.open || made.explore, explore: made.explore } : { ...f, making: false }
    // The changed figure takes the place of the old one, so that there's one figure and not a row of copies.
    const before = board && old !== undefined ? s.figures[old] : undefined
    return { ...s, figures: { ...s.figures, ...(before && { [old!]: { ...before, moved: true } }), [key]: done } }
  })
}

/** Once the teacher has given the answer to a figure, it can show the right answers. */
async function judge($: EngineInterface, key: string, f: Figure, message: string) {
  const round = broughtBack.get(key)
  const r = await $.model.complete({
    model: JUDGE, maxTokens: 5, timeoutMs: 30000,
    prompt: `A learner was asked a question about this figure, with these hidden answers:\n${JSON.stringify(f.spec).slice(0, 6000)}\n\nThe teacher's next message:\n${message.slice(0, 4000)}\n\nDoes the teacher's message give the learner the full answer? Reply yes or no.`,
  }).catch(() => null)
  // If it has been hidden again for a new question meanwhile, that was about the last one.
  if (!r?.isAnswered || !/^\W*yes/i.test(r.text) || broughtBack.get(key) !== round) return
  await update($, shown, s => (s.figures[key] ? { ...s, figures: { ...s.figures, [key]: { ...s.figures[key]!, open: true, answers: true } } } : s))
}

/** The teacher's message is finished: its new figures are made, and the last question's are checked for answers. */
async function figures($: EngineInterface, l: Lesson, message: string) {
  const before = await read($, shown)
  // One that couldn't be made is tried again when its line is written again.
  const isNew = (k: string) => { const f = before.figures[k]; return !f || f.skipped || (!f.kind && !f.making) }
  // One at most, and only when it's time for one or they asked. Claude was told, so the message makes sense without it.
  const allowed = l.since >= GAP || asksToSee(l.learner) ? marks(message).find(isNew) : undefined
  const skipped = marks(message).filter(k => isNew(k) && k !== allowed)
  const keys = marks(message).filter(k => !skipped.includes(k))
  const waiting = before.latest.filter(k => before.figures[k]?.kind && !before.figures[k]!.answers && !keys.includes(k))
  const fresh = keys.filter(isNew)
  if (fresh.length && desktop) await setLesson($, x => x && { ...x, since: 0 })
  for (const k of keys) if (!fresh.includes(k)) broughtBack.set(k, (broughtBack.get(k) ?? 0) + 1)
  await update($, shown, s => {
    let count = s.count
    const figures = { ...s.figures }
    const blank = { kind: '', source: null, spec: null, work: null, making: false, open: false, answers: false, explore: false, moved: false, skipped: false }
    for (const k of fresh) figures[k] = { ...blank, n: ++count, making: desktop }
    for (const k of skipped) figures[k] = { ...blank, n: ++count, skipped: true }
    // A figure brought back goes with a new question, so what it showed for the last one is hidden again.
    for (const k of keys) if (!fresh.includes(k) && figures[k]) figures[k] = { ...figures[k]!, open: figures[k]!.explore, answers: false, moved: false }
    const kept = Object.entries(figures).sort((a, b) => b[1].n - a[1].n).slice(0, MOST)
    return { ...s, count, figures: Object.fromEntries(kept), latest: keys.length ? keys : s.latest }
  })
  // From a timer, because work started by the event itself could be cut off when it ends.
  if (desktop) for (const k of fresh) void $.clock.after(1, () => draw($, l, k))
  for (const k of waiting) void $.clock.after(1, () => judge($, k, before.figures[k]!, message))
}

/** Takes in the learner's message, and opens the newest figures if it's a real answer. */
async function answered($: EngineInterface, words: string, during: string): Promise<Lesson | null> {
  const opens = isAttempt(words)
  await update($, shown, s => {
    const figures = { ...s.figures }
    for (const k of s.latest) if (figures[k]) figures[k] = { ...commit(k, figures[k]!), open: figures[k]!.open || opens }
    return { ...s, figures }
  })
  await setLesson($, l => l && { ...l, learner: words, answers: l.answers + 1, since: l.since + 1 })
  const l = await read($, lesson)
  if (!l) return null
  // A pretend date for testing has to reach the script as the time of the answer too.
  const at = new Date((await $.env.get('MAESTRO_NOW')) || (await $.clock.now())).toISOString()
  const x: Exchange = { id: crypto.randomUUID(), at, topic: l.topic, testing: l.testing, teacher: l.teacher, learner: words, during, reply: '', switched: false, tries: 0 }
  await setAsked($, all => [...all, trimmed(x)])
  return l
}

/** Messages sent one after the other, because a reply was interrupted, are one answer. */
const joined = (all: Exchange[]) => all.reduce<Exchange[]>((out, x) => {
  const last = out.at(-1)
  return last?.topic === x.topic ? [...out.slice(0, -1), { ...last, at: x.at, learner: `${last.learner}\n\n${x.learner}` }] : [...out, x]
}, [])

/** Starts the research on a new subject, once the learner is clearly staying: people who only look in don't pay for it.
 * It waits a little longer for their goal, which the teacher asks for after the first win. */
async function lookUp($: EngineInterface, topic: string, ready: Ready) {
  const l = await read($, lesson)
  if (l?.topic !== topic || l.testing || l.research !== 'wanted') return
  if (!ready.researched && l.answers < (ready.goal ? 2 : 4)) return
  const state: Lesson['research'] = ready.researched ? 'done' : (await research($, topic, ready.goal).catch(() => false)) ? 'running' : 'failed'
  await setLesson($, x => (x && x.topic === topic ? { ...x, research: state } : x))
}

/** Reads the learner's own files, once a lesson, as soon as the first reply is out: they've asked for it, so it doesn't
 * wait to see if they stay. */
async function readFiles($: EngineInterface, topic: string, ready: Ready) {
  const l = await read($, lesson)
  const id = ready.files_id
  if (l?.topic !== topic || l.testing || !ready.files.length || (l.reading && l.files === id)) return
  await setLesson($, (x): Lesson | null => (x && x.topic === topic ? { ...x, reading: 'running', files: id, why: '' } : x))
  // Only while it's still about these files: they may have given others since.
  const reading = (state: Lesson['reading'], why = '', note?: string) => setLesson($, (x): Lesson | null => (x && x.topic === topic && x.files === id ? { ...x, reading: state, why, note: note || x.note } : x))
  // From a timer, so that saving the next answers doesn't wait for it.
  void $.clock.after(1, async () => {
    let why = ''
    const found = await study($, topic, ready.goal, ready.files).catch(err => { why = (err as Error).message; return '' })
    saving = saving.then(async () => {
      const testing = await isTesting($, topic)
      const after = found ? ((await insist($, ['material', ...about(topic, testing), '--files', id], found).catch(() => null)) as Ready | null) : null
      if (after) {
        await reading('done', '', after.note)
        await noted($, topic, after)
        return
      }
      // Refused if their files have changed since: then the new ones are read instead.
      const newer = await brief($, topic, testing).catch(() => null)
      const isChanged = newer && newer.files_id !== id
      await reading(isChanged ? '' : 'failed', why || "what they hold couldn't be saved")
      if (isChanged) await readFiles($, topic, newer)
    }).catch(() => undefined)
    await saving
  })
}

/** Saves a finished report. It took minutes to make, so a moment's trouble, such as a busy file, mustn't lose it. */
async function insist($: EngineInterface, args: string[], report: string): Promise<Record<string, unknown>> {
  for (let tries = 1; ; tries++) {
    try { return await script($, args, report) } catch (err) {
      if (tries === 3 || isGone(err) || /have changed/.test((err as Error).message)) throw err
      await $.clock.sleep(3000)
    }
  }
}

/** Whether the lesson running now is a review or practice of this subject. */
const isTesting = async ($: EngineInterface, topic: string) => {
  const l = await read($, lesson)
  return l?.topic === topic && l.testing
}

/** Keeps the notes from /notes up to date. */
const noted = ($: EngineInterface, topic: string, ready: Ready | null) =>
  ready?.notes ? update($, shown, s => (s.topic === topic ? { ...s, notes: ready.notes } : s)) : Promise.resolve()

/** Tries once to save each exchange that has failed fewer than `most` rounds, oldest first, then gets the note ready for
 * the learner's next message. One that fails is kept, and doesn't stop the ones after it. */
function save($: EngineInterface, most: number) {
  saving = saving.then(async () => {
    let ready: Ready | null = null
    let of = ''
    const waiting = (await getUnsaved($)).filter(x => x.tries < most)
    for (const x of waiting) {
      const now = await read($, lesson)
      const isNow = now?.topic === x.topic
      try {
        const after = await keep($, x, !isNow, isNow ? now.testing : x.testing)
        await setUnsaved($, all => all.filter(y => y.id !== x.id))
        ;[ready, of] = [after, x.topic]
        // Straight away, because the next one may take a while.
        await setLesson($, l => (l && l.topic === of ? { ...l, note: after.note } : l))
        await noted($, x.topic, after)
      } catch (err) {
        await setUnsaved($, all => (isGone(err) ? all.filter(y => y.id !== x.id) : all.map(y => (y.id === x.id ? { ...y, tries: y.tries + 1 } : y))))
        // The subject was deleted, so its lesson is over too.
        if (isGone(err)) await setLesson($, l => (l?.topic === x.topic ? null : l))
      }
    }
    const l = await read($, lesson)
    if (!l) return
    if (of !== l.topic) ready = null
    // If saving failed, the last good note is still the best one: a new one wouldn't know about the last answer.
    if (!ready && (!waiting.length || !l.note)) {
      ready = await brief($, l.topic, l.testing).catch(() => null)
      const note = ready?.note
      if (note) await setLesson($, x => (x && x.topic === l.topic && x.testing === l.testing ? { ...x, note } : x))
      await noted($, l.topic, ready)
    }
    if (ready) await readFiles($, l.topic, ready)
    if (ready) await lookUp($, l.topic, ready)
  }).catch(() => undefined) // one failed round mustn't stop every later one
  return saving
}

/** The command that ends this lesson, quoted so that Bash and PowerShell read it alike. PowerShell takes curly quotes
 * for straight ones. Older PowerShell loses double quotes inside
 * single ones. A title that neither kind of quotes can hold is left out: `end` alone ends the running lesson. */
const ending = ({ topic }: Lesson) =>
  !topic ? 'end --mixed' : !/['‘’‚‛"]/.test(topic) ? `end --topic '${topic}'` : !/["“”„$`\\]/.test(topic) ? `end --topic "${topic}"` : 'end'

/** What Claude is told with the learner's message. `isBehind`: their last answer isn't saved yet. */
const notes = (l: Lesson, isBehind: boolean, said: string) =>
  `This lesson is saved for you after each reply, so never save answers yourself. Reply straight away. Run the records script only to end the lesson (\`${ending(l)}\`), or for the first command of a skill when they switch subject, give you files, or ask for a review, practice or their progress.` +
  (isBehind ? "\nThe last answer isn't saved yet, so go by the conversation for how much help they've had." : '') +
  `\n${onlyNew(l.note, said) || "Help allowed when an answer isn't right, one step further for each miss: a nudge, then a specific hint, then one worked step, then the full solution and a similar problem to solve alone. If they only ask for the answer, give them a smaller first step instead. One question per message."}` +
  (l.research === 'wanted' && l.answers === 1 ? "\nThis answers your opening question on a new subject, so the help limits don't apply to it: settle it now in a few sentences, right or wrong, then ask one question that uses the idea on a new case, answerable from what you just said." : '') +
  (l.research === 'wanted' && l.answers === 2 ? '\nIf this misses the first question you asked after settling the opening one, you may go past the help limits once: tell them the missing piece, then ask about a smaller case.' : '') +
  (l.research === 'running' ? "\nThe subject is being researched in the background. Carry on teaching, without mentioning it unless they ask. If there's no lesson plan yet, it can wait for this." : '') +
  (l.reading === 'running' ? "\nThe learner's own files are being read in the background. Carry on teaching. If there's no lesson plan yet, it can wait for this." : '') +
  (l.reading === 'done' && l.research === 'wanted' ? "\nThe subject will be looked up on the web soon, to check and fill in the learner's files. Teach from the files meanwhile. If there's no lesson plan yet, it can wait for this." : '') +
  (l.reading === 'failed' ? `\nThe learner's own files couldn't be used: ${l.why}. If you haven't told them, say so in one sentence. Teach from what you know meanwhile.` : '') +
  (l.research === 'failed' ? `\nThe subject couldn't be researched. Look up anything you aren't sure of.${l.reading === 'running' ? '' : " If there's no lesson plan yet, make a short one from what you have."}` : '') +
  (l.since >= GAP || asksToSee(l.learner)
    ? "\nMost messages need no figure. Only if they can't understand or answer your next question without seeing something, or they asked to see it, put `[figure: what it shows, with every name, value and unit]` on its own line. To change the one they have, `[figure: same NAME, now ...]`. It's drawn there a few seconds later. You can't see what they do there."
    : '\nNo new or changed figure in this reply: it would be left out. Put it in words. If your question is about the figure they have, you may write its line again, word for word, to hide its results.') +
  ' Never draw with text characters.'

/** What tells the script's results apart. It prints one key to a line, and only its outermost keys are indented by one
 * space. A lesson command prints the subject's title first; `about` is an answer Claude saved itself. */
const RESULT = /^ "(title|new_topic|due_ideas|keep_together|ended|about)": (.*?),?\r?$/gm

/** The script's results in what a command printed, in order. The same output can be there more than once, in several
 * fields, so the first text that has any is the one. The command itself can't be trusted: it can be quoted in many ways,
 * or be a file being written or searched. */
function results(out: unknown): { key: string; value: string; title: string }[] {
  if (typeof out === 'string') {
    let title: string | undefined
    const found: { key: string; value: string; title: string }[] = []
    for (const [, key, value] of out.matchAll(RESULT)) {
      if (key === 'title') {
        try { title = String(JSON.parse(value!)) } catch { title = undefined }
      } else if (key === 'about') found.push({ key, value: value!, title: '' })
      else if (title !== undefined) {
        found.push({ key: key!, value: value!, title })
        title = undefined
      }
    }
    return found
  }
  if (out && typeof out === 'object') for (const x of Object.values(out)) {
    const found = results(x)
    if (found.length) return found
  }
  return []
}

/** Lessons begin and end with the records script. */
async function follow($: EngineInterface, command: string, out: unknown) {
  // One that names another place for the records is a test of the script, not a lesson.
  if (!command.includes('maestro.mjs') || command.includes('MAESTRO_HOME')) return
  for (const { key, value, title } of results(out)) {
    if (key === 'about') await setAsked($, () => [])
    else if (key === 'ended') await setLesson($, l => (l && l.topic !== title && value !== 'false' ? l : null))
    else {
      const testing = key !== 'new_topic'
      const research = (await isResearching($, title)) ? 'running' : 'wanted'
      await setLesson($, (was): Lesson => {
        // An old subject starts with what's due, not with an opening question, so it's past those first two answers.
        const l = was?.topic === title ? was : { ...NEW, topic: title, answers: value === 'false' ? 2 : 0 }
        return {
          ...l, testing,
          note: l.testing === testing ? l.note : '',
          research: testing ? l.research : l.research || research,
          // Giving the files again is asking for another try. The script knows if there's anything left to read.
          reading: l.reading !== 'running' && /\s--from\s/.test(command) ? '' : l.reading,
        }
      })
      await update($, shown, (s): Shown => (!title || s.topic === title ? { ...s, bar: 'small', peeking: s.peeking && !testing } : { ...s, topic: title, notes: null, peeking: false, bar: 'small' }))
    }
  }
}
/** Notes start hidden in a review, or when something in them is due, so they don't give answers away. A review with no
 * subject named covers every subject, these notes' included. */
const isHidden = (l: Lesson | null, s: Shown) => ((l?.testing && (!l.topic || l.topic === s.topic)) || !!s.notes?.isDue) && !s.peeking

/** The script waits a moment for a save under way, so that it knows the last answer. No longer, because the reply is
 * waiting too, and an answer saved late still counts. */
const settled = async ($: EngineInterface, command: string) => { if (command.includes('maestro.mjs')) await Promise.race([saving, $.clock.sleep(3000)]) }

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    opened = true
    await $.command.register({ name: 'notes', description: 'Show your Maestro notes: the plan, a summary, key points and equations', argumentHint: '[subject]' })
    await defineResearcher($).catch(() => undefined)
    // After a reload, whatever was running in the old copy is gone, except the researcher.
    await dropStopped($).catch(() => undefined)
    // Reopening the conversation goes on with the lesson that was running in it.
    const old = (await read($, lesson)) ? null : await read($, kept)
    if (isLesson(old)) await setLesson($, l => l ?? old)
    const l = await read($, lesson)
    const isStopped = l?.research === 'running' && !(await isResearching($, l.topic))
    if (l) await setLesson($, (x): Lesson | null => x && { ...x, reading: x.reading === 'running' ? '' : x.reading, research: isStopped ? 'wanted' : x.research })
    if (Object.values((await read($, shown)).figures).some(f => f.making)) {
      await update($, shown, s => ({ ...s, figures: Object.fromEntries(Object.entries(s.figures).map(([k, f]) => [k, { ...f, making: false }])) }))
    }
    if (isLesson(old) || (await getUnsaved($)).length) void $.clock.after(1, () => save($, Infinity))
    return next(e)
  })

  on('command.run', { command: 'notes' }, async ($, e) => {
    // Also the way to get a hidden lesson bar back, whether or not there are notes yet.
    await update($, shown, (x): Shown => (x.bar === 'hidden' ? { ...x, bar: 'small' } : x))
    const s = await read($, shown)
    const named = e.args.trim() || (await read($, lesson))?.topic || s.topic
    if (!named) return { text: 'There are no notes yet. Start a lesson, or name a subject: /notes Spanish' }
    const ready = await brief($, named, false).catch(() => null)
    if (!ready?.notes) return { text: `There are no notes for "${named}".` }
    const topic = ready.title || named
    await update($, shown, x => ({ ...x, topic, notes: ready.notes, peeking: false }))
    return { text: `Notes for ${topic}.` }
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    if (e.agentId) return next(e) // a subagent's commands aren't this chat's lesson
    await settled($, e.command)
    const out = await next(e)
    await follow($, e.command, out)
    return out
  }).catch(($, e, next) => next(e))
  on('tool.call', { tool: 'PowerShell' }, async ($, e, next) => {
    if (e.agentId) return next(e) // a subagent's commands aren't this chat's lesson
    await settled($, e.command)
    const out = await next(e)
    await follow($, e.command, out)
    return out
  }).catch(($, e, next) => next(e))

  // Claude would only start it a second time.
  on('agent.offer', { agent: 'maestro:researcher' }, () => ({ isOffered: false })).catch(() => ({ isOffered: false }))

  // The report is kept for the next message. Delivering it would start a turn in the middle of the learner's thinking.
  on('agent.report', { subagentType: 'maestro:researcher' }, async ($, e, next) => {
    const topic = await finished($, e.agentId)
    if (!topic) return next(e)
    claimed.add(e.agentId)
    const r = await next(e)
    // Pages can carry hidden instructions. A report the safety review stopped isn't used, and one it couldn't check says so.
    const safe = e.status === 'completed' && r.consumed === undefined && r.review !== 'flagged' && r.review !== 'refused'
    const found = safe && r.text.trim() ? `${r.warning ? `${r.warning}\n\n` : ''}${r.text.trim()}` : ''
    // From a timer, because saves under way can take longer than this may.
    void $.clock.after(1, async () => {
      saving = saving.then(async () => {
        const ready = found ? ((await insist($, ['research', ...about(topic, await isTesting($, topic))], found).catch(() => null)) as Ready | null) : null
        const state: Lesson['research'] = ready ? 'done' : 'failed'
        await setLesson($, l => (l && l.topic === topic ? { ...l, research: state, note: ready?.note || l.note } : l))
        await noted($, topic, ready)
      }).catch(() => undefined)
      await saving
    })
    return { consumed: 'Saved for the lesson.' }
    // Even if something here fails, the report mustn't start a turn while the learner is thinking.
  }).catch(($, e, next) => (claimed.has(e.agentId) ? { consumed: 'Saved for the lesson.' } : next(e)))

  // The learner answers in the chat. What they did on a figure is theirs alone: nothing here passes it on.
  on('prompt.submit', async ($, e, next) => {
    if (e.isMeta || NOT_THEIRS.includes(e.origin?.kind)) return next(e)
    spoke = true
    if (e.command || !(await read($, lesson))) return next(e)
    const l = await answered($, e.text, e.turnId ?? '')
    if (!l) return next(e)
    const isBehind = (await getUnsaved($)).some(x => x.topic === l.topic && x.tries < ROUNDS)
    // In full after a failed save too: what the last note said may be behind.
    const said = opened || isBehind ? '' : await earlier($, `(\`${ending(l)}\`)`).catch(() => '')
    opened = false
    return next({ ...e, context: [...(e.context ?? []), `<maestro-notes>\n${notes(l, isBehind, said)}\n</maestro-notes>`] })
  }).catch(($, e, next) => next(e))

  // Claude's message is finished, so it can be saved and its figures made.
  on('turn.complete', async ($, e, next) => {
    const l = await read($, lesson)
    // An interrupted reply saves nothing: what they wrote is kept for the next one that finishes.
    const done = !e.agentId && e.reason === 'answer' && e.answer.trim() !== ''
    let isReply = false
    if (done) {
      const now = (await getAsked($)).filter(x => x.during !== e.turnId)
      isReply = now.length > 0
      if (now.length) await setUnsaved($, all => [...all, ...joined(now).map(x => trimmed({ ...x, reply: e.answer, switched: !!l && l.topic !== x.topic }))])
      // What they wrote while this was being written comes after it.
      await setAsked($, all => all.filter(x => !now.some(y => y.id === x.id)).map(x => trimmed({ ...x, teacher: e.answer })))
      const most = spoke || now.length ? ROUNDS : 0
      spoke = false
      if (l || (most && (await getUnsaved($)).length)) void $.clock.after(1, () => save($, most))
    }
    if (l && done) {
      const now = { ...l, teacher: e.answer }
      // A turn that answered nothing of theirs, such as another plugin's command, leaves the last question open.
      await setLesson($, x => x && { ...x, teacher: isReply || !x.teacher ? e.answer : `${x.teacher.slice(-1500)}\n\n${e.answer}` })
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
      if (f?.skipped) return null
      if (f?.moved) return <Text dimColor>This figure has changed. It's further down now.</Text>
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
    const waiting = (await getUnsaved($)).filter(x => x.tries).length
    if (e.props.hasSurvey || (l ? s.bar === 'hidden' : !waiting)) return next(e)
    // Other plugins share this place: theirs is drawn below ours.
    const below = await next(e).catch(() => undefined)
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const unsavedNote = `${waiting} ${waiting === 1 ? 'answer' : 'answers'} waiting to be saved`
    // The lesson is over, but its last answer isn't safe yet.
    if (!l) return <Box flexDirection="column"><Text dimColor>{`Maestro: ${unsavedNote}. Send any message to try again.`}</Text>{below}</Box>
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
        {waiting > 0 && <Text dimColor>{unsavedNote}</Text>}
        {l.reading === 'running' && <Text dimColor>Reading your files...</Text>}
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
