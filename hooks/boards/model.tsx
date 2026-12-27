// Model: change something and see what follows. Formulas link the controls to the outcomes.
import { formula, number, tidy } from '../formula'
import type { Vars } from '../formula'
import { chart, drawing, fill, flipbook, holes, range, show } from '../svg'
import { fail, isObject, list, num, objects, optional, text } from './board'
import type { Board, Raw } from './board'

type Control = { name: string; label: string; min: number; max: number; step: number; value: number; unit: string; open: boolean; choices?: { label: string; value: number }[] }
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

/** Everything worked out at one moment. */
function settle(spec: Pick<Spec, 'formulas'>, base: Vars): Vars {
  const vars = { ...base }
  for (const [name, f] of spec.formulas) vars[name] = formula(f).run(vars)
  return vars
}

/** Every moment from the start to the end, for a model that changes over time. */
function story(spec: Spec, values: Vars): Vars[] {
  if (!spec.change) return [settle(spec, values)]
  const { until, start, rates } = spec.change
  const dt = until / STEPS
  const compiled = { formulas: spec.formulas.map(([n, f]) => [n, formula(f)] as const), rates: rates.map(([n, f]) => [n, formula(f)] as const) }
  const at = (state: Vars, t: number) => {
    const vars: Vars = { ...values, ...state, t }
    for (const [n, f] of compiled.formulas) vars[n] = f.run(vars)
    return vars
  }
  const slope = (state: Vars, t: number) => {
    const vars = at(state, t)
    return Object.fromEntries(compiled.rates.map(([n, f]) => [n, f.run(vars)])) as Vars
  }
  const moved = (s: Vars, k: Vars, by: number) => Object.fromEntries(Object.keys(s).map(n => [n, s[n]! + k[n]! * by])) as Vars
  let state: Vars = Object.fromEntries(start.map(([n, f]) => [n, formula(f).run({ ...values, t: 0 })]))
  const out = [at(state, 0)]
  for (let i = 0; i < STEPS; i++) {
    // Runge-Kutta: four looks at the slope for each step.
    const t = i * dt
    const a = slope(state, t)
    const b = slope(moved(state, a, dt / 2), t + dt / 2)
    const c = slope(moved(state, b, dt / 2), t + dt / 2)
    const d = slope(moved(state, c, dt), t + dt)
    state = Object.fromEntries(Object.keys(state).map(n => [n, state[n]! + (dt / 6) * (a[n]! + 2 * b[n]! + 2 * c[n]! + d[n]!)]))
    out.push(at(state, t + dt))
  }
  return out
}
const when = (spec: Spec, all: Vars[], t: number) => all[spec.change ? Math.min(all.length - 1, Math.max(0, Math.round((t / spec.change.until) * STEPS))) : 0]!

const withUnit = (n: string, unit: string) => (!unit ? n : /^[$£€¥]$/.test(unit) ? `${unit}${n}`.replace(/^(.)[-−]/, '−$1') : unit === '%' ? `${n}%` : `${n} ${unit}`)
const say = (o: Output, vars: Vars) => withUnit(tidy(vars[o.name] ?? NaN, o.digits), o.unit)
const setting = (c: Control, v: number) => c.choices?.find(x => x.value === v)?.label ?? withUnit(tidy(v), c.unit)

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
      return { name, label: optional(c.label, 'label', 60) ?? name, min, max, step, value, unit: optional(c.unit, 'unit', 20) ?? '', open: c.open === true, ...(choices && { choices }) }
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
      for (const l of lines) if (!known.has(l)) fail(`plot line "${l}" isn't defined.`)
      plot = { x, lines, label: optional(p.label, 'plot label', 80) ?? lines.join(', ') }
    }
    const spec: Spec = { controls, formulas, ...(change && { change }), outputs, ...(plot && { plot }), ...(svg && { svg }), ...(before && { before }), alt: text(raw.alt, 'alt', 500), simplified: optional(raw.simplified, 'simplified', 300) }

    // A model has to agree with at least one case worked out another way.
    const base = Object.fromEntries(controls.map(c => [c.name, c.value]))
    for (const [i, k] of objects(raw.checks, 'checks', 1, 8).entries()) {
      const set = isObject(k.set) ? k.set : {}
      for (const n of Object.keys(set)) if (!(n in base)) fail(`checks ${i + 1} sets "${n}", which isn't a control.`)
      const vars = when(spec, story(spec, { ...base, ...(set as Vars) }), k.t === undefined ? Infinity : num(k.t, 'checks t'))
      if (!isObject(k.expect) || !Object.keys(k.expect).length) return fail(`checks ${i + 1} needs "expect" with a value worked out another way.`)
      for (const [n, want] of Object.entries(k.expect)) {
        const got = vars[n]
        const w = num(want, `checks ${i + 1} ${n}`)
        if (got === undefined || !(Math.abs(got - w) <= Math.abs(w) * 0.02 + 1e-6)) fail(`checks ${i + 1}: the model gives ${n} = ${got === undefined ? 'nothing' : tidy(got)}, but you expected ${tidy(w)}. Find out which is wrong.`)
      }
    }
    for (const o of outputs) if (!Number.isFinite(when(spec, story(spec, base), 0)[o.name])) fail(`"${o.name}" has no real value at the starting settings.`)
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
    if (spec.plot) {
      const { x, lines, label } = spec.plot
      const c = spec.controls.find(k => k.name === x)
      const axis = c ? { label: `${c.label}${c.unit ? ` (${c.unit})` : ''}`, min: c.min, max: c.max } : { label: `time${spec.change!.unit ? ` (${spec.change!.unit})` : ''}`, min: 0, max: spec.change!.until }
      const title = (n: string) => spec.outputs.find(o => o.name === n)?.label ?? n
      const points = !open ? [] : c
        ? Array.from({ length: 81 }, (_, i) => c.min + ((c.max - c.min) * i) / 80).map(v => [v, when(spec, story(spec, { ...work.values, [x]: v }), work.t)] as const)
        : all.map((v, i) => [(i / STEPS) * spec.change!.until, v] as const)
      const drawn = lines.map(n => ({ label: title(n), points: points.map(([a, v]): [number, number] => [a, v[n]!]) }))
      graph = chart(axis, range(drawn.flatMap(l => l.points.map(p => p[1])), label), drawn,
        open ? { markX: c ? work.values[x]! : work.t } : { hideY: true, note: 'The graph appears after you answer' })
    }
    const put = (c: Control, v: number) => set(w => ({ ...w, playing: false, values: { ...w.values, [c.name]: Math.min(c.max, Math.max(c.min, Number(v.toPrecision(10)))) } }))
    const jump = (by: number) => set(w => ({ ...w, playing: false, t: Math.min(spec.change!.until, Math.max(0, w.t + (by * spec.change!.until) / 20)) }))
    return (
      <Box flexDirection="column" gap={1}>
        {art && <Svg source={art} alt={spec.alt} />}
        {graph && <Svg source={graph} alt={open ? `Graph of ${spec.plot!.label}` : 'A graph, hidden until you answer'} />}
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
                    const n = number(s)
                    return n === null ? w : { ...w, playing: false, values: { ...w.values, [c.name]: Math.min(c.max, Math.max(c.min, n)) } }
                  })}
                  placeholder={`${tidy(c.min)} to ${tidy(c.max)}`}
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
        {spec.simplified && <Text dimColor size="footnote">Simplified: {spec.simplified}</Text>}
      </Box>
    )
  },
}
