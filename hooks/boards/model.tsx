// Model: change something and see what follows. Formulas link the controls to the outcomes.
import { formula, number, onlyWhole, tidy, wholeNumbers } from '../formula'
import type { Vars } from '../formula'
import { chart, drawing, fill, flipbook, holes, range, show } from '../svg'
import { fail, isObject, list, num, objects, optional, text } from './board'
import type { Board, Raw } from './board'

type Control = { name: string; label: string; min: number; max: number; step: number; value: number; unit: string; open: boolean; whole: boolean; choices?: { label: string; value: number }[] }
type Output = { name: string; label: string; unit: string; digits?: number }
type Spec = {
  controls: Control[]
  formulas: [string, string][]
  change?: { until: number; unit: string; start: [string, string][]; rates: [string, string][] }
  outputs: Output[]
  plot?: { x: string; lines: string[]; label: string }
  svg?: string
  before?: string
  alt: string
  simplified?: string
}
type Work = { values: Vars; t: number; playing: boolean }

const STEPS = 240
const NAME = /^[A-Za-z_]\w*$/
const named = (x: unknown, name: string): [string, string][] => {
  if (x === undefined) return []
  if (!isObject(x)) return fail(`"${name}" needs names and formulas, such as {"area": "w*h"}.`)
  return Object.entries(x).map(([k, f]) => {
    if (!NAME.test(k)) fail(`"${k}" in ${name} isn't a usable name. Use letters, digits and _.`)
    return [k, String(f)]
  })
}

/**
 * Every moment from the start to `until`, for a model that changes over time; otherwise the one there is.
 * Moments that can't be worked out, or would take too long, are NaN. `most` limits how often the rates are worked out.
 */
function story(spec: Pick<Spec, 'formulas' | 'change'>, values: Vars, until = spec.change?.until ?? 0, steps = STEPS, most = 100000): Vars[] {
  const formulas = spec.formulas.map(([n, f]) => [n, formula(f)] as const)
  const vars: Vars = { ...values }
  const settle = () => { for (const [n, f] of formulas) vars[n] = f.run(vars) }
  if (!spec.change) {
    settle()
    return [vars]
  }
  const names = spec.change.start.map(s => s[0])
  const rates = names.map(n => formula(spec.change!.rates.find(r => r[0] === n)![1]))
  const at = (state: number[], t: number) => {
    names.forEach((n, i) => { vars[n] = state[i]! })
    vars.t = t
    settle()
    return vars
  }
  let left = most
  const slope = (state: number[], t: number) => {
    left--
    at(state, t)
    return rates.map(f => f.run(vars))
  }
  const moved = (s: number[], k: number[], by: number) => s.map((x, i) => x + k[i]! * by)
  /** Runge-Kutta: four looks at the slope for each of `n` steps. */
  const go = (from: number[], start: number, dt: number, n: number) => {
    let s = from
    const h = dt / n
    for (let i = 0; i < n; i++) {
      const t = start + i * h
      const a = slope(s, t)
      const b = slope(moved(s, a, h / 2), t + h / 2)
      const c = slope(moved(s, b, h / 2), t + h / 2)
      const d = slope(moved(s, c, h), t + h)
      s = s.map((x, k) => {
        const next = x + (h / 6) * (a[k]! + 2 * b[k]! + 2 * c[k]! + d[k]!)
        // A step that takes away all but a speck has reached 0.
        return Math.abs(next) < 1e-9 * Math.abs(x) ? 0 : next
      })
    }
    return s
  }
  let state = spec.change.start.map(([, f]) => formula(f).run({ ...values, t: 0 }))
  const out = [{ ...at(state, 0) }]
  const largest = state.map(Math.abs)
  if (!until) return out
  const dt = until / steps
  let n = 1
  for (let i = 0; i < steps; i++) {
    // Halve the steps until halving them again changes nothing that matters. Where the rates jump, that is never quite so.
    n = Math.max(1, n / 2)
    let rough = go(state, i * dt, dt, n)
    for (;;) {
      if (left < 8 * n || !slope(state, i * dt).every(Number.isFinite)) { state = names.map(() => NaN); break }
      const fine = go(state, i * dt, dt, 2 * n)
      const within = n < 16 ? 1e-6 : 1e-3
      // Something that stops suddenly, such as a sliding box, flickers about 0 however short the steps are.
      const stopped = fine.map((x, k) => n >= 16 && Math.max(Math.abs(x), Math.abs(rough[k]!)) <= 1e-3 * largest[k]!)
      if (fine.every((x, k) => stopped[k] || Math.abs(x - rough[k]!) <= within * Math.max(Math.abs(x), Math.abs(state[k]!)))) {
        state = fine.map((x, k) => (stopped[k] ? 0 : x))
        break
      }
      rough = fine
      n *= 2
    }
    if (!state.every(Number.isFinite)) {
      while (out.length <= steps) out.push(Object.fromEntries(Object.keys(vars).map(k => [k, k in values ? values[k]! : k === 't' ? out.length * dt : NaN])))
      break
    }
    state.forEach((x, k) => { largest[k] = Math.max(largest[k]!, Math.abs(x)) })
    out.push({ ...at(state, (i + 1) * dt) })
  }
  return out
}
const when = (spec: Spec, all: Vars[], t: number) => all[spec.change ? Math.min(all.length - 1, Math.max(0, Math.round((t / spec.change.until) * STEPS))) : 0]!

