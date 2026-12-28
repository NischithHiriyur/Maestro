// The circuits kit: symbols, real voltages and currents, and faults.
// A circuit is a list of parts, each joining two points. Wires and closed switches are tiny resistances.
import { metric } from '../formula'
import { INK, PAPER } from '../svg'
import type { Dir, Link, Shape } from '../match'
import type { Joined, Kit, KitResult } from './index'

const WIRE = 1e-5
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

/** Do these parts, each holding a fixed voltage, disagree when you go round a loop of them? Nothing then limits the current. */
function clash(parts: Joined[], volts: (p: Joined) => number): boolean {
  const level = new Map<string, number>()
  for (const p of parts) {
    if (!level.has(p.from) && !level.has(p.to)) level.set(p.from, 0)
    for (let grew = true; grew;) {
      grew = false
      for (const q of parts) {
        if (level.has(q.from) === level.has(q.to)) continue
        if (level.has(q.from)) level.set(q.to, level.get(q.from)! - volts(q))
        else level.set(q.from, level.get(q.to)! + volts(q))
        grew = true
      }
    }
  }
  const all = parts.reduce((s, p) => s + Math.abs(volts(p)), 0)
  return parts.some(p => Math.abs(level.get(p.from)! - level.get(p.to)! - volts(p)) > 1e-9 * all)
}
const times = (a: number[][], b: number[][]) => a.map(row => b[0]!.map((_, j) => row.reduce((s, x, k) => s + x * b[k]![j]!, 0)))

