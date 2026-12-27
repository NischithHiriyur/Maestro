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
  return goals.some(g => same(shape(spec, g), mine, flip)) ? '' : difference(shape(spec, goals[0]!), mine, flip)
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

/** Where each box goes when there's no grid: in layers when arrows give an order, otherwise in a ring. */
function layout(made: Made, arrows: boolean): Map<string, { x: number; y: number }> {
  const n = made.nodes.length
  const out = new Map<string, { x: number; y: number }>()
  if (!arrows) {
    made.nodes.forEach((d, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n)
      out.set(d.id, n === 1 ? { x: 280, y: 180 } : { x: 280 + 200 * Math.cos(a), y: 180 + 130 * Math.sin(a) })
    })
    return out
  }
  const level = new Map(made.nodes.map(d => [d.id, 0]))
  for (let k = 0; k < n; k++) for (const l of made.links) level.set(l.to, Math.min(n - 1, Math.max(level.get(l.to) ?? 0, (level.get(l.from) ?? 0) + 1)))
  const rows = [...new Set(level.values())].sort((a, b) => a - b).map(v => made.nodes.filter(d => level.get(d.id) === v))
  rows.forEach((row, y) => row.forEach((d, x) => out.set(d.id, { x: (560 * (x + 0.5)) / row.length, y: 40 + y * 95 })))
  return out
}

function draw(spec: Spec, made: Made, now: Moment | undefined): string {
  const kit = kitOf(spec)
  const gap = 130
  const where = spec.grid ? undefined : layout(made, spec.arrows)
  // Room on the right for readings, and small grids sit in the middle rather than blown up.
  const across = spec.grid ? (spec.grid[0] - 1) * gap + 210 : 0
  const left = 70 + Math.max(0, (560 - across) / 2)
  const at = (p: string) => (where ? where.get(p) ?? { x: 0, y: 0 } : { x: left + place(p).x * gap, y: 55 + place(p).y * gap })
  const W = Math.max(560, across)
  const H = spec.grid ? 110 + (spec.grid[1] - 1) * gap : Math.max(...[...where!.values()].map(p => p.y), 120) + 45
  const most = now ? Math.max(1e-12, ...now.flow.map(Math.abs)) : 1
  const links = made.links.map((l, i) => {
    const [a, b] = [at(l.from), at(l.to)]
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len]
    const [mx, my] = [(a.x + b.x) / 2, (a.y + b.y) / 2]
    const upright = Math.abs(uy) > 0.5
    if (!spec.grid) {
      // Stop at the edge of the box it points to, so the arrow shows.
      const stop = Math.min(Math.abs(uy) > 1e-6 ? 22 / Math.abs(uy) : 1e9, Math.abs(ux) > 1e-6 ? 62 / Math.abs(ux) : 1e9)
      const tip = { x: b.x - ux * stop, y: b.y - uy * stop }
      const head = spec.arrows ? `<path d="M${tip.x} ${tip.y}L${tip.x - ux * 11 - uy * 6} ${tip.y - uy * 11 + ux * 6}L${tip.x - ux * 11 + uy * 6} ${tip.y - uy * 11 - ux * 6}Z" fill="${FAINT}"/>` : ''
      return `<path d="M${a.x} ${a.y}L${tip.x} ${tip.y}" stroke="${FAINT}" stroke-width="2"/>${head}${l.type ? dress(`<text x="${mx}" y="${my}" class="note middle halo">${esc(l.type)}</text>`) : ''}`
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
        const words = d.id.split(' ').reduce<string[]>((rows, w) => ((rows.at(-1) + w).length < 16 ? [...rows.slice(0, -1), `${rows.at(-1)} ${w}`.trim()] : [...rows, w]), [''])
        return dress(`<rect x="${p.x - 60}" y="${p.y - 20 - (words.length - 1) * 6}" width="120" height="${40 + (words.length - 1) * 12}" class="box blue"/>${words.map((w, i) => `<text x="${p.x}" y="${p.y + 5 + (i - (words.length - 1) / 2) * 15}" font-size="13.5" font-weight="500" text-anchor="middle">${esc(w)}</text>`).join('')}`)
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
    if (!spec.edit && !spec.start.links.length && !spec.start.nodes.length) fail('With edit false, "start" needs something to show.')
    // A wrongly wired circuit looks fine, so what it does has to match something worked out another way.
    if (kit && spec.start.links.length) {
      const first = KITS[kit]!.run(spec.start.links, spec.until).moments[0]
      for (const c of objects(raw.checks, 'checks', 1, 12)) {
        const part = text(c.part, 'checks part', 20)
        const i = spec.start.links.findIndex(l => l.name === part)
        if (i < 0) fail(`checks: there's no part called "${part}".`)
        const unit = text(c.unit, 'checks unit', 4)
        const want = num(c.value, 'checks value')
        const got = Math.abs(first?.series[i]![unit] ?? NaN)
        if (!(Math.abs(got - Math.abs(want)) <= Math.abs(want) * 0.02 + 1e-6)) fail(`checks: as wired, ${part} has ${tidy(got)} ${unit}, but you expected ${tidy(want)} ${unit}. Compare the wiring with the message: in a single loop, each part starts where the last one ends.`)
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
    const spots = spec.grid ? points(spec.grid) : work.nodes.map(n => n.id)
    const change = (fn: (w: Work) => Partial<Work>) => set(w => ({ ...w, note: '', ...fn(w) }))
    const addPiece = (type: string) => change(w => {
      if (w.nodes.length >= 14) return { note: 'That is as many pieces as fit.' }
      const id = nextName(w, type, true)
      const nodes = [...w.nodes, { id, type }]
      return { nodes, from: nodes.some(n => n.id === w.from) ? w.from : id, to: id }
    })
    const join = () => change(w => {
      const { from, to, kind } = w
      if (!from || !to || from === to) return { note: 'Pick two different places to join.' }
      if (w.links.some(l => (l.from === from && l.to === to) || (l.from === to && l.to === from))) return { note: 'Those two are already joined.' }
      if (spec.grid && apart(from, to) !== 1) return { note: `${from} and ${to} aren't next to each other. Use wires to go further.` }
      if (w.links.length >= 30) return { note: 'That is as many parts as fit.' }
      const known = kit?.types[kind]
      const typedValue = w.value ? number(w.value) : null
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
      options.length > 0 && <Select key={key} label={label} options={options.map(x => ({ label: x, value: x }))} value={options.includes(work[key]) ? work[key] : options[0]!} onSelect={v => void change(() => ({ [key]: v }))} />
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
              {unit && <Box width={18}><Input {...typed(`value-${l.name}`, (w, s) => { const n = number(s); return n === null || !w.links[i] ? w : put(w, n) })} placeholder={metric(l.value ?? 0, unit)} submitLabel="set" /></Box>}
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
