import type { ElementTable, RenderElement } from 'claude-code'

/** What a board gets when it draws itself. */
export type Ctx<W> = {
  ui: ElementTable<'desktop'>
  /** False while the learner still has to predict: draw no outcome, and lock what would show it. */
  open: boolean
  /** True once the teacher has shown the right answers. */
  answers: boolean
  set: (change: (work: W) => W) => Promise<void>
  /** Handlers for a text box. What's typed counts when Enter is pressed, or once they answer in the chat. */
  typed: (key: string, apply: (work: W, text: string) => W) => { key: string; onInput: (v: string) => void; onSubmit: (v: string) => void }
}
export type Board<S, W> = {
  /** Reads what Claude sent. Throws an Error that says how to fix it. */
  check: (raw: Raw) => S
  start: (spec: S) => W
  view: (spec: S, work: W, ctx: Ctx<W>) => RenderElement
}

export type Raw = Record<string, unknown>
export const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x)
export const fail = (why: string): never => {
  throw new Error(why)
}
export const list = (x: unknown, name: string, least = 0, most = 60): unknown[] => {
  if (x === undefined && least === 0) return []
  if (!Array.isArray(x) || x.length < least || x.length > most) return fail(`"${name}" needs a list of ${least} to ${most}.`)
  return x
}
export const text = (x: unknown, name: string, most = 4000): string => {
  if (typeof x !== 'string' || !x.trim()) return fail(`"${name}" needs some text.`)
  if (x.length > most) return fail(`"${name}" is over ${most} characters.`)
  return x
}
export const optional = (x: unknown, name: string, most?: number) => (x === undefined || x === '' ? undefined : text(x, name, most))
export const num = (x: unknown, name: string): number => (typeof x === 'number' && Number.isFinite(x) ? x : fail(`"${name}" needs a number.`))
export const objects = (x: unknown, name: string, least = 0, most = 60): Raw[] =>
  list(x, name, least, most).map((o, i) => (isObject(o) ? o : fail(`"${name}" item ${i + 1} needs to be an object.`)))

/** What a menu holds before anything is chosen. `text` refuses blank words, so no answer can be the same. */
export const PICK = ' '

/** Compares answers the way a fair marker would: spaces, capitals and full stops don't matter, unless told otherwise. */
export const plain = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').replace(/(?<=[^.!])[.!]$/, '')

/** Mixes a list up, the same way every time for the same list. */
export function mixed<T>(items: T[], seed: string): T[] {
  let s = [...seed].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7)
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0
    const j = (s >>> 8) % (i + 1)
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}
