import { expect, test } from 'claude-code/testing'

import { plain } from '../hooks/boards/board'
import { BOARDS } from '../hooks/boards/index'
import { circuits } from '../hooks/kits/circuits'
import { difference, same } from '../hooks/match'
import type { Link, Shape } from '../hooks/match'
import { HARDER } from './fields'

type Raw = Record<string, unknown>
type Item = { type: string; key?: string; props: Record<string, any>; children?: unknown[] }

/** A board on its own, without a message round it: what it draws, and its buttons and menus by key. */
function use(kind: string, raw: Raw, open = false) {
  const board = BOARDS[kind]!
  const spec = board.check(raw)
  let work = board.start(spec) as unknown
  const items = () => {
    const out: Item[] = []
    const walk = (x: unknown): void => {
      if (Array.isArray(x)) return x.forEach(walk)
      if (typeof x !== 'object' || x === null) return
      out.push(x as Item)
      walk((x as Item).children)
      walk((x as Item).props?.children)
    }
    walk(board.view(spec, work as never, {
      // As functions, so that they are handed the real handlers.
      ui: new Proxy({}, { get: (_, k) => (props: Raw) => ({ type: String(k), props }) }), open, answers: false,
      set: async (fn: (w: never) => unknown) => { work = fn(work as never) },
      typed: (key: string, apply: (w: never, v: string) => unknown) => ({ key, onInput: () => {}, onSubmit: (v: string) => { work = apply(work as never, v) } }),
    } as never))
    return out
  }
  const find = (key: string) => items().find(i => (i.key ?? i.props?.key) === key) ?? (() => { throw new Error(`Nothing has the key "${key}"`) })()
  return {
    find,
    press: (key: string) => find(key).props.onPress(),
    pick: (key: string, value: string) => find(key).props.onSelect(value),
    menu: (key: string) => find(key).props.value as string,
    svg: () => items().find(i => i.type === 'Svg')!.props.source as string,
    all: () => JSON.stringify(items()),
  }
}
const refused = (kind: string, raw: Raw, why: RegExp) => {
  let said = 'nothing'
  try { BOARDS[kind]!.check(raw) } catch (e) { said = (e as Error).message }
  expect(said).toMatch(why)
}

type Box = { x: number; y: number; w: number; h: number }
const boxesIn = (svg: string): Box[] => [...svg.matchAll(/<rect x="([-\d.e]+)" y="([-\d.e]+)" width="([\d.]+)" height="([\d.]+)"/g)].slice(1).map(m => ({ x: +m[1]!, y: +m[2]!, w: +m[3]!, h: +m[4]! }))
/** Each arrowhead's three corners, the tip first. */
const headsIn = (svg: string) => [...svg.matchAll(/<path d="M([-\d.e]+) ([-\d.e]+)L([-\d.e]+) ([-\d.e]+)L([-\d.e]+) ([-\d.e]+)Z" fill/g)].map(m => [[+m[1]!, +m[2]!], [+m[3]!, +m[4]!], [+m[5]!, +m[6]!]] as [number, number][])
const inside = (b: Box, [x, y]: [number, number], room = 0) => x > b.x - room && x < b.x + b.w + room && y > b.y - room && y < b.y + b.h + room
/** Boxes apart and on the page, every arrowhead clear of every box and touching the one it points to. */
function neat(name: string, svg: string, links: [number, number][], arrows: boolean) {
  const bad = (why: string): never => { throw new Error(`${name}: ${why}`) }
  const boxes = boxesIn(svg)
  const [W, H] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!.slice(1).map(Number) as [number, number]
  boxes.forEach((b, i) => {
    if (b.x < 0 || b.y < 0 || b.x + b.w > W || b.y + b.h > H) bad(`box ${i} is off the page`)
    boxes.slice(i + 1).forEach((c, j) => { if (b.x < c.x + c.w + 8 && c.x < b.x + b.w + 8 && b.y < c.y + c.h + 8 && c.y < b.y + b.h + 8) bad(`boxes ${i} and ${i + 1 + j} overlap`) })
  })
  const heads = headsIn(svg)
  if (heads.length !== (arrows ? links.length : 0)) bad(`${heads.length} arrowheads`)
  heads.forEach((h, i) => {
    if (h.some(p => boxes.some(b => inside(b, p)))) bad(`arrowhead ${i} is behind a box`)
    if (!inside(boxes[links[i]![1]]!, h[0]!, 3)) bad(`arrowhead ${i} doesn't reach its box`)
  })
}
const drawn = (names: string[], links: [number, number][], arrows = true) =>
  use('build', { arrows, edit: false, alt: 'x', start: { nodes: names, links: links.map(([a, b]) => ({ from: names[a], to: names[b] })) } }).svg()

