// Picture: look at it, label its numbered spots, or find what's wrong with it.
import { esc, GUESS, drawing, INK, PAPER, show, wordsIn } from '../svg'
import type { Drawing } from '../svg'
import { fail, list, mixed, num, objects, optional, PICK, plain, text } from './board'
import type { Board } from './board'

type Spec = {
  before: Drawing
  after?: Drawing
  alt: string
  caption?: string
  labels: { x: number; y: number; answer: string }[]
  options: string[]
}
type Work = { picks: string[] }

const mark = (picks: string[], i: number, answer: string) => (!picks[i] ? '' : picks[i] === answer ? '✓' : '✗')

/** Is the answer written here as a word of its own? "D" isn't given away by "keyboard", or by "D♭". */
function says(words: string, answer: string, prose: boolean): boolean {
  const a = plain(answer)
  // Some scripts don't put spaces between words.
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(a)) return plain(words).includes(a)
  const letter = a.length === 1
  // In a sentence, "A" and "I" are ordinary words, and a small letter isn't a name.
  if (letter && prose && /[ai]/.test(a)) return false
  const exact = (letter ? answer.trim() : a).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])${exact}(?![\\p{L}\\p{N}♭♯#])`, 'u').test(letter ? words : plain(words))
}

export const picture: Board<Spec, Work> = {
  check(raw) {
    const before = drawing(raw.svg)
    const after = raw.svg_after === undefined ? undefined : drawing(raw.svg_after, 'svg_after')
    const labels = objects(raw.labels, 'labels', 0, 12).map(l => ({ x: num(l.x, 'labels x'), y: num(l.y, 'labels y'), answer: text(l.answer, 'labels answer', 80) }))
    const box = (d: Drawing) => `${d.x} ${d.y} ${d.w} ${d.h}`
    if (after && labels.length && box(after) !== box(before)) fail(`svg_after needs the same viewBox as svg, "${box(before)}", because the numbered labels stay in the same places on both.`)
    const alt = text(raw.alt, 'alt', 500)
    const drawn = wordsIn(String(raw.svg))
    const prose = `${alt} ${raw.caption ?? ''}`
    for (const l of labels) {
      if (says(drawn, l.answer, false) || says(prose, l.answer, true)) fail(`The picture, alt or caption already says "${l.answer}", which is a label to work out. Take it out.`)
      if (l.x < before.x || l.x > before.x + before.w || l.y < before.y || l.y > before.y + before.h) fail(`The spot for "${l.answer}" is outside the viewBox.`)
    }
    const extra = list(raw.extra_options, 'extra_options', 0, 12).map(o => text(o, 'extra_options', 80))
    const names = [...new Set([...labels.map(l => l.answer), ...extra])]
    if (labels.length && names.length === 1) fail(`"${names[0]}" is the only name to choose, which gives it away. Add wrong ones as "extra_options".`)
    return { before, ...(after && { after }), alt, caption: optional(raw.caption, 'caption', 300), labels, options: mixed(names, names.join()) }
  },
  start: spec => ({ picks: spec.labels.map(() => '') }),
  view(spec, work, { ui, open, answers, set }) {
    const { Box, Text, Svg, Select } = ui
    const d = open && spec.after ? spec.after : spec.before
    const size = d.w / 28
    // Answers run towards the middle, so that none is cut off at the edge.
    const side = (x: number) => (x > d.x + d.w / 2 ? -1 : 1)
    const spots = spec.labels.map((l, i) => `<circle cx="${l.x}" cy="${l.y}" r="${size * 0.8}" fill="${GUESS}" stroke="#fff" stroke-width="${size / 8}"/><text x="${l.x}" y="${l.y + size * 0.36}" font-size="${size}" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text>`
      + (answers ? `<text x="${l.x + side(l.x) * size}" y="${l.y + size * 0.36}" text-anchor="${side(l.x) < 0 ? 'end' : 'start'}" font-size="${size * 0.9}" font-weight="700" fill="${INK}" stroke="${PAPER}" stroke-width="${size / 6}" paint-order="stroke">${esc(l.answer)}</text>` : '')).join('')
    return (
      <Box flexDirection="column" gap={1}>
        <Svg source={show(d, spots)} alt={spec.alt} />
        {spec.caption && <Text dimColor size="footnote">{spec.caption}</Text>}
        {spec.labels.map((l, i) => (
          <Box key={`label-${i}`} gap={1} alignItems="center">
            <Select
              key={`pick-${i}`}
              label={`${i + 1}`}
              options={[{ label: 'Choose...', value: PICK }, ...spec.options.map(o => ({ label: o, value: o }))]}
              value={work.picks[i] || PICK}
              onSelect={v => void set(w => ({ picks: w.picks.map((p, j) => (j === i ? (v === PICK ? '' : v) : p)) }))}
            />
            {open && <Text>{mark(work.picks, i, l.answer)}</Text>}
            {answers && work.picks[i] !== l.answer && <Text dimColor>{l.answer}</Text>}
          </Box>
        ))}
      </Box>
    )
  },
}
