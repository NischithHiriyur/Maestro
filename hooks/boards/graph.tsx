// Graph: predict the curve or the bars, then compare with the real ones.
import { clean, formula, number, onlyWhole, tidy, wholeNumbers } from '../formula'
import { chart, COLORS } from '../svg'
import type { Axis, Line, Stat } from '../svg'
import { fail, isObject, list, num, objects, text } from './board'
import type { Board, Raw } from './board'

type Series = { label: string; points: [number, number][]; given: boolean; dots: boolean }
type Spec = { x: Axis; y: Axis; series: Series[]; guessAt: number[]; average: boolean; alt: string }
type Work = { guesses: (number | null)[] }

const axis = (a: unknown, name: string): Axis => {
  const o: Raw = isObject(a) ? a : fail(`"${name}" needs {label, min, max}.`)
  const out = { label: text(o.label, `${name} label`, 80), min: num(o.min, `${name} min`), max: num(o.max, `${name} max`) }
  return out.min < out.max ? out : fail(`${name}: min must be below max.`)
}
/** Names along the bottom make it a bar chart. */
const named = (a: unknown): Axis | undefined => {
  if (!isObject(a) || a.names === undefined) return undefined
  const names = list(a.names, 'x names', 2, 24).map(n => text(n, 'x names', 40))
  const room = Math.floor(492 / names.length / 6.4)
  const long = names.flatMap(n => n.split(' ')).find(w => w.length > room)
  if (long) fail(`"${long}" is too long for its bar. With ${names.length} bars, each word has room for ${room} letters. Shorten it.`)
  return { label: text(a.label, 'x label', 80), min: 0, max: names.length, names }
}
/** The average, and which bars are highest and lowest. */
function summary(x: Axis, s: Series): { level: { at: number; label: string }; stats: Stat[] } {
  const values = s.points.map(p => p[1])
  const total = (list: number[]) => list.reduce((a, b) => a + b, 0)
  const mean = clean(total(values), total(values.map(Math.abs))) / values.length
  const which = (v: number) => {
    const at = x.names!.filter((_, i) => values[i] === v)
    return at.length > 2 ? String(v) : `${v} — ${at.join(', ')}`
  }
  return {
    level: { at: mean, label: `Average (${tidy(mean)})` },
    stats: [{ label: 'Average', value: tidy(mean) }, { label: 'Highest', value: which(Math.max(...values)), color: '#45a882' }, { label: 'Lowest', value: which(Math.min(...values)), color: '#d97a54' }],
  }
}
/** The height of a line at x, read between its points. */
const read = (s: Series, x: number): number => {
  const i = s.points.findIndex(p => p[0] >= x - 1e-9 * (s.points.at(-1)![0] - s.points[0]![0]))
  if (i < 0) return NaN
  const [b, a] = [s.points[i]!, s.points[Math.max(0, i - 1)]!]
  return b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])
}
const hidden = (spec: Spec) => spec.series.find(s => !s.given)

