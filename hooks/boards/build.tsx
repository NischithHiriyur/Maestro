// Build: add pieces and join them up, freely or one checked step at a time.
// Without a grid, pieces are boxes joined by lines (a food web, an argument, a family tree).
// With a grid, parts sit between points (a circuit). A kit can work out what the thing does.
import { metric, number, tidy } from '../formula'
import { KITS } from '../kits/index'
import type { Joined, Kit, Moment } from '../kits/index'
import { difference, same } from '../match'
import type { Shape } from '../match'
import { chart, dress, EDGE, esc, FAINT, INK, page, PAPER, range } from '../svg'
import { fail, isObject, list, num, objects, optional, text } from './board'
import type { Board, Raw } from './board'

type Node = { id: string; type: string }
type Made = { nodes: Node[]; links: Joined[] }
type Spec = {
  kit?: string
  grid?: [number, number]
  pieces: string[]
  own: boolean
  kinds: string[]
  arrows: boolean
  start: Made
  edit: boolean
  /** Parts whose value or switch may be changed before answering. */
  openParts: string[]
  steps: { say: string; goals: Made[] }[]
  goals: Made[]
  until?: number
  watch: { part: string; unit: string }[]
  alt: string
}
type Work = Made & { step: number; note: string; piece: string; kind: string; from: string; to: string; value: string; at: number }

const kitOf = (spec: Spec): Kit | undefined => (spec.kit ? KITS[spec.kit] : undefined)
const points = ([cols, rows]: [number, number]) => Array.from({ length: cols * rows }, (_, i) => `${String.fromCharCode(65 + (i % cols))}${Math.floor(i / cols) + 1}`)
const place = (p: string) => ({ x: p.charCodeAt(0) - 65, y: Number(p.slice(1)) - 1 })
const apart = (a: string, b: string) => Math.abs(place(a).x - place(b).x) + Math.abs(place(a).y - place(b).y)

/** The places a link can join. */
const placesIn = (spec: Spec, made: Made) => (spec.grid ? points(spec.grid) : made.nodes.map(n => n.id))
/** A typed value, with or without its unit: "2 mF", "9V" and "10 ohms" as well as "10". */
const amount = (s: string, unit = '') => number(unit ? s.trim().replace(new RegExp(`\\s*(${unit}${unit === 'Ω' ? '|\u2126|ohms?' : ''})$`, 'i'), '') : s)
/** What a menu shows: what was chosen, or the first option if that's gone. */
const chosen = (options: string[], was: string) => (options.includes(was) ? was : options[0] ?? '')
/** The units a kit's readings come in, found by running one part of each type. */
const unitsOf = (kit: Kit) => [...new Set(Object.entries(kit.types).flatMap(([type, { value }]) =>
  Object.keys(kit.run([{ name: type, type, from: 'A1', to: 'B1', ...(value !== undefined && { value }) }], 1).moments[0]?.series[0] ?? {})))]

/** The next free name: R1, R2 and so on. */
function nextName(made: Made, prefix: string, plain = false): string {
  const taken = new Set([...made.nodes.map(n => n.id), ...made.links.map(l => l.name)])
  if (plain && !taken.has(prefix)) return prefix
  for (let i = plain ? 2 : 1; ; i++) if (!taken.has(`${prefix}${plain ? ' ' : ''}${i}`)) return `${prefix}${plain ? ' ' : ''}${i}`
}

function shape(spec: Spec, made: Made): Shape {
  const kit = kitOf(spec)
  if (kit) return kit.shape(made.links)
  const ids = spec.grid ? [...new Set(made.links.flatMap(l => [l.from, l.to]))] : made.nodes.map(n => n.id)
  return {
    nodes: ids.map(id => made.nodes.find(n => n.id === id)?.type ?? ''),
    links: made.links.map(l => ({ a: ids.indexOf(l.from), b: ids.indexOf(l.to), parts: [{ type: l.type, ...(l.value !== undefined && { value: l.value }), dir: spec.arrows ? 1 : 0 }] })),
  }
}
/** Empty when it's right; otherwise what's different. */
function judge(spec: Spec, goals: Made[], made: Made): string {
  const mine = shape(spec, made)
  const flip = !!spec.kit
  const wanted = goals.map(g => shape(spec, g))
  return wanted.some(g => same(g, mine, flip)) ? '' : difference(wanted, mine, flip)
}

