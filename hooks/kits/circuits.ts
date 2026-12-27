// The circuits kit: symbols, real voltages and currents, and faults.
// A circuit is a list of parts, each joining two points. Wires and closed switches are tiny resistances.
import { metric } from '../formula'
import { INK, PAPER } from '../svg'
import type { Dir, Link, Shape } from '../match'
import type { Joined, Kit, KitResult } from './index'

const WIRE = 1e-5
const SHORT = 1e4
const TYPES: Kit['types'] = {
  battery: { prefix: 'V', unit: 'V', value: 9 }, resistor: { prefix: 'R', unit: 'Ω', value: 10 }, bulb: { prefix: 'B', unit: 'Ω', value: 10 },
  switch: { prefix: 'S', unit: '', value: 0 }, wire: { prefix: 'W', unit: '' }, ammeter: { prefix: 'A', unit: '' }, voltmeter: { prefix: 'Vm', unit: '' },
  capacitor: { prefix: 'C', unit: 'F', value: 1e-3 }, inductor: { prefix: 'L', unit: 'H', value: 1 },
}
const LIMITS_CURRENT = ['resistor', 'bulb', 'capacitor', 'inductor']
const isWire = (p: Joined) => p.type === 'wire' || p.type === 'ammeter' || (p.type === 'switch' && !!p.value)
const isOpen = (p: Joined) => p.type === 'voltmeter' || (p.type === 'switch' && !p.value)

/** Groups points that are joined. */
function groups() {
  const up = new Map<string, string>()
  const find = (p: string): string => {
    const g = up.get(p) ?? p
    return g === p ? p : find(g)
  }
  return { find, join: (a: string, b: string) => void up.set(find(a), find(b)) }
}

/** Inverts a small square matrix; null when the equations contradict each other. */
function invert(a: number[][]): number[][] | null {
  const n = a.length
  const m = a.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i]![c]!) > Math.abs(m[p]![c]!)) p = i
    if (Math.abs(m[p]![c]!) < 1e-13) return null
    const top = m[p]!
    m[p] = m[c]!
    m[c] = top
    const k = top[c]!
    for (let j = 0; j < 2 * n; j++) top[j]! /= k
    for (let i = 0; i < n; i++) {
      const f = m[i]![c]!
      if (i !== c && f) for (let j = 0; j < 2 * n; j++) m[i]![j]! -= f * top[j]!
    }
  }
  return m.map(row => row.slice(n))
}

export type State = { t: number; volts: number[]; amps: number[] }