const count = (n: number) => Array.from({ length: n }, (_, i) => i)
const LINKS: Record<string, (n: number) => [number, number][]> = {
  'nothing joined': () => [],
  chain: n => count(n - 1).map(i => [i, i + 1]),
  loop: n => (n < 3 ? [] : count(n).map(i => [i, (i + 1) % n])),
  'one to many': n => count(n - 1).map(i => [0, i + 1]),
  'many to one': n => count(n - 1).map(i => [i + 1, 0]),
  'half joined': n => count(Math.floor(n / 2)).map(i => [i, n - 1 - i]),
}
const NAMES: Record<string, (i: number) => string> = {
  short: i => `piece ${i}`,
  long: i => `the evaporation of water from the surface of sea number ${i}`,
  mixed: i => (i % 3 ? `p${i}` : `a claim that takes up a good many words ${i}`),
}

// One test each, because a test may take 5 seconds.
for (const arrows of [true, false]) for (const [size, name] of Object.entries(NAMES)) test(`1 to 14 ${size} pieces never overlap${arrows ? ', and every arrowhead shows' : ' without arrows'}`, () => {
  for (const n of count(14).map(i => i + 1)) for (const [shape, links] of Object.entries(LINKS)) {
    neat(`${n} ${size}, ${shape}${arrows ? '' : ', no arrows'}`, drawn(count(n).map(name), links(n), arrows), links(n), arrows)
  }
})
test('pieces stay apart while they are being added', () => {
  const b = use('build', { pieces: ['idea'], arrows: true, alt: 'x' })
  for (const n of count(12)) {
    b.press('add-piece')
    expect(boxesIn(b.svg()).length).toBe(n + 1)
    neat(`${n + 1} added`, b.svg(), [], true)
  }
})
test('a loop is a ring, and no line runs behind a box where it could be missed', () => {
  const at = (names: string[], links: [number, number][]) => boxesIn(drawn(names, links)).map(b => [b.x + b.w / 2, b.y + b.h / 2] as const)
  const [a, b, c] = at(['sea', 'cloud', 'rain'], [[0, 1], [1, 2], [2, 0]])
  expect(Math.abs((b![0] - a![0]) * (c![1] - a![1]) - (c![0] - a![0]) * (b![1] - a![1]))).toBeGreaterThan(5000)
  // The short cut from first to last would lie on top of the other two arrows in a straight column.
  const [d, e, f] = at(['grass', 'rabbit', 'fox'], [[0, 1], [1, 2], [0, 2]])
  expect(Math.abs((e![0] - d![0]) * (f![1] - d![1]) - (f![0] - d![0]) * (e![1] - d![1]))).toBeGreaterThan(5000)
  // A plain order still goes from top to bottom.
  const down = at(['grass', 'rabbit', 'fox'], [[0, 1], [1, 2]])
  expect(down.map(p => p[0])).toEqual([280, 280, 280])
  expect(down[0]![1] < down[1]![1] && down[1]![1] < down[2]![1]).toBe(true)
})

test('after a piece is removed, the link made is the one the menus show', () => {
  const b = use('build', { pieces: ['grass', 'rabbit', 'fox'], arrows: true, alt: 'x' })
  for (const p of ['grass', 'rabbit', 'fox']) { b.pick('piece', p); b.press('add-piece') }
  b.press('drop-fox')
  b.pick('to', 'rabbit')
  b.press('drop-grass')
  b.pick('piece', 'fox')
  b.press('add-piece')
  expect([b.menu('from'), b.menu('to')]).toEqual(['rabbit', 'fox'])
  b.press('join')
  expect(b.all()).toContain('rabbit → fox')
  const c = use('build', { pieces: ['grass', 'rabbit', 'fox'], arrows: true, alt: 'x' })
  for (const p of ['grass', 'rabbit', 'fox']) { c.pick('piece', p); c.press('add-piece') }
  c.press('drop-fox')
  c.pick('from', 'rabbit')
  expect([c.menu('from'), c.menu('to')]).toEqual(['rabbit', 'grass'])
  c.press('join')
  expect(c.all()).toContain('rabbit → grass')
  expect(boxesIn(c.svg()).length).toBe(2)
})

