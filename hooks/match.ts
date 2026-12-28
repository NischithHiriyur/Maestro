// Decides whether two things built from pieces are the same, whatever order or place they were built in.
export type Dir = -1 | 0 | 1
export type Part = { type: string; value?: number; dir: Dir }
export type Link = { a: number; b: number; parts: Part[] }
export type Shape = { nodes: string[]; links: Link[] }

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-12 + Math.abs(b) * 1e-6

/** Can the two lists be paired off? A pair made earlier moves over when a later one needs its place, so this stays quick. */
function pairUp<T>(goal: T[], made: T[], fits: (g: T, m: T) => boolean): boolean {
  if (goal.length !== made.length) return false
  const able = goal.map(g => made.flatMap((m, j) => (fits(g, m) ? [j] : [])))
  const taken = new Map<number, number>()
  const place = (i: number, seen: Set<number>): boolean => able[i]!.some(j => {
    if (seen.has(j)) return false
    seen.add(j)
    if (taken.has(j) && !place(taken.get(j)!, seen)) return false
    taken.set(j, i)
    return true
  })
  return goal.every((_, i) => place(i, new Set()))
}
/** The nodes, in groups that are joined to each other. */
function pieces(s: Shape): number[][] {
  const group = s.nodes.map((_, i) => i)
  for (const l of s.links) {
    const [x, y] = [group[l.a]!, group[l.b]!]
    group.forEach((g, i) => { if (g === y) group[i] = x })
  }
  return [...new Set(group)].map(g => group.flatMap((x, i) => (x === g ? [i] : [])))
}
/** A goal without a value accepts any value. */
const partFits = (g: Part, m: Part, turn: number) =>
  g.type === m.type && g.dir === (m.dir * turn || 0) && (g.value === undefined || (m.value !== undefined && near(m.value, g.value)))

/** `flip`: the whole thing may also be turned round, as a circuit with its batteries all reversed. */
export function same(goal: Shape, made: Shape, flip = false): boolean {
  if (goal.nodes.length !== made.nodes.length || goal.links.length !== made.links.length) return false
  const fits = (g: Link, m: Link, i: number, mi: number, whole: number) => {
    const turn = (g.a === i ? 1 : -1) * (m.a === mi ? 1 : -1) * whole
    const either = g.a === g.b
    return pairUp(g.parts, m.parts, (x, y) => partFits(x, y, turn)) || (either && pairUp(g.parts, m.parts, (x, y) => partFits(x, y, -turn)))
  }
  const touching = (s: Shape, i: number) => s.links.filter(l => l.a === i || l.b === i)
  const other = (l: Link, i: number) => (l.a === i ? l.b : l.a)
  const search = (whole: number) => {
    /** `could` holds the made nodes that each goal node could still be. */
    const go = (could: Map<number, number[]>): boolean => {
      // Drop the ones whose own links don't pair off, until nothing changes. This leaves very little to try.
      for (let changed = true; changed;) {
        changed = false
        for (const [i, ms] of could) {
          const left = ms.filter(m => pairUp(touching(goal, i), touching(made, m), (g, x) => could.get(other(g, i))!.includes(other(x, m)) && fits(g, x, i, m, whole)))
          if (!left.length) return false
          if (left.length < ms.length) changed = true
          could.set(i, left)
        }
      }
      const open = [...could].filter(([, ms]) => ms.length > 1).sort((a, b) => a[1].length - b[1].length)[0]
      if (!open) return new Set([...could.values()].flat()).size === could.size
      return open[1].some(m => go(new Map([...could].map(([i, ms]) => [i, i === open[0] ? [m] : ms.filter(x => x !== m)]))))
    }
    return pairUp(pieces(goal), pieces(made), (g, m) => g.length === m.length && go(new Map(g.map(i => [i, m.filter(j => goal.nodes[i] === made.nodes[j])]))))
  }
  return search(1) || (flip && search(-1))
}

const tally = (xs: string[]) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())

/** How far off it is, and what's different, said without giving the arrangement away. */
function compare(goal: Shape, made: Shape, flip: boolean): { off: number; say: string } {
  const list = (s: Shape) => tally([...s.nodes.filter(Boolean), ...s.links.flatMap(l => l.parts.map(p => p.type)).filter(Boolean)])
  const want = list(goal)
  const got = list(made)
  const out: string[] = []
  let off = 3
  for (const [type, n] of want) if ((got.get(type) ?? 0) < n) { off += n - (got.get(type) ?? 0); out.push(`needs ${n - (got.get(type) ?? 0)} more "${type}"`) }
  for (const [type, n] of got) if (n > (want.get(type) ?? 0)) { off += n - (want.get(type) ?? 0); out.push(`has ${n - (want.get(type) ?? 0)} "${type}" too many`) }
  if (out.length) return { off, say: `Not yet: it ${out.join(', and ')}.` }
  const simpler = (s: Shape, part: (p: Part) => Part): Shape => ({ ...s, links: s.links.map(l => ({ ...l, parts: l.parts.map(part) })) })
  const noValues = (p: Part): Part => ({ type: p.type, dir: p.dir })
  if (same(simpler(goal, noValues), simpler(made, noValues), flip)) return { off: 1, say: 'The arrangement is right, but a value is different.' }
  const noDirection = (p: Part): Part => ({ type: p.type, dir: 0 })
  if (same(simpler(goal, noDirection), simpler(made, noDirection))) return { off: 2, say: 'Nearly: something points the wrong way round.' }
  return { off, say: 'You have the right pieces, but they need connecting differently.' }
}
/** What's different from the goal, or from the nearest one when there are several. */
export const difference = (goals: Shape | Shape[], made: Shape, flip = false): string =>
  [goals].flat().map(g => compare(g, made, flip)).reduce((a, b) => (b.off < a.off ? b : a)).say
