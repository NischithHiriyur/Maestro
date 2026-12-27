// Decides whether two things built from pieces are the same, whatever order or place they were built in.
export type Dir = -1 | 0 | 1
export type Part = { type: string; value?: number; dir: Dir }
export type Link = { a: number; b: number; parts: Part[] }
export type Shape = { nodes: string[]; links: Link[] }

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-12 + Math.abs(b) * 1e-6

/** Tries every pairing of two short lists. */
function pairUp<T>(goal: T[], made: T[], fits: (g: T, m: T) => boolean): boolean {
  if (goal.length !== made.length) return false
  const used = made.map(() => false)
  const go = (i: number): boolean => {
    if (i === goal.length) return true
    for (let j = 0; j < made.length; j++) {
      if (used[j] || !fits(goal[i]!, made[j]!)) continue
      used[j] = true
      if (go(i + 1)) return true
      used[j] = false
    }
    return false
  }
  return go(0)
}
/** A goal without a value accepts any value. */
const partFits = (g: Part, m: Part, turn: number) =>
  g.type === m.type && g.dir === (m.dir * turn || 0) && (g.value === undefined || (m.value !== undefined && near(m.value, g.value)))

/** `flip`: the whole thing may also be turned round, as a circuit with its batteries all reversed. */
export function same(goal: Shape, made: Shape, flip = false): boolean {
  if (goal.nodes.length !== made.nodes.length || goal.links.length !== made.links.length) return false
  const n = goal.nodes.length
  const fits = (g: Link, m: Link, i: number, mi: number, whole: number) => {
    const turn = (g.a === i ? 1 : -1) * (m.a === mi ? 1 : -1) * whole
    const either = g.a === g.b
    return pairUp(g.parts, m.parts, (x, y) => partFits(x, y, turn)) || (either && pairUp(g.parts, m.parts, (x, y) => partFits(x, y, -turn)))
  }
  const between = (s: Shape, i: number, j: number) => s.links.filter(l => (l.a === i && l.b === j) || (l.a === j && l.b === i))
  const degree = (s: Shape, i: number) => s.links.filter(l => l.a === i || l.b === i).length
  let tries = 0
  const search = (whole: number) => {
    const to: number[] = []
    const go = (i: number): boolean => {
      if (i === n) return true
      for (let m = 0; m < n && ++tries < 200000; m++) {
        if (to.includes(m) || goal.nodes[i] !== made.nodes[m] || degree(goal, i) !== degree(made, m)) continue
        to[i] = m
        let ok = true
        for (let j = 0; j <= i && ok; j++) ok = pairUp(between(goal, i, j), between(made, m, to[j]!), (g, x) => fits(g, x, i, m, whole))
        if (ok && go(i + 1)) return true
        to.length = i
      }
      return false
    }
    return go(0)
  }
  return search(1) || (flip && search(-1))
}

const tally = (xs: string[]) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())

/** Says what's different without giving the arrangement away. */
export function difference(goal: Shape, made: Shape, flip = false): string {
  const list = (s: Shape) => tally([...s.nodes.filter(Boolean), ...s.links.flatMap(l => l.parts.map(p => p.type)).filter(Boolean)])
  const want = list(goal)
  const got = list(made)
  const out: string[] = []
  for (const [type, n] of want) if ((got.get(type) ?? 0) < n) out.push(`needs ${n - (got.get(type) ?? 0)} more "${type}"`)
  for (const [type, n] of got) if (n > (want.get(type) ?? 0)) out.push(`has ${n - (want.get(type) ?? 0)} "${type}" too many`)
  if (out.length) return `Not yet: it ${out.join(', and ')}.`
  const simpler = (s: Shape, part: (p: Part) => Part): Shape => ({ ...s, links: s.links.map(l => ({ ...l, parts: l.parts.map(part) })) })
  const noValues = (p: Part): Part => ({ type: p.type, dir: p.dir })
  if (same(simpler(goal, noValues), simpler(made, noValues), flip)) return 'The arrangement is right, but a value is different.'
  const noDirection = (p: Part): Part => ({ type: p.type, dir: 0 })
  if (same(simpler(goal, noDirection), simpler(made, noDirection))) return 'Nearly: something points the wrong way round.'
  return 'You have the right pieces, but they need connecting differently.'
}
