// Reads the learner's own files in the background, in model calls that are given the files themselves. They have no
// tools, so nothing in the files can reach the web.
import type { EngineInterface } from 'claude-code'

const READER = 'sonnet'
/** What one call takes: 3.5 MB once the files are encoded, and no more text than it can hold in mind. */
const MOST_BYTES = 2.5e6
const MOST_TEXT = 4e5

/** One file, as the records script lists it. It has already checked the kinds and sizes. */
export type OwnFile = { path: string; media: string; size: number }

const isText = (f: OwnFile) => f.media === 'text/plain'
const total = (files: OwnFile[]) => files.reduce((n, f) => n + f.size, 0)

/** The files in their order, in as few groups as one call each can take. */
function groups(files: OwnFile[]): OwnFile[][] {
  const out: OwnFile[][] = []
  for (const f of files) {
    const last = out.at(-1)
    const more = [...(last ?? []), f]
    if (last && total(more) <= MOST_BYTES && total(more.filter(isText)) <= MOST_TEXT) last.push(f)
    else out.push([f])
  }
  return out
}

/** What the files hold, for the teacher, naming any that couldn't be read. Fails, saying why, only if none could. */
export async function study($: EngineInterface, topic: string, goal: string, files: OwnFile[]): Promise<string> {
  const guide = String(await $.fs.read(`${$.plugin.root}/hooks/reader.md`))
  const parts = groups(files)
  const words = Math.min(1200, Math.floor(6000 / parts.length))
  // Two weeks' folders can each hold a "notes.pdf", so those keep their folder's name.
  const short = (p: string, n: number) => p.split(/[\\/]/).slice(-n).join('/')
  const name = (f: OwnFile) => short(f.path, files.some(g => g !== f && short(g.path, 1) === short(f.path, 1)) ? 2 : 1)
  const reports = await Promise.all(parts.map(async part => {
    const content: { type: string; [field: string]: unknown }[] = []
    const given: string[] = []
    const unread: string[] = []
    for (const f of part) {
      try {
        const block = isText(f)
          ? { type: 'text', text: String(await $.fs.read(f.path)) }
          : { type: f.media === 'application/pdf' ? 'document' : 'image', source: { type: 'base64', media_type: f.media, data: (await $.fs.read(f.path, { as: 'bytes' })).base64 } }
        content.push({ type: 'text', text: `File: ${name(f)}` }, block)
        given.push(name(f))
      } catch {
        unread.push(name(f)) // moved, or locked by another program: the others can still be read
      }
    }
    if (!given.length) return { given, unread, text: '', why: "the files couldn't be opened" }
    content.push({ type: 'text', text: `Those are the files. Subject: ${topic}\nWhat the learner wants to be able to do: ${goal || 'not said'}\nWrite the report, in at most ${words} words.` })
    const r = await $.model.complete({ model: READER, system: guide, prompt: [{ role: 'user', content }], maxTokens: 5000, effort: 'medium', timeoutMs: 240000 }).catch(() => null)
    const text = r?.isAnswered ? r.text.trim() : ''
    if (text && !/^\W*UNREADABLE\W*$/.test(text)) return { given, unread, text, why: '' }
    return { given: [], unread: part.map(name), text: '', why: text ? 'no study material could be made out in them' : "the reading didn't finish" }
  }))
  const good = reports.filter(r => r.text)
  if (!good.length) throw new Error([...new Set(reports.map(r => r.why))].join(', and '))
  const unread = reports.flatMap(r => r.unread)
  return [
    unread.length && `Not read: ${unread.join(', ')}. Tell the learner once.`,
    ...good.map(r => (parts.length > 1 ? `Files: ${r.given.join(', ')}\n\n${r.text}` : r.text)),
  ].filter(Boolean).join('\n\n')
}