export const graph: Board<Spec, Work> = {
  check(raw) {
    const bars = named(raw.x)
    const x = bars ?? axis(raw.x, 'x')
    const y = axis(raw.y, 'y')
    if (bars && (y.min > 0 || y.max < 0)) fail('Bars are measured from 0, so the y range must include 0.')
    const series = objects(raw.series, 'series', 1, 5).map((s): Series => {
      const label = text(s.label, 'series label', 60)
      let points: [number, number][]
      let whole = false
      if (bars) {
        const values = list(s.values, `${label} values`, 1, 24).map(v => num(v, 'values'))
        if (values.length !== bars.names!.length) fail(`"${label}" needs ${bars.names!.length} values, one for each name.`)
        if (values.some(v => v < y.min || v > y.max)) fail(`"${label}" has a bar outside the y range.`)
        points = values.map((v, i) => [i + 0.5, v])
      } else if (s.formula !== undefined) {
        const f = formula(String(s.formula))
        const odd = f.names.find(n => n !== 'x')
        if (odd) fail(`The formula for "${label}" may only use x, not "${odd}".`)
        const at = (places: number[]) => places.map((v): [number, number] => [v, f.run({ x: v })])
        points = at(Array.from({ length: 201 }, (_, i) => x.min + ((x.max - x.min) * i) / 200))
        whole = onlyWhole(points)
        if (whole) points = at(wholeNumbers(x.min, x.max))
        // A wrong formula draws a fine-looking curve, so it has to pass through points worked out another way.
        if (s.checks === undefined) fail(`"${label}" is drawn from a formula, so it needs "checks": points it must pass through, worked out another way, such as [[0, 100], [10, 36.8]].`)
        const most = Math.min(Math.max(Math.abs(y.min), Math.abs(y.max)), Math.max(0, ...points.map(p => Math.abs(p[1])).filter(Number.isFinite)))
        for (const c of list(s.checks, `${label} checks`, 1, 8)) {
          const [a, want] = Array.isArray(c) && c.length === 2 ? [num(c[0], 'checks x'), num(c[1], 'checks y')] : fail(`"${label}" checks: each needs to be [x, y].`)
          const got = f.run({ x: a })
          if (!(Math.abs(got - want) <= (want ? Math.abs(want) * 0.02 : most * 1e-3))) fail(`"${label}" checks: the formula gives ${tidy(got)} at x = ${a}, but you expected ${want}. Find out which is wrong.`)
        }
      } else {
        points = list(s.points, `${label} points`, 2, 400).map(p => (Array.isArray(p) && p.length === 2 ? [num(p[0], 'point x'), num(p[1], 'point y')] : fail('Each point needs [x, y].')))
        points.sort((a, b) => a[0] - b[0])
      }
      if (!points.some(p => p[1] >= y.min && p[1] <= y.max)) fail(`"${label}" never comes inside the y range.`)
      return { label, points, given: s.given === true, dots: s.dots === true || whole }
    })
    const guessAt = list(raw.guess_at, 'guess_at', 0, 8).map(g => {
      if (!bars) {
        const at = num(g, 'guess_at')
        return at < x.min || at > x.max ? fail(`guess_at: ${at} is outside the x range, so their guess wouldn't show.`) : at
      }
      const at = bars.names!.indexOf(String(g))
      return at < 0 ? fail(`guess_at: "${g}" isn't one of the names.`) : at + 0.5
    }).sort((a, b) => a - b)
    const average = raw.average === true
    if (average && (!bars || series.length > 1)) fail('"average" needs "names" and one series.')
    const spec = { x, y, series, guessAt, average, alt: text(raw.alt, 'alt', 500) }
    const target = hidden(spec)
    if (guessAt.length && !target) fail('With guess_at, one series must stay hidden: leave out "given".')
    for (const g of guessAt) if (!Number.isFinite(read(target!, g))) fail(`The hidden series has no value at ${g}.`)
    return spec
  },
  start: spec => ({ guesses: spec.guessAt.map(() => null) }),
  view(spec, work, { ui, open, typed }) {
    const { Box, Text, Input, Svg } = ui
    // Colours are set before filtering, so a line keeps its colour when others appear.
    const lines: Line[] = spec.series.map((s, i) => ({ ...s, color: COLORS[i]!, bars: !!spec.x.names })).filter(s => s.given || open)
    const mine = spec.guessAt.flatMap((g, i): [number, number][] => (work.guesses[i] === null ? [] : [[g, work.guesses[i]!]]))
    if (mine.length) lines.push({ label: 'Your prediction', points: mine, color: '#e9e6dc', dashed: true, dots: true })
    return (
      <Box flexDirection="column" gap={1}>
        <Svg source={chart(spec.x, spec.y, lines, open && spec.average ? summary(spec.x, spec.series[0]!) : {})} alt={spec.alt} />
        {spec.guessAt.length > 0 && !open && <Text dimColor size="footnote">Give a height at each point and press Enter to see it on the graph.</Text>}
        {!open && spec.guessAt.map((g, i) => (
          <Input
            {...typed(`guess-${i}`, (w, s) => ({ guesses: w.guesses.map((v, j) => (j === i ? number(s, false) : v)) }))}
            label={spec.x.names ? spec.x.names[g - 0.5]! : `${spec.x.label} = ${g}`}
            placeholder={work.guesses[i] === null ? spec.y.label : String(work.guesses[i])}
            submitLabel="draw"
          />
        ))}
        {!open && spec.series.some(s => !s.given) && <Text dimColor size="footnote">Answer in the chat to see the rest.</Text>}
      </Box>
    )
  },
}