function readMade(raw: unknown, name: string, o: Pick<Spec, 'kit' | 'grid' | 'kinds'>, isGoal: boolean): Made {
  if (raw === undefined) return { nodes: [], links: [] }
  const r: Raw = isObject(raw) ? raw : fail(`"${name}" needs {nodes, links}.`)
  const kit = o.kit ? KITS[o.kit] : undefined
  const made: Made = { nodes: [], links: [] }
  for (const n of list(r.nodes, `${name} nodes`, 0, 14)) {
    const id = text(isObject(n) ? n.id ?? n.type : n, `${name} nodes`, 80)
    made.nodes.push({ id, type: isObject(n) && n.type !== undefined ? text(n.type, `${name} nodes type`, 80) : id })
  }
  for (const l of objects(r.links, `${name} links`, 0, 30)) {
    const from = text(l.from, `${name} links from`, 80)
    const to = text(l.to, `${name} links to`, 80)
    const type = l.type === undefined ? '' : text(l.type, `${name} links type`, 60)
    if (from === to) fail(`${name}: a link goes from "${from}" to itself.`)
    if (o.grid) {
      const all = points(o.grid)
      if (!isGoal || all.includes(from)) for (const p of [from, to]) if (!all.includes(p)) fail(`${name}: "${p}" isn't a point on the grid. Points run from ${all[0]} to ${all.at(-1)}.`)
      if (all.includes(from) && all.includes(to) && !isGoal && apart(from, to) !== 1) fail(`${name}: ${from} and ${to} aren't next to each other. Use wires to go further.`)
    } else for (const p of [from, to]) if (!made.nodes.some(n => n.id === p)) made.nodes.push({ id: p, type: p })
    if (o.kinds.length && !o.kinds.includes(type)) fail(`${name}: "${type}" isn't one of the link types (${o.kinds.join(', ')}).`)
    const known = kit?.types[type]
    const value = l.value === undefined ? (isGoal ? undefined : known?.value) : num(l.value, `${name} links value`)
    made.links.push({
      name: optional(l.name, 'name', 20) ?? (known ? nextName(made, known.prefix) : `${from} → ${to}`),
      type, from, to, ...(value !== undefined && { value }), ...(l.start !== undefined && { start: num(l.start, 'links start') }),
    })
  }
  if (!isGoal && o.grid && new Set(made.links.map(l => [l.from, l.to].sort().join())).size < made.links.length) fail(`${name}: two parts sit between the same two points. Use wires to go round.`)
  return made
}
const readGoals = (raw: unknown, name: string, o: Pick<Spec, 'kit' | 'grid' | 'kinds'>) =>
  raw === undefined ? [] : (Array.isArray(raw) ? raw : [raw]).map(g => {
    const made = readMade(g, name, o, true)
    return made.links.length || made.nodes.length ? made : fail(`"${name}" is empty.`)
  })

/** Each box is this wide, with at least this much room between boxes in a ring. */
const BOX = 120
const GAP = 24
const wrapped = (id: string) => id.split(' ').reduce<string[]>((rows, w) => (rows.length && `${rows.at(-1)} ${w}`.length < 16 ? [...rows.slice(0, -1), `${rows.at(-1)} ${w}`] : [...rows, w]), [])
/** The middle of a box, and its height. */
type Spot = { x: number; y: number; h: number }
type Places = Map<string, Spot>

/** From the middle of a box to just outside its edge, going along (ux, uy). */
const edge = (h: number, ux: number, uy: number) => Math.min(Math.abs(uy) > 1e-6 ? (h / 2 + 2) / Math.abs(uy) : 1e9, Math.abs(ux) > 1e-6 ? (BOX / 2 + 2) / Math.abs(ux) : 1e9)