test('"?" can be chosen as an answer, and "." is not "!"', () => {
  const gaps = use('text', { mode: 'gaps', text: 'Really[1]', gaps: [{ answers: ['?'], wrong_options: ['.', '!'] }] }, true)
  expect(gaps.all()).not.toContain('✗')
  gaps.pick('gap-pick-0', '?')
  expect(gaps.menu('gap-pick-0')).toBe('?')
  expect(gaps.all()).toContain('✓')
  gaps.pick('gap-pick-0', gaps.find('gap-pick-0').props.options[0].value)
  expect(gaps.all()).not.toContain('✓')
  const match = use('arrange', { mode: 'match', pairs: [{ item: 'asks', match: '?' }, { item: 'tells', match: '.' }] }, true)
  const i = [0, 1].find(k => match.find(`place-${k}`).props.label === 'asks')
  match.pick(`place-${i}`, '?')
  expect(match.all()).toContain('✓')
  const picture = use('picture', { svg: '<svg viewBox="0 0 90 90"/>'.replace('/>', '></svg>'), alt: 'Two marks', labels: [{ x: 9, y: 9, answer: '?' }], extra_options: ['.'] }, true)
  picture.pick('pick-0', '?')
  expect(picture.all()).toContain('✓')

  const stop = use('text', { mode: 'gaps', text: 'I came[1]', gaps: [{ answers: ['.'], wrong_options: ['!'] }] }, true)
  stop.pick('gap-pick-0', '!')
  expect(stop.all()).toContain('✗')
  const words = use('text', { mode: 'gaps', text: '[1]', gaps: [{ answers: ['Stop.'], wrong_options: ['Stop!'] }] }, true)
  words.pick('gap-pick-0', 'Stop!')
  expect(words.all()).toContain('✗')
  const typed = use('text', { mode: 'gaps', text: 'I came[1]', gaps: [{ answers: ['.'] }] }, true)
  typed.find('gap-type-0').props.onSubmit('!')
  expect(typed.all()).toContain('✗')
  expect(plain(' Como. ')).toBe(plain('como'))
})

test('numbered spots need the same viewBox before and after', () => {
  const board = (box: string, labels: unknown[]) => ({ svg: '<svg viewBox="0 0 90 90"></svg>', svg_after: `<svg viewBox="${box}"></svg>`, alt: 'A cell', labels, extra_options: ['vacuole'] })
  const labels = [{ x: 9, y: 9, answer: 'nucleus' }]
  refused('picture', board('0 0 180 90', labels), /svg_after needs the same viewBox as svg, "0 0 90 90"/)
  BOARDS.picture!.check(board('0 0 90 90', labels))
  BOARDS.picture!.check(board('0 0 180 90', []))
})

const link = (from: string, to: string) => ({ from, to })
test('a step with several goals is compared with the nearest one', () => {
  const start = { links: [link('grass', 'rabbit')], nodes: ['grass', 'rabbit', 'hawk'] }
  const step = (goal: unknown[], begin: unknown = start) => {
    const b = use('build', { pieces: ['fox', 'wolf'], arrows: true, start: begin, steps: [{ say: 'Go on.', goal }], alt: 'x' })
    b.press('check')
    return b.all()
  }
  const fox = { links: [link('grass', 'rabbit'), link('rabbit', 'fox'), link('fox', 'wolf')] }
  const hawk = { links: [link('grass', 'rabbit'), link('rabbit', 'hawk')] }
  for (const goals of [[fox, hawk], [hawk, fox]]) {
    expect(step(goals)).toContain('connecting differently')
    expect(step(goals)).not.toContain('more')
  }
  // Two goals with the same pieces: only an arrow is wrong for the second.
  expect(step([{ links: [link('b', 'a'), link('c', 'a')] }, { links: [link('a', 'b'), link('b', 'c')] }], { links: [link('a', 'b'), link('c', 'b')] })).toContain('wrong way round')
})

