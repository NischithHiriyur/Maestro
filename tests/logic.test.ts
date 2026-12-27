import { expect, test } from 'claude-code/testing'

import { formula, metric, number, tidy } from '../hooks/formula'
import { circuits, solve } from '../hooks/kits/circuits'
import type { State } from '../hooks/kits/circuits'
import type { Joined } from '../hooks/kits/index'
import { difference, same } from '../hooks/match'
import { chart, drawing, dress } from '../hooks/svg'

const close = (a: number, b: number, within = 0.005) => {
  if (!(Math.abs(a - b) <= within * Math.max(1e-6, Math.abs(b)) + 1e-9)) throw new Error(`${a} is not close to ${b}`)
}
const fails = (fn: () => unknown, why: RegExp) => {
  let m = 'nothing went wrong'
  try { fn() } catch (e) { m = (e as Error).message }
  expect(m).toMatch(why)
}
const P = (type: string, from: string, to: string, value?: number, start?: number): Joined =>
  ({ name: `${type} ${from}${to}`, type, from, to, ...(value !== undefined && { value }), ...(start !== undefined && { start }) })
const run = (parts: Joined[], until = 1): State[] => {
  const s = solve(parts, until)
  if ('fault' in s) throw new Error(s.fault)
  return s
}
const at = (parts: Joined[], k: number) => ({ V: run(parts)[0]!.volts[k]!, A: run(parts)[0]!.amps[k]! })