/** How many times a line runs behind a box it doesn't belong to, where it can't be followed. */
const hidden = (at: Places, links: Joined[]) => links.reduce((sum, l) => {
  const [a, b] = [at.get(l.from)!, at.get(l.to)!]
  return sum + [...at.values()].filter(p => p !== a && p !== b && Array.from({ length: 99 }, (_, i) => (i + 1) / 100)
    .some(t => Math.abs(a.x + (b.x - a.x) * t - p.x) < BOX / 2 && Math.abs(a.y + (b.y - a.y) * t - p.y) < p.h / 2)).length
}, 0)
/** A ring, made bigger until no box is close to another, and then up to 1.3 times as big if that shows more of the lines. */
function ring(nodes: { id: string; h: number }[], links: Joined[]): Places {
  const top = 30 + Math.max(40, ...nodes.map(d => d.h)) / 2
  let best: { at: Places; k: number; hides: number } | undefined
  for (let k = 1; !best || (best.hides && k < best.k * 1.3); k *= 1.05) {
    const at: Places = new Map(nodes.map((d, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / nodes.length
      return [d.id, { x: 80 + 200 * k * (1 + Math.cos(a)), y: top + 130 * k * (1 + Math.sin(a)), h: d.h }]
    }))
    const all = [...at.values()]
    if (!all.every((p, i) => all.slice(i + 1).every(q => Math.abs(p.x - q.x) >= BOX + GAP || Math.abs(p.y - q.y) >= (p.h + q.h) / 2 + GAP))) continue
    const hides = hidden(at, links)
    if (!best || hides < best.hides) best = { at, k, hides }
  }
  return best.at
}
/** Top to bottom in the order the arrows give, with up to four boxes in a row. */
function layers(nodes: { id: string; h: number }[], level: Map<string, number>): Places {
  const out: Places = new Map()
  let y = 20
  for (const v of [...new Set(level.values())].sort((a, b) => a - b)) {
    const all = nodes.filter(d => level.get(d.id) === v)
    const per = Math.ceil(all.length / Math.ceil(all.length / 4))
    for (let i = 0; i < all.length; i += per) {
      const row = all.slice(i, i + per)
      const h = Math.max(...row.map(d => d.h))
      row.forEach((d, x) => out.set(d.id, { x: (560 * (x + 0.5)) / row.length, y: y + h / 2, h: d.h }))
      y += h + 55
    }
  }
  return out
}
/** Where each box goes when there's no grid. */
function layout(made: Made, arrows: boolean): Places {
  const nodes = made.nodes.map(d => ({ id: d.id, h: 40 + (wrapped(d.id).length - 1) * 12 }))
  const round = ring(nodes, made.links)
  const level = new Map(nodes.map(d => [d.id, 0]))
  for (const _ of nodes) for (const l of made.links) level.set(l.to, Math.max(level.get(l.to)!, level.get(l.from)! + 1))
  // Arrows that go round in a loop never settle into an order.
  if (!arrows || made.links.some(l => level.get(l.to)! <= level.get(l.from)!)) return round
  const down = layers(nodes, level)
  return hidden(down, made.links) > hidden(round, made.links) ? round : down
}