const withUnit = (n: string, unit: string) => (!unit ? n : /^[$£€¥]$/.test(unit) ? `${unit}${n}`.replace(/^(.)[-−]/, '−$1') : unit === '%' ? `${n}%` : `${n} ${unit}`)
const say = (o: Output, vars: Vars) => withUnit(tidy(vars[o.name] ?? NaN, o.digits), o.unit)
const setting = (c: Control, v: number) => c.choices?.find(x => x.value === v)?.label ?? withUnit(String(v), c.unit)

export const model: Board<Spec, Work> = {
  check(raw) {
    const controls = objects(raw.controls, 'controls', 0, 8).map((c): Control => {
      const name = text(c.name, 'controls name', 40)
      if (!NAME.test(name) || name === 't') fail(`"${name}" can't be a control's name. Use letters, digits and _, and not "t".`)
      const choices = c.choices === undefined ? undefined : objects(c.choices, `${name} choices`, 2, 8).map(x => ({ label: text(x.label, 'choice label', 60), value: num(x.value, 'choice value') }))
      const value = num(c.value, `${name} value`)
      const min = choices ? Math.min(...choices.map(x => x.value)) : num(c.min, `${name} min`)
      const max = choices ? Math.max(...choices.map(x => x.value)) : num(c.max, `${name} max`)
      if (!(min < max) || value < min || value > max) fail(`${name}: value must lie between min and max.`)
      if (choices && !choices.some(x => x.value === value)) fail(`${name}: value must be one of its choices.`)
      const step = c.step === undefined ? (max - min) / 20 : num(c.step, `${name} step`)
      if (!(step > 0)) fail(`${name}: step must be above 0.`)
      return { name, label: optional(c.label, 'label', 60) ?? name, min, max, step, value, unit: optional(c.unit, 'unit', 20) ?? '', open: c.open === true, whole: !choices && c.step !== undefined && Number.isInteger(step) && Number.isInteger(min), ...(choices && { choices }) }
    })
    const over = raw.over_time
    const change = over === undefined ? undefined
      : isObject(over) ? { until: num(over.until, 'over_time until'), unit: optional(over.unit, 'unit', 20) ?? '', start: named(over.start, 'over_time start'), rates: named(over.rates, 'over_time rates') }
        : fail('"over_time" needs {until, unit, start, rates}.')
    if (change && !(change.until > 0)) fail('over_time until must be above 0.')
    if (change && change.start.map(s => s[0]).sort().join() !== change.rates.map(s => s[0]).sort().join()) fail('over_time needs a start and a rate for each changing quantity.')
    const formulas = named(raw.formulas, 'formulas')
    const known = new Set([...controls.map(c => c.name), ...(change ? ['t', ...change.start.map(s => s[0])] : [])])
    const uses = (f: string, allowed: Set<string>, where: string) => {
      for (const n of formula(f).names) if (!allowed.has(n)) fail(`${where} uses "${n}", which isn't defined before it.`)
    }
    for (const [n, f] of change?.start ?? []) uses(f, new Set(controls.map(c => c.name)), `The start of ${n}`)
    for (const [n, f] of formulas) {
      if (known.has(n)) fail(`"${n}" is defined twice.`)
      uses(f, known, n)
      known.add(n)
    }
    for (const [n, f] of change?.rates ?? []) uses(f, known, `The rate of ${n}`)
    const outputs = objects(raw.outputs, 'outputs', 1, 10).map((o): Output => {
      const name = text(o.name, 'outputs name', 40)
      if (!known.has(name)) fail(`The output "${name}" has no formula.`)
      return { name, label: optional(o.label, 'label', 80) ?? name, unit: optional(o.unit, 'unit', 20) ?? '', ...(o.digits !== undefined && { digits: Math.min(6, Math.max(0, Math.round(num(o.digits, 'digits')))) }) }
    })
    const setup = new Set(controls.map(c => c.name))
    const checkSvg = (x: unknown, name: string, allowed: Set<string>, why: string) => {
      if (x === undefined) return undefined
      // Formulas may hold < and >, so check the drawing with them filled in.
      drawing(fill(String(x), Object.fromEntries([...known].map(k => [k, 1]))), name)
      for (const h of holes(String(x))) for (const n of h.names) if (!allowed.has(n)) fail(`${name} uses "${n}", ${why}`)
      return String(x)
    }
    const svg = checkSvg(raw.svg, 'svg', known, "which isn't defined.")
    const before = checkSvg(raw.svg_before, 'svg_before', setup, 'but it may only use controls, because it shows before the learner predicts.')
    let plot: Spec['plot']
    if (raw.plot !== undefined) {
      const p: Raw = isObject(raw.plot) ? raw.plot : fail('"plot" needs {x, lines, label}.')
      const x = text(p.x, 'plot x', 40)
      const lines = list(p.lines, 'plot lines', 1, 6).map(String)
      if (x === 't' ? !change : !controls.some(c => c.name === x)) fail('plot x must be a control, or "t" for a model that changes over time.')
      if (controls.some(c => c.name === x && c.choices)) fail(`plot x: "${x}" has choices, and there's nothing between them to draw a line through. Plot against an amount, or leave "plot" out.`)
      for (const l of lines) if (!known.has(l)) fail(`plot line "${l}" isn't defined.`)
      plot = { x, lines, label: optional(p.label, 'plot label', 80) ?? lines.join(', ') }
    }
    const spec: Spec = { controls, formulas, ...(change && { change }), outputs, ...(plot && { plot }), ...(svg && { svg }), ...(before && { before }), alt: text(raw.alt, 'alt', 500), simplified: optional(raw.simplified, 'simplified', 300) }

    // A model has to agree with at least one case worked out another way.
    const base = Object.fromEntries(controls.map(c => [c.name, c.value]))
    const settings = new Set([...Object.keys(base), 't'])
    const tested = new Set<string>()
    const usual = story(spec, base)
    for (const [i, k] of objects(raw.checks, 'checks', 1, 8).entries()) {
      const set = isObject(k.set) ? k.set : {}
      for (const n of Object.keys(set)) if (!(n in base)) fail(`checks ${i + 1} sets "${n}", which isn't a control.`)
      for (const [n, v] of Object.entries(set)) num(v, `checks ${i + 1} set ${n}`)
      const t = k.t === undefined ? change?.until ?? 0 : num(k.t, `checks ${i + 1} t`)
      if (change ? t < 0 || t > change.until : k.t !== undefined) fail(change ? `checks ${i + 1}: t must be from 0 to ${change.until}.` : `checks ${i + 1} has a "t", but this model has no over_time. Leave it out.`)
      // Worked out up to exactly that time, not read from the nearest moment.
      const all = story(spec, { ...base, ...(set as Vars) }, t)
      const vars = all.at(-1)!
      if (!isObject(k.expect) || !Object.keys(k.expect).length) return fail(`checks ${i + 1} needs "expect" with a value worked out another way.`)
      if (Object.keys(k.expect).every(n => settings.has(n))) fail(`checks ${i + 1} only expects a control, which proves nothing. Expect an output.`)
      for (const [n, want] of Object.entries(k.expect)) {
        const got = vars[n]
        const w = num(want, `checks ${i + 1} ${n}`)
        // Near enough to 0 depends on how large the value usually is: 1e-19 is a lot for a photon.
        const near = w ? Math.abs(w) * 0.02 : 1e-3 * [...usual, ...all].reduce((m, v) => Math.max(m, Math.abs(v[n] ?? 0) || 0), 0)
        if (got === undefined || !(Math.abs(got - w) <= near)) fail(`checks ${i + 1}: the model gives ${n} = ${got === undefined ? 'nothing' : tidy(got)}, but you expected ${w}. Find out which is wrong.`)
        // At time 0 a changing model has only its starting values, whatever its rates.
        if (!change || t > 0) tested.add(n)
      }
    }
    const missed = [...new Set([...outputs.map(o => o.name), ...(plot?.lines ?? [])])].filter(n => !settings.has(n) && !tested.has(n))
    if (missed.length) fail(`No check tests ${missed.map(n => `"${n}"`).join(', ')}${change ? ' after time 0' : ''}. Every output and plot line needs a value in some "expect", worked out another way.`)
    for (const o of outputs) if (!Number.isFinite(usual[0]![o.name])) fail(`"${o.name}" has no real value at the starting settings.`)
    return spec
  },
  start: spec => ({ values: Object.fromEntries(spec.controls.map(c => [c.name, c.value])), t: 0, playing: false }),
  view(spec, work, { ui, open, set, typed }) {
    const { Box, Text, Button, Input, Select, Svg } = ui
    const all = open ? story(spec, work.values) : []
    const now = open ? when(spec, all, work.t) : work.values
    const source = open ? spec.svg : spec.before
    let art: string | undefined
    if (source && open && work.playing && spec.change) {
      const parts = drawing(fill(source, now))
      const frames = Math.max(2, Math.min(40, Math.floor(100000 / (parts.inner.length + 200))))
      art = flipbook(parts, Array.from({ length: frames }, (_, i) => drawing(fill(source, all[Math.round((i / (frames - 1)) * STEPS)]!)).inner), 5)
    } else if (source) art = show(drawing(fill(source, now)))

    let graph: string | undefined
    let gaps = false
    if (spec.plot) {
      const { x, lines, label } = spec.plot
      const c = spec.controls.find(k => k.name === x)
      const axis = c ? { label: `${c.label}${c.unit ? ` (${c.unit})` : ''}`, min: c.min, max: c.max } : { label: `time${spec.change!.unit ? ` (${spec.change!.unit})` : ''}`, min: 0, max: spec.change!.until }
      const title = (n: string) => spec.outputs.find(o => o.name === n)?.label ?? n
      // A model over time is worked out again for each point, so fewer points and longer steps keep that quick.
      const sweep = (places: number[]) => places.map(v => [v, story(spec, { ...work.values, [x]: v }, work.t, STEPS / 4, 10000).at(-1)!] as const)
      const many = spec.change ? 40 : 80
      const wholes = c ? wholeNumbers(c.min, c.max, spec.change ? 40 : 200) : []
      const even = !open ? [] : !c ? all.map((v, i) => [(i / STEPS) * spec.change!.until, v] as const)
        : sweep(c.whole ? wholes : Array.from({ length: many + 1 }, (_, i) => c.min + ((c.max - c.min) * i) / many))
      const pick = (from: readonly (readonly [number, Vars])[], n: string) => from.map(([a, v]): [number, number] => [a, v[n]!])
      const only = lines.map(n => !!c && !c.whole && even.length > 0 && onlyWhole(pick(even, n)))
      const atWholes = only.includes(true) ? sweep(wholes) : []
      const drawn = lines.map((n, i) => ({ label: title(n), points: pick(only[i] ? atWholes : even, n), dots: only[i] || (!!c?.whole && wholes.length <= 25) }))
      gaps = !!c && !!spec.change && drawn.some(l => l.points.some(p => !Number.isFinite(p[1])))
      graph = chart(axis, range(drawn.flatMap(l => l.points.map(p => p[1])), label), drawn,
        open ? { markX: c ? work.values[x]! : work.t } : { hideY: true, note: 'The graph appears after you answer' })
    }
    // Stepping back to 0 can leave a speck.
    const put = (c: Control, v: number) => set(w => ({ ...w, playing: false, values: { ...w.values, [c.name]: Math.min(c.max, Math.max(c.min, Math.abs(v) < 1e-9 * c.step ? 0 : Number(v.toPrecision(12)))) } }))
    const jump = (by: number) => set(w => ({ ...w, playing: false, t: (Math.min(20, Math.max(0, Math.round((w.t / spec.change!.until) * 20) + by)) * spec.change!.until) / 20 }))
    return (
      <Box flexDirection="column" gap={1}>
        {art && <Svg source={art} alt={spec.alt} />}
        {graph && <Svg source={graph} alt={open ? `Graph of ${spec.plot!.label}` : 'A graph, hidden until you answer'} />}
        {gaps && <Text dimColor size="footnote">Where the graph has a gap, it can't be worked out.</Text>}
        {!art && !graph && <Text dimColor>{spec.alt}</Text>}
        {spec.controls.map(c => {
          const v = work.values[c.name]!
          if (!open && !c.open) return <Box key={`locked-${c.name}`} justifyContent="space-between" gap="sm"><Text dimColor>{c.label}</Text><Text dimColor tabular>{setting(c, v)}</Text></Box>
          return c.choices ? (
            <Select key={`c-${c.name}`} label={c.label} options={c.choices.map(x => ({ label: x.label, value: String(x.value) }))} value={String(v)} onSelect={x => void put(c, Number(x))} />
          ) : (
            <Box key={`row-${c.name}`} gap="sm" alignItems="center" flexWrap="wrap">
              <Box flexGrow={1}><Text>{c.label}</Text></Box>
              <Button key={`less-${c.name}`} label={`Less ${c.label}`} onPress={() => put(c, v - c.step)}>−</Button>
              <Text weight="semibold" tabular>{setting(c, v)}</Text>
              <Button key={`more-${c.name}`} label={`More ${c.label}`} onPress={() => put(c, v + c.step)}>+</Button>
              <Box width={16}>
                <Input
                  {...typed(`c-${c.name}`, (w, s) => {
                    const n = number(s, false)
                    return n === null ? w : { ...w, playing: false, values: { ...w.values, [c.name]: Math.min(c.max, Math.max(c.min, c.whole ? Math.round(n) : n)) } }
                  })}
                  placeholder={`${c.min} to ${c.max}`}
                  submitLabel="set"
                />
              </Box>
            </Box>
          )
        })}
        {open && spec.change && (
          <Box gap={1} alignItems="center">
            <Text>Time</Text>
            <Button key="t-back" label="Earlier" onPress={() => jump(-1)}>−</Button>
            <Text weight="semibold" tabular>{tidy(work.t)} {spec.change.unit}</Text>
            <Button key="t-on" label="Later" onPress={() => jump(1)}>+</Button>
            {spec.svg && <Button key="play" label={work.playing ? 'Stop' : 'Play'} onPress={() => set(w => ({ ...w, playing: !w.playing }))} />}
          </Box>
        )}
        <Box flexDirection="column" gap="xs" borderStyle="round" borderColor="promptBorder" paddingX="md" paddingY="sm">
          {spec.outputs.map(o => (
            <Box key={`out-${o.name}`} justifyContent="space-between" gap="sm"><Text>{o.label}</Text><Text weight="semibold" tabular>{open ? say(o, now) : '?'}</Text></Box>
          ))}
          {!open && <Text dimColor size="footnote">Answer in the chat to unlock this.</Text>}
        </Box>
        {open && spec.outputs.some(o => !Number.isFinite(now[o.name])) && <Text color="warning">Not everything here can be worked out with these settings.</Text>}
        {spec.simplified && <Text dimColor size="footnote">Simplified: {spec.simplified}</Text>}
      </Box>
    )
  },
}