/** Voltage across and current through every part, from its first point to its second. */
export function solve(parts: Joined[], until: number, steps = 600): State[] | { fault: string } {
  const live = parts.filter(p => !isOpen(p))
  const points = [...new Set(parts.flatMap(p => [p.from, p.to]))]
  // One point in each separate piece of circuit is called zero volts.
  const { find, join } = groups()
  for (const p of live) join(p.from, p.to)
  const index = new Map<string, number>()
  for (const p of points) if (find(p) !== p) index.set(p, index.size)
  const N = index.size
  const sources = live.filter(p => p.type === 'battery')
  const size = N + sources.length
  const timed = live.some(p => p.type === 'capacitor' || p.type === 'inductor')
  const dt = until / steps

  const build = (euler: boolean) => {
    const m = Array.from({ length: size }, () => Array<number>(size).fill(0))
    const k = euler ? 1 : 2
    const g = live.map(p => {
      const v = p.value ?? 0
      if (p.type === 'battery') return 0
      if (isWire(p)) return 1 / WIRE
      return p.type === 'capacitor' ? (k * v) / dt : p.type === 'inductor' ? dt / (k * v) : 1 / v
    })
    live.forEach((p, i) => {
      const a = index.get(p.from)
      const b = index.get(p.to)
      if (p.type === 'battery') {
        // The first point is the plus side.
        const s = N + sources.indexOf(p)
        if (a !== undefined) { m[a]![s]! += 1; m[s]![a]! += 1 }
        if (b !== undefined) { m[b]![s]! -= 1; m[s]![b]! -= 1 }
        return
      }
      if (a !== undefined) m[a]![a]! += g[i]!
      if (b !== undefined) m[b]![b]! += g[i]!
      if (a !== undefined && b !== undefined) { m[a]![b]! -= g[i]!; m[b]![a]! -= g[i]! }
    })
    return { g, inv: invert(m) }
  }
  const first = build(true)
  const rest = timed ? build(false) : first
  if (!first.inv || !rest.inv) return { fault: 'Short circuit: batteries are joined in a loop with nothing to limit the current.' }

  const v = live.map(p => (p.type === 'capacitor' ? p.start ?? 0 : 0))
  const i = live.map(p => (p.type === 'inductor' ? p.start ?? 0 : 0))
  const out: State[] = []
  // At the very start, a capacitor holds its voltage and an inductor its current: step once over almost no time.
  for (let n = 0; n <= (timed ? steps : 0); n++) {
    const euler = n < 2
    const { g, inv } = euler ? first : rest
    // Each capacitor or inductor becomes a resistance plus a current left over from the last moment.
    const extra = live.map((p, k) =>
      p.type === 'capacitor' ? -(g[k]! * v[k]! + (euler ? 0 : i[k]!)) : p.type === 'inductor' ? i[k]! + (euler ? 0 : g[k]! * v[k]!) : 0)
    const rhs = Array<number>(size).fill(0)
    live.forEach((p, k) => {
      const a = index.get(p.from)
      const b = index.get(p.to)
      if (a !== undefined) rhs[a]! -= extra[k]!
      if (b !== undefined) rhs[b]! += extra[k]!
    })
    sources.forEach((p, k) => { rhs[N + k] = p.value ?? 0 })
    const x = inv!.map(row => row.reduce((s, c, j) => s + c * rhs[j]!, 0))
    const at = (p: string) => {
      const k = index.get(p)
      return k === undefined ? 0 : x[k]!
    }
    live.forEach((p, k) => {
      v[k] = at(p.from) - at(p.to)
      i[k] = p.type === 'battery' ? x[N + sources.indexOf(p)]! : g[k]! * v[k]! + extra[k]!
    })
    if (!timed && i.some(a => Math.abs(a) > SHORT)) return { fault: 'Short circuit: current can go round without passing through anything that limits it.' }
    const of = (list: number[], other: (p: Joined) => number) => parts.map(p => (live.includes(p) ? list[live.indexOf(p)]! : other(p)))
    out.push({ t: n * dt, volts: of(v, p => (find(p.from) === find(p.to) ? at(p.from) - at(p.to) : 0)), amps: of(i, () => 0) })
  }
  return out
}

/** A sensible length of time to watch, when nobody says. */
function howLong(parts: Joined[]): number {
  const total = (...t: string[]) => parts.filter(p => t.includes(p.type)).reduce((s, p) => s + (p.value ?? 0), 0)
  const [R, C, L] = [total('resistor', 'bulb'), total('capacitor'), total('inductor')]
  return Math.max(5 * R * C, R ? (5 * L) / R : 0, 4 * Math.PI * Math.sqrt(L * C)) || 1
}

function symbol(type: string, value?: number): string {
  const line = `fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"`
  const meter = `<path d="M-30 0H-15M15 0H30" ${line}/><circle r="15" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>`
  switch (type) {
    case 'battery': return `<path d="M-30 0H-5M5 0H30M-5 -16V16" ${line}/><path d="M5 -7V7" fill="none" stroke="${INK}" stroke-width="5"/><path d="M-19 -10h8M-15 -14v8" ${line.replace('2.5', '1.5')}/>`
    case 'resistor': return `<path d="M-30 0H-21L-17 -9L-10 9L-3 -9L4 9L11 -9L17 9L21 0H30" ${line}/>`
    case 'bulb': return `${meter}<path d="M-10.6 -10.6L10.6 10.6M-10.6 10.6L10.6 -10.6" ${line}/>`
    case 'switch': return `<path d="M-30 0H-16M16 0H30M-16 0L${value ? '16 0' : '12 -17'}" ${line}/><circle cx="-16" r="3.5"/><circle cx="16" r="3.5"/>`
    case 'capacitor': return `<path d="M-30 0H-5M5 0H30M-5 -15V15M5 -15V15" ${line}/>`
    case 'inductor': return `<path d="M-30 0H-24a6 6 0 0 1 12 0a6 6 0 0 1 12 0a6 6 0 0 1 12 0a6 6 0 0 1 12 0H30" ${line}/>`
    case 'ammeter': case 'voltmeter': return meter
    default: return `<path d="M-30 0H30" ${line}/>`
  }
}