function draw(spec: Spec, made: Made, now: Moment | undefined): string {
  const kit = kitOf(spec)
  const gap = 130
  const where = spec.grid ? undefined : layout(made, spec.arrows)
  // Room on the right for readings, and small grids sit in the middle rather than blown up.
  const across = spec.grid ? (spec.grid[0] - 1) * gap + 210 : 0
  const left = 70 + Math.max(0, (560 - across) / 2)
  const at = (p: string): Spot => (where ? where.get(p)! : { h: 0, x: left + place(p).x * gap, y: 55 + place(p).y * gap })
  const W = Math.max(560, across, ...[...where?.values() ?? []].map(p => p.x + BOX / 2 + 20))
  const H = spec.grid ? 110 + (spec.grid[1] - 1) * gap : Math.max(140, ...[...where!.values()].map(p => p.y + p.h / 2)) + 25
  const most = now ? Math.max(1e-12, ...now.flow.map(Math.abs)) : 1
  const links = made.links.map((l, i) => {
    const [a, b] = [at(l.from), at(l.to)]
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len]
    const [mx, my] = [(a.x + b.x) / 2, (a.y + b.y) / 2]
    const upright = Math.abs(uy) > 0.5
    if (!spec.grid) {
      // From edge to edge, so that the arrowhead and the words show.
      const [s, e] = [edge(a.h, ux, uy), edge(b.h, ux, uy)]
      const tail = { x: a.x + ux * s, y: a.y + uy * s }
      const tip = { x: b.x - ux * e, y: b.y - uy * e }
      const head = spec.arrows ? `<path d="M${tip.x} ${tip.y}L${tip.x - ux * 11 - uy * 6} ${tip.y - uy * 11 + ux * 6}L${tip.x - ux * 11 + uy * 6} ${tip.y - uy * 11 - ux * 6}Z" fill="${FAINT}"/>` : ''
      return `<path d="M${tail.x} ${tail.y}L${tip.x} ${tip.y}" stroke="${FAINT}" stroke-width="2"/>${head}${l.type ? dress(`<text x="${(tail.x + tip.x) / 2}" y="${(tail.y + tip.y) / 2}" class="note middle halo">${esc(l.type)}</text>`) : ''}`
    }
    const sym = kit ? kit.symbol(l.type, l.value) : `<path d="M-30 0H30" stroke="${INK}" stroke-width="2.5"/>`
    const glow = now && now.glow[i]! > 0.002 ? `<circle cx="${mx}" cy="${my}" r="${26 + 22 * now.glow[i]!}" fill="url(#glow)" opacity="${(0.35 + 0.65 * Math.sqrt(now.glow[i]!)).toFixed(2)}"/>` : ''
    const flow = now?.flow[i] ?? 0
    const [s, e] = flow >= 0 ? [a, b] : [b, a]
    const pace = (1.2 + 3 * (1 - Math.sqrt(Math.min(1, Math.abs(flow) / most)))).toFixed(1)
    const dots = Math.abs(flow) > most * 1e-4 && Math.abs(flow) > 1e-9
      ? [0, 0.5].map(d => `<circle r="4" fill="#4f8bdc" stroke="${PAPER}" stroke-width="1.5"><animateMotion dur="${pace}s" begin="-${(Number(pace) * d).toFixed(2)}s" repeatCount="indefinite" path="M${s.x} ${s.y}L${e.x} ${e.y}"/></circle>`).join('') : ''
    const unit = kit?.types[l.type]?.unit
    const title = l.type === 'wire' ? '' : kit ? esc(l.name) + (unit && l.value !== undefined ? `<tspan dx="6" font-weight="400" fill="${FAINT}">${esc(metric(l.value, unit))}</tspan>` : '') : esc(l.type)
    const [tx, ty, anchor] = upright ? [mx + 24, my - 2, 'start'] : [mx, my - 24, 'middle']
    const reading = now?.read[i]
    return `${glow}<path d="M${a.x} ${a.y}L${mx - ux * 30} ${my - uy * 30}M${mx + ux * 30} ${my + uy * 30}L${b.x} ${b.y}" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/><g transform="translate(${mx} ${my}) rotate(${(Math.atan2(uy, ux) * 180) / Math.PI})">${sym}</g>${dots}<text x="${tx}" y="${ty}" font-size="13.5" font-weight="600" text-anchor="${anchor}" stroke="${PAPER}" stroke-width="3" paint-order="stroke">${title}</text>${reading ? `<text x="${tx}" y="${upright ? ty + 17 : my + 34}" font-size="12.5" font-weight="600" fill="#9cc2f5" stroke="${PAPER}" stroke-width="3" paint-order="stroke" text-anchor="${anchor}">${esc(reading)}</text>` : ''}`
  }).join('')
  const spots = spec.grid
    ? points(spec.grid).map(p => `<circle cx="${at(p).x}" cy="${at(p).y}" r="${made.links.some(l => l.from === p || l.to === p) ? 4 : 2.5}" fill="${made.links.some(l => l.from === p || l.to === p) ? INK : EDGE}"/>${spec.edit ? `<text x="${at(p).x - 8}" y="${at(p).y - 7}" font-size="11" fill="${FAINT}" text-anchor="end">${p}</text>` : ''}`).join('')
    : made.nodes.map(d => {
        const p = at(d.id)
        const words = wrapped(d.id)
        return dress(`<rect x="${p.x - BOX / 2}" y="${p.y - p.h / 2}" width="${BOX}" height="${p.h}" class="box blue"/>${words.map((w, i) => `<text x="${p.x}" y="${p.y + 5 + (i - (words.length - 1) / 2) * 15}" font-size="13.5" font-weight="500" text-anchor="middle">${esc(w)}</text>`).join('')}`)
      }).join('')
  const empty = made.links.length + made.nodes.length === 0 ? `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="${FAINT}">Nothing here yet</text>` : ''
  const light = links.includes('#glow') ? '<radialGradient id="glow"><stop offset="0.25" stop-color="#ffc400" stop-opacity="0.9"/><stop offset="1" stop-color="#ffc400" stop-opacity="0"/></radialGradient>' : ''
  return page(W, H, light + links + spots + empty)
}