test('formulas give known results', () => {
  const known: [string, number][] = [
    ['2+3*4', 14], ['-2^2', -4], ['2^3^2', 512], ['(1+2)*3', 9], ['10-4-3', 3], ['sqrt(16)/2', 2], ['if(3>2, 10, 20)', 10], ['1e3 * 2', 2000],
    ['ln(e)', 1], ['choose(5,2)', 10], ['normcdf(1.96)', 0.9750021], ['normcdf(0)', 0.5], ['mod(-1,12)', 11], ['2^-1', 0.5],
  ]
  for (const [f, v] of known) close(formula(f).run({}), v, 1e-6)
  close(formula('P*(1+r)^n').run({ P: 1000, r: 0.05, n: 10 }), 1628.8946, 1e-6)
})
test('bad formulas explain themselves, and nothing runs code', () => {
  fails(() => formula('2x'), /\* for multiply/)
  fails(() => formula('foo(2)'), /no function "foo"/)
  fails(() => formula('constructor(1)'), /no function/)
  fails(() => formula('(1+2'), /never closed/)
  fails(() => formula('a.b'), /isn't expected/)
  fails(() => formula('"x"'), /isn't allowed/)
  fails(() => formula('('.repeat(300) + '1'), /too deeply/)
  expect(Number.isNaN(formula('toString').run({}))).toBe(true)
})
test('numbers read and write as people do', () => {
  close(number('4.7k')!, 4700)
  close(number('10u')!, 1e-5)
  close(number('3/4')!, 0.75)
  close(number('1,000')!, 1000)
  expect(number('ten')).toBe(null)
  expect(metric(0.0047, 'F')).toBe('4.7 mF')
  expect(metric(0.9, 'A')).toBe('900 mA')
  expect(tidy(0.1 + 0.2)).toBe('0.3')
})
test('circuits: series, parallel, bridge and two batteries', () => {
  const series = [P('battery', 'a', 'b', 12), P('resistor', 'a', 'c', 2), P('resistor', 'c', 'b', 4)]
  close(at(series, 1).A, 2)
  close(at(series, 2).V, 8)
  const parallel = [P('battery', 'a', 'b', 12), P('resistor', 'a', 'b', 6), P('wire', 'a', 'c'), P('resistor', 'c', 'd', 3), P('wire', 'd', 'b')]
  close(Math.abs(at(parallel, 0).A), 6)
  close(at(parallel, 3).A, 4)
  // Bridge, from the two node equations: 1.7 L - 0.2 R = 10 and S R - 0.2 L = 10/3, where S = 1/3 + 1/4 + 1/5.
  const bridge = [P('battery', 't', 'g', 10), P('resistor', 't', 'l', 1), P('resistor', 'l', 'g', 2), P('resistor', 't', 'r', 3), P('resistor', 'r', 'g', 4), P('resistor', 'l', 'r', 5)]
  const S = 1 / 3 + 1 / 4 + 1 / 5
  close(at(bridge, 2).V, (10 + (0.2 * (10 / 3)) / S) / (1.7 - 0.04 / S))
  // 10 V through 2 ohms and 4 V through 1 ohm, sharing 3 ohms: V = (10/2 + 4/1) / (1/2 + 1 + 1/3).
  const two = [P('battery', 'a', 'g', 10), P('resistor', 'a', 'x', 2), P('battery', 'b', 'g', 4), P('resistor', 'b', 'x', 1), P('resistor', 'x', 'g', 3)]
  close(at(two, 4).V, 9 / (11 / 6))
})
test('circuits: meters, switches, shorts and loose ends', () => {
  const c = (closed: number) => [P('battery', 'a', 'b', 9), P('switch', 'a', 'c', closed), P('ammeter', 'c', 'd'), P('bulb', 'd', 'b', 9), P('voltmeter', 'd', 'b')]
  close(at(c(1), 2).A, 1)
  close(at(c(1), 4).V, 9)
  close(at(c(0), 3).A, 0)
  expect(circuits.run([P('battery', 'a', 'b', 9), P('wire', 'a', 'b')]).warnings[0]).toMatch(/Short circuit/)
  expect(circuits.run([P('battery', 'a', 'b', 9), P('resistor', 'a', 'c', 9)]).warnings.join()).toMatch(/joined to nothing/)
  expect(circuits.run([P('resistor', 'a', 'b', 0)]).warnings[0]).toMatch(/above 0/)
})
test('circuits: RC, LR and LC change over time as theory says', () => {
  const when = (s: State[], t: number) => s.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a))
  const rc = run([P('battery', 'a', 'b', 10), P('resistor', 'a', 'c', 1000), P('capacitor', 'c', 'b', 1e-3)], 5)
  close(when(rc, 1).volts[2]!, 10 * (1 - Math.exp(-1)), 0.02)
  close(rc[0]!.amps[1]!, 0.01, 0.02)
  const lr = run([P('battery', 'a', 'b', 10), P('resistor', 'a', 'c', 5), P('inductor', 'c', 'b', 10)], 10)
  close(when(lr, 2).amps[2]!, 2 * (1 - Math.exp(-1)), 0.02)
  const T = 2 * Math.PI * Math.sqrt(0.01 * 0.01)
  const lc = run([P('capacitor', 'a', 'b', 0.01, 5), P('inductor', 'a', 'b', 0.01)], T)
  close(when(lc, T / 2).volts[0]!, -5, 0.02)
  close(lc.at(-1)!.volts[0]!, 5, 0.02)
  close(Math.max(...lc.map(m => Math.abs(m.amps[1]!))), 5, 0.02)
})
test('circuits: different correct layouts pass, near misses fail with a reason', () => {
  const battery = P('battery', 'a', 'b', 9)
  const goal = circuits.shape([battery, P('bulb', 'a', 'b'), P('bulb', 'a', 'b')])
  const roundabout = circuits.shape([P('wire', '1', '2'), P('bulb', '2', '3', 5), P('wire', '3', '4'), P('battery', '4', '1', 9), P('wire', '2', '5'), P('bulb', '5', '6', 5), P('wire', '6', '3')])
  const series = circuits.shape([battery, P('bulb', 'b', 'c', 5), P('bulb', 'c', 'a', 5)])
  expect(same(goal, roundabout, true)).toBe(true)
  expect(same(goal, series, true)).toBe(false)
  expect(difference(goal, series)).toMatch(/connecting differently/)
  expect(difference(goal, circuits.shape([battery, P('bulb', 'a', 'b', 5)]))).toMatch(/1 more "bulb"/)
  const order = (x: string, y: string) => circuits.shape([battery, P(x, 'b', 'c', 1), P(y, 'c', 'a', 1)])
  expect(same(order('bulb', 'resistor'), order('resistor', 'bulb'), true)).toBe(true)
  const pair = (turn: boolean) => circuits.shape([battery, turn ? P('battery', 'c', 'b', 9) : P('battery', 'b', 'c', 9), P('bulb', 'c', 'a', 1)])
  expect(same(pair(false), pair(true), true)).toBe(false)
  expect(difference(pair(false), pair(true), true)).toMatch(/wrong way round/)
})
test('broken drawings are refused with a reason', () => {
  const v = 'viewBox="0 0 10 10"'
  expect(drawing(`<svg ${v}><g><circle r="1"/></g></svg>`).w).toBe(10)
  fails(() => drawing('<svg><g/></svg>'), /viewBox/)
  fails(() => drawing(`<svg ${v}><g></svg>`), /closes|never/)
  fails(() => drawing(`<svg ${v}><text>a & b</text></svg>`), /&amp;/)
  fails(() => drawing(`<svg ${v}><script>1</script></svg>`), /scripts/)
  fails(() => drawing(`<svg ${v}><text>a < b</text></svg>`), /bare|broken/)
  const boxed = dress("<rect width='4' stroke='red' class='box blue'/>")
  expect(boxed).toContain('fill="#23344d"')
  expect(boxed.match(/stroke=/g)!.length).toBe(1)
  expect(boxed).not.toContain('class')
  fails(() => drawing(`<svg ${v}><rect class="shiny"/></svg>`), /no style called "shiny"/)
  drawing(chart({ label: 'x', min: 0, max: 10 }, { label: 'y & z', min: 0, max: 5 }, [{ label: 'a<b', points: [[0, 1], [5, NaN], [10, 4]] }]))
})