const charging = HARDER.charging!.input.board as Raw
test('a graph of a part or unit that is not there is refused', () => {
  refused('build', { ...charging, watch: [{ part: 'C2', unit: 'V' }] }, /watch: there's no part called "C2"\. Parts in start: V1, R1, C1/)
  refused('build', { ...charging, watch: [{ part: 'C1', unit: 'mV' }] }, /watch: "mV" isn't a unit this gives\. Use V or A/)
  refused('build', { pieces: ['a'], alt: 'x', watch: [{ part: 'a', unit: 'V' }] }, /"watch" graphs what a kit works out/)
  // A part they add themselves can be watched, by the name it will get.
  BOARDS.build!.check({ kit: 'circuits', alt: 'x', watch: [{ part: 'C1', unit: 'V' }] })
  refused('build', { kit: 'circuits', alt: 'x', watch: [{ part: 'Cap', unit: 'V' }] }, /no part called "Cap"/)
})

test('circuit checks allow a small share of the value, and faults are named', () => {
  const loop = (volts: number, ohms: number, checks: unknown[], more: Raw = {}) => ({ kit: 'circuits', grid: [2, 2], edit: false, alt: 'x', checks, start: { links: [
    { type: 'battery', from: 'A1', to: 'A2', value: volts }, { type: 'wire', from: 'A1', to: 'B1' }, { type: 'resistor', from: 'B1', to: 'B2', value: ohms }, { type: 'wire', from: 'B2', to: 'A2' }] }, ...more })
  const amps = (value: number, unit = 'A') => [{ part: 'R1', value, unit }]
  refused('build', loop(1, 1e6, amps(2e-6)), /R1 has 1\.00e-6 A, but you expected 2\.00e-6 A/)
  BOARDS.build!.check(loop(1, 1e6, amps(1e-6)))
  refused('build', loop(1, 1e6, amps(0)), /but you expected 0 A/)
  refused('build', loop(9, 10, amps(900, 'mA')), /checks: "mA" isn't a unit this gives\. Use V or A/)
  refused('build', loop(9, 0, amps(1)), /R1 needs a value above 0/)

  const short = (checks: unknown[]) => ({ kit: 'circuits', grid: [2, 2], edit: false, alt: 'x', checks, start: { links: [
    { type: 'battery', from: 'A1', to: 'A2', value: 9 }, { type: 'wire', from: 'A1', to: 'B1' }, { type: 'wire', from: 'B1', to: 'B2' }, { type: 'wire', from: 'B2', to: 'A2' }] } })
  refused('build', short([{ part: 'V1', value: 9, unit: 'V' }]), /Short circuit: .*"checks": \[\{"warning"/)
  const meant = short([{ warning: 'Short circuit' }])
  expect(use('build', meant).all()).not.toContain('Short circuit')
  expect(use('build', meant, true).all()).toContain('Short circuit')
  refused('build', loop(9, 10, [{ warning: 'Short circuit' }]), /no warning that says "Short circuit"/)
  // A bulb with a wire round it has no voltage, though a real wire has a trace of one.
  BOARDS.build!.check({ kit: 'circuits', grid: [3, 2], edit: false, alt: 'x', checks: [{ part: 'B1', value: 0, unit: 'V' }, { part: 'B1', value: 0, unit: 'A' }], start: { links: [
    { type: 'battery', from: 'A1', to: 'A2', value: 9 }, { type: 'resistor', from: 'A1', to: 'B1', value: 3 }, { type: 'bulb', from: 'B1', to: 'B2', value: 10 },
    { type: 'wire', from: 'B1', to: 'C1' }, { type: 'wire', from: 'C1', to: 'C2' }, { type: 'wire', from: 'C2', to: 'B2' }, { type: 'wire', from: 'B2', to: 'A2' }] } })
})

const L = (a: number, b: number, value?: number, dir: 0 | 1 = 0): Link => ({ a, b, parts: [{ type: 'x', dir, ...(value !== undefined && { value }) }] })
const S = (n: number, links: Link[]): Shape => ({ nodes: Array<string>(n).fill(''), links })
const quickly = (fn: () => unknown, want: unknown) => {
  const from = Date.now()
  expect(fn()).toBe(want)
  expect(Date.now() - from).toBeLessThan(1000)
}
test('matching is quick however many parts are alike', () => {
  const chain = (last: number) => circuits.shape(count(25).map(i => ({ name: `B${i}`, type: i ? 'bulb' : 'battery', from: `p${i}`, to: `p${(i + 1) % 25}`, value: i === 24 ? last : 10 })))
  quickly(() => same(chain(20), chain(20), true), true)
  quickly(() => same(chain(20), chain(10), true), false)
  quickly(() => difference(chain(20), chain(10), true), 'The arrangement is right, but a value is different.')
  const star = (last: number) => S(14, count(13).map(i => L(0, i + 1, i === 12 ? last : 10)))
  quickly(() => same(star(20), star(10)), false)
  const pairs = (last: number) => S(30, count(15).map(i => L(2 * i, 2 * i + 1, i === 14 ? last : 10)))
  quickly(() => same(pairs(20), pairs(10)), false)
  quickly(() => same(pairs(20), pairs(20)), true)
  // Every point looks like every other here, so only trying can tell them apart.
  const rings = (...sizes: number[]) => { let at = 0; return S(sizes.reduce((a, b) => a + b), sizes.flatMap(n => { const s = at; at += n; return count(n).map(i => L(s + i, s + ((i + 1) % n))) })) }
  quickly(() => same(rings(4, 4, 4, 4, 4, 4, 4), rings(4, 4, 4, 4, 4, 8)), false)
  quickly(() => same(rings(3, 8, 4, 3), rings(4, 3, 3, 8)), true)
})
test('matching agrees with trying every order', () => {
  let seed = 5
  const any = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n }
  const orders = (xs: number[]): number[][] => (xs.length ? xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map(o => [x, ...o])) : [[]])
  const fits = (g: Link, m: Link, to: number[], whole: number) => {
    const [p, q] = [g.parts[0]!, m.parts[0]!]
    if (p.value !== undefined && p.value !== q.value) return false
    const along = to[g.a] === m.a && to[g.b] === m.b && p.dir === (q.dir * whole || 0)
    return along || (to[g.a] === m.b && to[g.b] === m.a && p.dir === (-q.dir * whole || 0))
  }
  const pairs = (gs: Link[], ms: Link[], ok: (g: Link, m: Link) => boolean): boolean =>
    !gs.length || ms.some((m, j) => ok(gs[0]!, m) && pairs(gs.slice(1), ms.filter((_, k) => k !== j), ok))
  const seen = { yes: 0, no: 0 }
  for (let round = 0; round < 600; round++) {
    const n = 2 + any(4)
    const goal = S(n, count(1 + any(6)).map(() => { const a = any(n); return L(a, (a + 1 + any(n - 1)) % n, any(3) ? 1 + any(2) : undefined, any(2) as 0 | 1) }))
    goal.nodes = goal.nodes.map(() => (any(3) ? '' : 'k'))
    // The same thing in another order, often with one change.
    const to = orders(count(n))[any(orders(count(n)).length)]!
    const made = S(n, goal.links.map(l => ({ a: to[l.a]!, b: to[l.b]!, parts: [{ ...l.parts[0]!, value: l.parts[0]!.value ?? 1 + any(2) }] })).reverse())
    goal.nodes.forEach((t, i) => { made.nodes[to[i]!] = t })
    const l = made.links[any(made.links.length)]!
    const change = any(4)
    if (change === 1) l.parts[0]!.value = 3 - l.parts[0]!.value!
    if (change === 2) [l.a, l.b] = [l.b, l.a]
    if (change === 3) { l.a = any(n); l.b = (l.a + 1 + any(n - 1)) % n }
    const flip = !any(2)
    const right = [1, ...(flip ? [-1] : [])].some(w => orders(count(n)).some(o => goal.nodes.every((t, i) => t === made.nodes[o[i]!]) && pairs(goal.links, made.links, (g, m) => fits(g, m, o, w))))
    if (same(goal, made, flip) !== right) throw new Error(`Should be ${right}: ${JSON.stringify({ goal, made, flip })}`)
    seen[right ? 'yes' : 'no']++
  }
  expect(seen.yes > 100 && seen.no > 100).toBe(true)
})

test('figures that give the answer away, or can never be finished, are refused', () => {
  const svg = "<svg viewBox='0 0 560 320'><circle cx='280' cy='160' r='90' class='box blue'/></svg>"
  refused('picture', { svg, alt: 'A cell', labels: [{ x: 280, y: 160, answer: 'nucleus' }] }, /extra_options/)
  const link = (from: string, to: string, type?: string) => ({ from, to, ...(type && { type }) })
  const build = (more: Raw) => ({ pieces: ['a', 'b'], arrows: true, alt: 'x', ...more })
  refused('build', build({ goal: { links: [link('a', 'b', 'eats')] } }), /link_types/)
  refused('build', build({ goal: { links: [link('a', 'c')] } }), /"c".*pieces/)
  refused('build', build({ steps: [{ say: 'Join', goal: { links: [link('a', 'b'), link('b', 'a')] } }] }), /twice/)
  BOARDS.build!.check(build({ link_types: ['eats'], goal: { links: [link('a', 'b', 'eats')] } }))
  BOARDS.build!.check({ own_pieces: true, alt: 'x', goal: { links: [link('a', 'c')] } })
  refused('graph', { x: { label: 'h', min: 0, max: 24 }, y: { label: 'p', min: 0, max: 100 }, series: [{ label: 'S', points: [[0, 100], [24, 0]] }], guess_at: [-5, 12], alt: 'x' }, /outside the x range/)
  refused('model', { controls: [{ name: 's', value: 1, choices: [{ label: 'Summer', value: 1 }, { label: 'Winter', value: 4 }] }], formulas: { y: '2*s' }, outputs: [{ name: 'y' }], plot: { x: 's', lines: ['y'] }, checks: [{ set: { s: 4 }, expect: { y: 8 } }], alt: 'x' }, /choices/)
})
test('a graph has a gap where the curve jumps from the top to the bottom, and steep given lines stay whole', () => {
  const graph = (series: Raw) => use('graph', { x: { label: 'x', min: 0, max: 4 }, y: { label: 'y', min: -10, max: 10 }, series: [{ label: 'f', given: true, ...series }], alt: 'x' }).svg()
  const pieces = (svg: string) => (/<path d="(M[^"]*)" fill="none" stroke="[^"]*" stroke-width="2.5"/.exec(svg)![1]!.match(/M/g) ?? []).length
  expect(pieces(graph({ formula: '1/(x-2.01)', checks: [[3.01, 1]] }))).toBe(2)
  expect(pieces(graph({ formula: '30*(x-2)', checks: [[3, 30], [2, 0]] }))).toBe(1)
  expect(pieces(graph({ points: [[0, -50], [2, 0], [2.1, 50], [4, -50]] }))).toBe(1)
})
test('a value can be typed with its unit, and a whole-number control stays whole', () => {
  const type = (kind: string, raw: Raw, key: string, value: string, open = false) => { const b = use(kind, raw, open); b.find(key).props.onSubmit(value); return b.all() }
  const parts = (kind: string, value: number) => ({ kit: 'circuits', alt: 'x', start: { links: [{ name: 'V1', type: 'battery', from: 'A1', to: 'B1', value: 9 }, { name: 'X1', type: kind, from: 'A1', to: 'A2', value }, { type: 'wire', from: 'A2', to: 'B2' }, { type: 'wire', from: 'B2', to: 'B1' }] }, checks: [{ part: 'V1', unit: 'V', value: 9 }] })
  for (const v of ['25', '25 Ω', '25Ω', '25 ohms']) expect(type('build', parts('resistor', 10), 'value-X1', v)).toContain('25 Ω')
  expect(type('build', parts('capacitor', 1e-3), 'value-X1', '2 mF')).toContain('2 mF')
  expect(type('build', parts('resistor', 10), 'value-X1', 'lots')).toContain("isn't a number")
  const whole = { controls: [{ name: 'n', value: 3, min: 0, max: 10, step: 1 }], formulas: { y: 'fact(n)' }, outputs: [{ name: 'y' }], checks: [{ set: { n: 4 }, expect: { y: 24 } }], alt: 'x' }
  expect(type('model', whole, 'c-n', '4.2', true)).toContain('24')
})
test('answers on the right of a picture run towards the middle', () => {
  const spec = BOARDS.picture!.check({ svg: "<svg viewBox='0 0 560 320'><circle cx='280' cy='160' r='90' class='box blue'/></svg>", alt: 'A cell', labels: [{ x: 500, y: 160, answer: 'mitochondrion' }, { x: 100, y: 160, answer: 'nucleus' }] })
  const tree = JSON.stringify(BOARDS.picture!.view(spec, BOARDS.picture!.start(spec), { ui: new Proxy({}, { get: (_, k) => (props: Raw) => ({ type: String(k), props }) }), open: true, answers: true, set: async () => {}, typed: () => ({}) } as never))
  expect(tree).toMatch(/text-anchor=\\"end\\"[^>]*>mitochondrion/)
  expect(tree).toMatch(/text-anchor=\\"start\\"[^>]*>nucleus/)
})