const describe = (spec: Spec, made: Made) => {
  const unit = (l: Joined) => (l.value === undefined ? '' : l.type === 'switch' ? (l.value ? ' closed' : ' open') : ` ${metric(l.value, kitOf(spec)?.types[l.type]?.unit ?? '')}`.trimEnd())
  const alone = made.nodes.filter(n => !made.links.some(l => l.from === n.id || l.to === n.id)).map(n => `${n.id} (not joined)`)
  return [...made.links.map(l => (spec.grid ? `${l.name} (${l.type}${unit(l)}) ${l.from}-${l.to}` : `${l.from} ${spec.arrows ? '->' : '-'} ${l.to}${l.type ? ` [${l.type}]` : ''}`)), ...alone].join('; ') || 'nothing'
}
export const build: Board<Spec, Work> = {
  check(raw) {
    const kit = optional(raw.kit, 'kit', 40)
    if (kit && !Object.prototype.hasOwnProperty.call(KITS, kit)) fail(`There's no kit called "${kit}". Kits: ${Object.keys(KITS).join(', ')}.`)
    const size = raw.grid === undefined ? (kit ? [4, 3] : undefined) : list(raw.grid, 'grid', 2, 2).map(n => num(n, 'grid'))
    if (size && !size.every(n => Number.isInteger(n) && n >= 2 && n <= 6)) fail('"grid" is [columns, rows], each from 2 to 6.')
    const grid = size as [number, number] | undefined
    const kinds = list(raw.link_types, 'link_types', 0, 12).map(k => text(k, 'link_types', 60))
    if (kit) for (const k of kinds) if (!KITS[kit]!.types[k]) fail(`The ${kit} kit has no "${k}". It has: ${Object.keys(KITS[kit]!.types).join(', ')}.`)
    const o = { ...(kit && { kit }), ...(grid && { grid }), kinds: kinds.length || !kit ? kinds : Object.keys(KITS[kit]!.types) }
    const spec: Spec = {
      ...o,
      pieces: list(raw.pieces, 'pieces', 0, 20).map(p => text(p, 'pieces', 80)),
      own: raw.own_pieces === true,
      arrows: raw.arrows === true,
      start: readMade(raw.start, 'start', o, false),
      edit: raw.edit !== false,
      openParts: list(raw.open_parts, 'open_parts', 0, 20).map(String),
      steps: objects(raw.steps, 'steps', 0, 12).map(s => {
        const goals = readGoals(s.goal, 'steps goal', o)
        return goals.length ? { say: text(s.say, 'steps say', 400), goals } : fail('Each step needs a goal: what it should look like when the step is done.')
      }),
      goals: readGoals(raw.goal, 'goal', o),
      ...(raw.until !== undefined && { until: num(raw.until, 'until') }),
      watch: objects(raw.watch, 'watch', 0, 4).map(w => ({ part: text(w.part, 'watch part', 20), unit: text(w.unit, 'watch unit', 4) })),
      alt: text(raw.alt, 'alt', 500),
    }
    if (spec.until !== undefined && !(spec.until > 0)) fail('"until" must be above 0.')
    if (spec.edit && !spec.grid && !spec.pieces.length && !spec.own && !spec.start.nodes.length) fail('Give "pieces" to build with, or set own_pieces to true.')
    // A goal has to be something they can build with what they're given.
    if (spec.edit && !kit) for (const g of [...spec.goals, ...spec.steps.flatMap(s => s.goals)]) {
      const have = [...spec.pieces, ...spec.start.nodes.map(n => n.type)]
      const odd = !spec.grid && !spec.own && g.nodes.find(n => !have.includes(n.type))
      if (odd) fail(`A goal needs "${odd.type}", which they can't add. Put it in "pieces".`)
      const type = !kinds.length && g.links.find(l => l.type && !spec.start.links.some(x => x.type === l.type))?.type
      if (type) fail(`A goal has a link of type "${type}", which they can't choose. List the types in "link_types", or leave "type" out.`)
      if (new Set(g.links.map(l => [l.from, l.to].sort().join('\n'))).size < g.links.length) fail('A goal joins the same two pieces twice, which they can\'t do. Use one link for each pair.')
    }
    if (!spec.edit && !spec.start.links.length && !spec.start.nodes.length) fail('With edit false, "start" needs something to show.')
    // A wrongly wired circuit looks fine, so what it does has to match something worked out another way.
    const units = kit ? unitsOf(KITS[kit]!) : []
    const unitIs = (unit: string, where: string) => units.includes(unit) || fail(`${where}: "${unit}" isn't a unit this gives. Use ${units.join(' or ')}, with values in plain units: 0.002, not 2 with a prefix.`)
    if (spec.watch.length && !kit) fail('"watch" graphs what a kit works out. Leave it out, or give a "kit".')
    for (const w of spec.watch) {
      const names = spec.start.links.map(l => l.name)
      // A part they add themselves is named by its type and a number.
      const later = spec.edit && Object.values(KITS[kit!]!.types).some(t => w.part.startsWith(t.prefix) && /^[1-9]\d*$/.test(w.part.slice(t.prefix.length)))
      if (!names.includes(w.part) && !later) fail(`watch: there's no part called "${w.part}". Parts in start: ${names.join(', ') || 'none'}.`)
      unitIs(w.unit, 'watch')
    }
    if (kit && spec.start.links.length) {
      const { moments: [first], warnings } = KITS[kit]!.run(spec.start.links, spec.until)
      const checks = objects(raw.checks, 'checks', 1, 12)
      for (const c of checks.filter(c => c.warning !== undefined)) {
        const want = text(c.warning, 'checks warning', 200)
        if (!warnings.some(w => w.toLowerCase().includes(want.toLowerCase()))) fail(`checks: as wired, there's no warning that says "${want}". ${warnings.length ? `It says: ${warnings.join(' ')}` : 'Everything in it works.'}`)
      }
      if (!first && !checks.some(c => c.warning !== undefined)) fail(`As wired, this can't be worked out. ${warnings.join(' ')} Fix that, or if the lesson is about this fault, use "checks": [{"warning": "${warnings[0]}"}].`)
      for (const c of checks.filter(c => c.warning === undefined)) {
        const part = text(c.part, 'checks part', 20)
        const i = spec.start.links.findIndex(l => l.name === part)
        if (i < 0) fail(`checks: there's no part called "${part}".`)
        const unit = text(c.unit, 'checks unit', 4)
        unitIs(unit, 'checks')
        const want = num(c.value, 'checks value')
        if (!first) return fail(`checks: ${part} has no ${unit} to compare. ${warnings.join(' ')} Keep only the check with "warning".`)
        const got = Math.abs(first.series[i]![unit]!)
        // Wires aren't quite perfect, so nothing means very little beside the rest of the circuit.
        const allow = want ? Math.abs(want) * 0.02 : Math.max(...first.series.map(s => Math.abs(s[unit]!))) * 1e-3
        if (!(Math.abs(got - Math.abs(want)) <= allow)) fail(`checks: as wired, ${part} has ${tidy(got)} ${unit}, but you expected ${tidy(want)} ${unit}. Compare the wiring with the message: in a single loop, each part starts where the last one ends.${warnings.length ? ` Also: ${warnings.join(' ')}` : ''}`)
      }
    }
    for (const p of spec.openParts) if (!spec.start.links.some(l => l.name === p)) fail(`open_parts: there's no part called "${p}" in start.`)
    return spec
  },
  start: spec => {
    const [a, b] = spec.grid ? ['A1', 'B1'] : [spec.start.nodes[0]?.id ?? '', spec.start.nodes[1]?.id ?? '']
    return { ...spec.start, step: 0, note: '', piece: spec.pieces[0] ?? '', kind: spec.kinds[0] ?? '', from: a!, to: b!, value: '', at: 0 }
  },
  view(spec, work, { ui, open, set, typed }) {
    const { Box, Text, Button, Input, Select, Svg } = ui
    const kit = kitOf(spec)
    const run = open ? kit?.run(work.links, spec.until) : undefined
    const moments = run?.moments ?? []
    const index = Math.min(moments.length - 1, work.at)
    const now = moments[index]
    const spots = placesIn(spec, work)
    const change = (fn: (w: Work) => Partial<Work>) => set(w => ({ ...w, note: '', ...fn(w) }))
    const addPiece = (type: string) => change(w => {
      if (w.nodes.length >= 14) return { note: 'That is as many pieces as fit.' }
      const id = nextName(w, type, true)
      const nodes = [...w.nodes, { id, type }]
      return { nodes, from: chosen(nodes.map(n => n.id), w.from), to: id }
    })
    const join = () => change(w => {
      const { kind } = w
      const [from, to] = [chosen(placesIn(spec, w), w.from), chosen(placesIn(spec, w), w.to)]
      if (!from || !to || from === to) return { note: 'Pick two different places to join.' }
      if (w.links.some(l => (l.from === from && l.to === to) || (l.from === to && l.to === from))) return { note: 'Those two are already joined.' }
      if (spec.grid && apart(from, to) !== 1) return { note: `${from} and ${to} aren't next to each other. Use wires to go further.` }
      if (w.links.length >= 30) return { note: 'That is as many parts as fit.' }
      const known = kit?.types[kind]
      const typedValue = w.value ? amount(w.value, known?.unit) : null
      if (w.value && typedValue === null) return { note: `"${w.value}" isn't a number.` }
      const value = known?.value === undefined ? undefined : kind === 'switch' ? known.value : typedValue ?? known.value
      const link: Joined = { name: known ? nextName(w, known.prefix) : `${from} → ${to}`, type: kind, from, to, ...(value !== undefined && { value }) }
      return { links: [...w.links, link], value: '' }
    })
    const step = spec.steps[work.step]
    const checkStep = () => change(w => {
      const s = spec.steps[w.step]
      if (!s) return {}
      const wrong = judge(spec, s.goals, w)
      return wrong ? { note: wrong } : { step: w.step + 1, note: w.step + 1 === spec.steps.length ? 'All steps done.' : 'That step is right.' }
    })
    const graphs = open && moments.length > 1 ? spec.watch.flatMap(g => {
      const i = work.links.findIndex(l => l.name === g.part)
      if (i < 0) return []
      const line = moments.map((m): [number, number] => [m.t, m.series[i]![g.unit] ?? NaN])
      const label = `${g.part} (${g.unit})`
      return [{ label, svg: chart({ label: 'time (s)', min: 0, max: moments.at(-1)!.t }, range(line.map(p => p[1]), label), [{ label, points: line }], { markX: now!.t }) }]
    }) : []
    const choose = (key: 'from' | 'to' | 'kind' | 'piece', label: string, options: string[]) =>
      options.length > 0 && <Select key={key} label={label} options={options.map(x => ({ label: x, value: x }))} value={chosen(options, work[key])} onSelect={v => void change(() => ({ [key]: v }))} />
    return (
      <Box flexDirection="column" gap={1}>
        {step && <Text weight="semibold">Step {work.step + 1} of {spec.steps.length}: {step.say}</Text>}
        <Svg source={draw(spec, work, now)} alt={`${spec.alt} Now: ${describe(spec, work)}`.slice(0, 900)} />
        {work.note && <Text color={/right\.$|done/.test(work.note) ? 'success' : 'warning'}>{work.note}</Text>}
        {step && <Box><Button key="check" variant="primary" label="Check this step" onPress={checkStep} /></Box>}
        {run?.warnings.map(w => <Text color="warning">{w}</Text>)}
        {moments.length > 1 && (
          <Box gap={1} alignItems="center">
            <Text>Time</Text>
            <Button key="at-back" label="Earlier" onPress={() => change(() => ({ at: Math.max(0, index - 30) }))}>−</Button>
            <Text weight="semibold" tabular>{metric(now!.t, 's')}</Text>
            <Button key="at-on" label="Later" onPress={() => change(() => ({ at: Math.min(moments.length - 1, index + 30) }))}>+</Button>
          </Box>
        )}
        {graphs.map(g => <Svg source={g.svg} alt={`Graph of ${g.label} over time`} />)}
        {spec.edit && spec.pieces.length > 0 && (
          <Box gap={1} alignItems="center">
            {choose('piece', 'Piece', spec.pieces)}
            <Button key="add-piece" label="Add" onPress={() => addPiece(work.piece)} />
          </Box>
        )}
        {spec.edit && spec.own && <Input {...typed('own', (w, s) => { const id = s.trim().slice(0, 80); return !id || w.nodes.length >= 14 || w.nodes.some(n => n.id === id) ? w : { ...w, nodes: [...w.nodes, { id, type: id }], to: id, from: w.from || id } })} placeholder="Write a piece of your own" submitLabel="add" />}
        {spec.edit && spots.length > 1 && (
          <Box gap={1} alignItems="center" flexWrap="wrap">
            {choose('kind', spec.grid ? 'Part' : 'Link', spec.kinds)}
            {choose('from', kit && work.kind === 'battery' ? '+ end' : 'From', spots)}
            {choose('to', 'To', spots)}
            {kit?.types[work.kind]?.unit && (
              <Box width={18}><Input {...typed('value', (w, s) => ({ ...w, value: s.trim() }))} placeholder={work.value || metric(kit.types[work.kind]!.value!, kit.types[work.kind]!.unit)} submitLabel="use" /></Box>
            )}
            <Button key="join" label={spec.grid ? 'Add part' : 'Join'} onPress={join} />
          </Box>
        )}
        {work.links.map((l, i) => {
          const unlocked = open || spec.edit || spec.openParts.includes(l.name)
          const put = (w: Work, v: number): Work => ({ ...w, note: '', links: w.links.map((x, j) => (j === i ? { ...x, value: v } : x)) })
          const unit = kit?.types[l.type]?.unit
          const isSwitch = !!kit && l.type === 'switch'
          if (!spec.edit && (!unlocked || (!unit && !isSwitch))) return null
          return (
            <Box key={`link-${l.name}-${i}`} gap={1} alignItems="center">
              <Box flexGrow={1}><Text>{spec.grid ? `${l.name}: ${l.type}, ${l.from} to ${l.to}` : `${l.from} ${spec.arrows ? '→' : '–'} ${l.to}${l.type ? ` (${l.type})` : ''}`}</Text></Box>
              {isSwitch && <Button key={`flip-${i}`} label={l.value ? 'Open it' : 'Close it'} onPress={() => set(w => put(w, w.links[i]!.value ? 0 : 1))} />}
              {unit && <Box width={18}><Input {...typed(`value-${l.name}`, (w, s) => { const n = amount(s, unit); return !w.links[i] ? w : n === null ? { ...w, note: `"${s.trim()}" isn't a number.` } : put(w, n) })} placeholder={metric(l.value ?? 0, unit)} submitLabel="set" /></Box>}
              {spec.edit && <Button key={`cut-${i}`} label="Remove" onPress={() => change(w => ({ links: w.links.filter((_, j) => j !== i) }))} />}
            </Box>
          )
        })}
        {spec.edit && !spec.grid && work.nodes.filter(n => !work.links.some(l => l.from === n.id || l.to === n.id)).map(n => (
          <Box key={`node-${n.id}`} gap={1} alignItems="center">
            <Text dimColor>{n.id}: not joined yet</Text>
            <Button key={`drop-${n.id}`} label="Remove" onPress={() => change(w => ({ nodes: w.nodes.filter(x => x.id !== n.id) }))} />
          </Box>
        ))}
        {open && spec.goals.length > 0 && <Text>{judge(spec, spec.goals, work) || 'This matches the goal.'}</Text>}
        {kit && !open && <Text dimColor size="footnote">Answer in the chat to see the readings.</Text>}
      </Box>
    )
  },
}