/** Wires drop out, and parts in a row become one chain, so any correct layout compares equal. */
function shape(parts: Joined[]): Shape {
  type Ends = { a: string; b: string; parts: Link['parts'] }
  const { find, join } = groups()
  for (const p of parts) if (p.type === 'wire') join(p.from, p.to)
  let links: Ends[] = parts.filter(p => p.type !== 'wire').map(p => ({
    a: find(p.from), b: find(p.to), parts: [{ type: p.type, ...(p.value !== undefined && { value: p.value }), dir: p.type === 'battery' ? 1 : 0 }],
  }))
  const turned = (l: Ends): Ends => ({ a: l.b, b: l.a, parts: l.parts.map(p => ({ ...p, dir: (-p.dir || 0) as Dir })) })
  for (;;) {
    const touching = (p: string) => links.filter(l => l.a === p || l.b === p)
    const middle = links.flatMap(l => [l.a, l.b]).find(p => touching(p).length === 2 && touching(p).every(l => l.a !== l.b))
    if (!middle) break
    const [x, y] = touching(middle) as [Ends, Ends]
    const p = x.b === middle ? x : turned(x)
    const q = y.a === middle ? y : turned(y)
    links = [...links.filter(l => l !== x && l !== y), { a: p.a, b: q.b, parts: [...p.parts, ...q.parts] }]
  }
  const nodes = [...new Set(links.flatMap(l => [l.a, l.b]))]
  return { nodes: nodes.map(() => ''), links: links.map(l => ({ a: nodes.indexOf(l.a), b: nodes.indexOf(l.b), parts: l.parts })) }
}

function looseEnds(parts: Joined[]): string[] {
  const ends = new Map<string, number>()
  for (const p of parts) for (const q of [p.from, p.to]) ends.set(q, (ends.get(q) ?? 0) + 1)
  return parts.filter(p => ends.get(p.from) === 1 || ends.get(p.to) === 1)
    .map(p => `${p.type === 'wire' ? `The wire from ${p.from} to ${p.to}` : p.name} has an end joined to nothing.`)
}

function run(parts: Joined[], until?: number): KitResult {
  const bad = parts.find(p => LIMITS_CURRENT.includes(p.type) && !((p.value ?? 0) > 0))
  if (bad) return { warnings: [`${bad.name} needs a value above 0.`], moments: [] }
  const warnings = looseEnds(parts)
  const solved = parts.length ? solve(parts, until ?? howLong(parts)) : []
  if ('fault' in solved) return { warnings: [solved.fault, ...warnings], moments: [] }
  const most = (t: string, size: (p: Joined) => number) => parts.filter(p => p.type === t).reduce((s, p) => s + Math.abs(size(p)), 0)
  const strongest = most('battery', p => p.value ?? 0) || most('capacitor', p => p.start ?? 0)
  const zero = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n)
  return {
    warnings,
    moments: solved.map(m => ({
      t: m.t,
      flow: m.amps.map(zero),
      glow: parts.map((p, k) => (p.type === 'bulb' && strongest ? Math.min(1, (m.volts[k]! ** 2 / strongest ** 2)) : 0)),
      read: parts.map((p, k) => {
        const V = metric(Math.abs(m.volts[k]!), 'V')
        const A = metric(Math.abs(m.amps[k]!), 'A')
        return p.type === 'wire' || p.type === 'switch' ? '' : p.type === 'ammeter' ? A : p.type === 'voltmeter' ? V : `${V}, ${A}`
      }),
      series: parts.map((_, k) => ({ V: zero(m.volts[k]!), A: zero(m.amps[k]!) })),
    })),
  }
}

export const circuits: Kit = { types: TYPES, symbol, shape, run }