/** Voltage across and current through every part, from its first point to its second. */
export function solve(parts: Joined[], until: number, steps = 600): State[] | { fault: string } {
  const live = parts.filter(p => !isOpen(p))
  const wires = live.filter(isWire)
  if (clash([...wires, ...live.filter(p => p.type === 'battery')], p => (p.type === 'battery' ? p.value ?? 0 : 0))) return { fault: 'Short circuit: current can go round without passing through anything that limits it.' }
  const points = [...new Set(parts.flatMap(p => [p.from, p.to]))]
  // One point in each separate piece of circuit is called zero volts.
  const { find, join } = groups()
  for (const p of live) join(p.from, p.to)
  const index = new Map<string, number>()
  for (const p of points) if (find(p) !== p) index.set(p, index.size)
  const N = index.size
  const joined = (list: Joined[], p: Joined) => {
    const g = groups()
    for (const q of list) if (q !== p) g.join(q.from, q.to)
    return g.find(p.from) === g.find(p.to)
  }
  // Read off the wiring, as sums leave specks: no way round means no current, and wired across means no voltage.
  const dead = live.map(p => !joined(live, p))
  const bridged = live.map(p => !isWire(p) && joined(wires, p))

  // At any moment a capacitor holds its voltage, like a battery, and an inductor its current. The rest follows from those.
  const holds = live.filter(p => p.type === 'battery' || p.type === 'capacitor' || isWire(p))
  const size = N + holds.length
  const m = Array.from({ length: size }, () => Array<number>(size).fill(0))
  live.forEach(p => {
    const a = index.get(p.from)
    const b = index.get(p.to)
    const s = holds.indexOf(p)
    if (s >= 0) {
      if (a !== undefined) { m[a]![N + s] = 1; m[N + s]![a] = 1 }
      if (b !== undefined) { m[b]![N + s] = -1; m[N + s]![b] = -1 }
      if (p.type !== 'battery') m[N + s]![N + s] = -WIRE
      return
    }
    // An inductor also leaks a very little, or two in a row would contradict each other.
    const g = p.type === 'inductor' ? 1e-9 : 1 / (p.value ?? 0)
    if (a !== undefined) m[a]![a]! += g
    if (b !== undefined) m[b]![b]! += g
    if (a !== undefined && b !== undefined) { m[a]![b]! -= g; m[b]![a]! -= g }
  })
  const inv = invert(m)
  if (!inv) return { fault: 'Short circuit: batteries are joined in a loop with nothing to limit the current.' }

  const stores = live.filter(p => p.type === 'capacitor' || p.type === 'inductor')
  /** The whole circuit, given what each store holds. `on` is 0 to leave the batteries out. */
  const now = (held: number[], on = 1) => {
    const rhs = Array<number>(size).fill(0)
    live.forEach(p => {
      const h = held[stores.indexOf(p)]
      if (p.type === 'battery') rhs[N + holds.indexOf(p)] = on * (p.value ?? 0)
      else if (p.type === 'capacitor') rhs[N + holds.indexOf(p)] = h!
      else if (p.type === 'inductor') {
        const [a, b] = [index.get(p.from), index.get(p.to)]
        if (a !== undefined) rhs[a]! -= h!
        if (b !== undefined) rhs[b]! += h!
      }
    })
    const x = inv.map(row => row.reduce((s, c, j) => s + c * rhs[j]!, 0))
    const at = (p: string) => x[index.get(p) ?? -1] ?? 0
    const volts = live.map((p, k) => (p.type === 'capacitor' ? held[stores.indexOf(p)]! : bridged[k] || (dead[k] && p.type !== 'battery') ? 0 : at(p.from) - at(p.to)))
    const amps = live.map((p, k) => (dead[k] ? 0 : p.type === 'inductor' ? held[stores.indexOf(p)]! : holds.includes(p) ? x[N + holds.indexOf(p)]! : volts[k]! / (p.value ?? 0)))
    return { at, volts, amps }
  }
  // How fast each store changes is a sum of fixed amounts of what they all hold, so one matrix takes them exactly from
  // each moment to the next, however far apart the moments are. It's built from a tiny step, doubled 30 times.
  const rates = (held: number[], on: number) => {
    const { volts, amps } = now(held, on)
    return stores.map(p => (p.type === 'capacitor' ? amps[live.indexOf(p)]! : volts[live.indexOf(p)]!) / p.value!)
  }
  const dt = until / steps
  const none = stores.map(() => 0)
  const columns = [...stores.map((_, j) => rates(none.map((_, i) => +(i === j)), 0)), rates(none, 1)]
  const small = [...stores, 0].map((_, i) => columns.map(c => ((c[i] ?? 0) * dt) / 2 ** 30))
  const back = stores.length ? invert(small.map((row, i) => row.map((x, j) => +(i === j) - x))) : null
  // Only the change is kept while doubling. Added to 1, it would be rounded away.
  let change = back ? times(small, back) : []
  for (let i = 0; back && i < 30; i++) {
    const twice = times(change, change)
    change = change.map((row, r) => row.map((x, c) => 2 * x + twice[r]![c]!))
  }

  let held = stores.map(p => p.start ?? 0)
  const out: State[] = []
  for (let n = 0; n <= (stores.length ? steps : 0); n++) {
    if (n) held = held.map((h, i) => [...held, 1].reduce((s, x, j) => s + x * change[i]![j]!, h))
    const { at, volts, amps } = now(held)
    const of = (list: number[], other: (p: Joined) => number) => parts.map(p => (live.includes(p) ? list[live.indexOf(p)]! : other(p)))
    out.push({ t: n * dt, volts: of(volts, p => (find(p.from) === find(p.to) ? at(p.from) - at(p.to) : 0)), amps: of(amps, () => 0) })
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

/** How bright a bulb looks, from its power in watts alone: changing anything else in the circuit must not change it. */
const brightness = (watts: number) => watts / (watts + 1)

function run(parts: Joined[], until?: number): KitResult {
  const bad = parts.find(p => LIMITS_CURRENT.includes(p.type) && !((p.value ?? 0) > 0))
  if (bad) return { warnings: [`${bad.name} needs a value above 0.`], moments: [] }
  const warnings = looseEnds(parts)
  const solved = parts.length ? solve(parts, until ?? howLong(parts)) : []
  if ('fault' in solved) return { warnings: [solved.fault, ...warnings], moments: [] }
  // A capacitor with nothing in its way fills at once: right for perfect parts, but it needs saying.
  const rush = clash(parts.filter(p => isWire(p) || p.type === 'battery' || p.type === 'capacitor'), p => (p.type === 'battery' ? p.value ?? 0 : p.type === 'capacitor' ? p.start ?? 0 : 0))
  if (rush) warnings.unshift('Nothing limits the current into a capacitor at the start. Put a resistor in series with it.')
  // By the next moment that capacitor is full. The first one holds only a current that no real circuit has.
  const seen = solved.slice(rush ? 1 : 0)
  // Sums that should come to 0 leave specks, which are tiny beside the largest value here.
  const speck = (of: (m: State) => number[]) => 1e-10 * seen.reduce((s, m) => Math.max(s, ...of(m).map(Math.abs)), 0)
  const [noVolts, noAmps] = [speck(m => m.volts), speck(m => m.amps)]
  const zero = (list: number[], below: number) => list.map(n => (Math.abs(n) <= below ? 0 : n))
  return {
    warnings,
    moments: seen.map(m => {
      const [volts, amps] = [zero(m.volts, noVolts), zero(m.amps, noAmps)]
      return {
        t: m.t,
        flow: amps,
        glow: parts.map((p, k) => (p.type === 'bulb' ? brightness(volts[k]! ** 2 / p.value!) : 0)),
        read: parts.map((p, k) => {
          const V = metric(Math.abs(volts[k]!), 'V')
          const A = metric(Math.abs(amps[k]!), 'A')
          return p.type === 'wire' || p.type === 'switch' ? '' : p.type === 'ammeter' ? A : p.type === 'voltmeter' ? V : `${V}, ${A}`
        }),
        series: parts.map((_, k) => ({ V: volts[k]!, A: amps[k]! })),
      }
    }),
  }
}

export const circuits: Kit = { types: TYPES, symbol, shape, run }
