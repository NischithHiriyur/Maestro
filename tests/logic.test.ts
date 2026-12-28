import { expect, test } from 'claude-code/testing'

import { BOARDS } from '../hooks/boards/index'
import { formula, metric, number, tidy } from '../hooks/formula'
import { circuits, solve } from '../hooks/kits/circuits'
import type { State } from '../hooks/kits/circuits'
import type { Joined } from '../hooks/kits/index'
import { difference, same } from '../hooks/match'
import { onlyNew } from '../hooks/once'
import { chart, drawing, dress, fill } from '../hooks/svg'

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
test('tiny values are kept, and specks left by ordinary sums are not', () => {
  const E = formula('6.626e-34*3e8/(L*1e-9)').run({ L: 500 })
  expect(tidy(E)).toBe('3.98e-19')
  expect(tidy(6.626e-34)).toBe('6.63e-34')
  for (const f of ['0.1+0.2-0.3', '1-0.9-0.1', '10.1-10-0.1', '0.1-10.1+10', 'sin(pi)', 'cos(pi/2)', '5*tan(pi)', 'sqrt(2)^2-2', '(0.1+0.2-0.3)*1e20']) expect(`${f} = ${tidy(formula(f).run({}))}`).toBe(`${f} = 0`)
  // The rounding of one formula can turn up in the next.
  expect(formula('net-fee').run({ net: formula('total-base').run({ total: 10.1, base: 10 }), fee: 0.1 })).toBe(0)
  expect(tidy(formula('a-b').run({ a: 3e-34, b: 1e-34 }))).toBe('2.00e-34')
  expect(tidy(0.0004, 2)).toBe('0.0004')
  expect(tidy(0.2, 0)).toBe('0')
  expect(metric(4.7e-11, 'F')).toBe('47 pF')
  expect(metric(0, 'A')).toBe('0 A')
})
test('whole and exact numbers are not rounded, and long ones stay readable', () => {
  expect([1048576, 2 ** 24, 298.15, 1 / 3, 1234567.8, 6.022e23, -3].map(n => tidy(n)).join(' ')).toBe('1048576 16777216 298.15 0.3333 1234568 6.02e+23 -3')
  expect(metric(1234, 'Ω')).toBe('1.234 kΩ')
  expect(metric(9 / 7, 'A')).toBe('1.29 A')
})
test('typed numbers: metres are not thousandths, and a comma for a decimal point is refused', () => {
  expect(['5 m', '4.7k', '3 M'].map(s => number(s, false))).toEqual([null, null, null])
  expect(['1,5', '1,50', '0,500', '1,000,5', '1.2.3', '3/0'].map(s => number(s))).toEqual([null, null, null, null, null, null])
  expect(['1,000', '1,234,567.5', '1,00,000', '−2.5', '1e-3', '.5'].map(s => number(s, false))).toEqual([1000, 1234567.5, 100000, -2.5, 0.001, 0.5])
  close(number('47p')! * 1e12, 47)
})
test('fact and choose are for whole numbers', () => {
  expect(formula('choose(10,k)').run({ k: 2.875 })).toBe(NaN)
  expect(formula('choose(n,2)').run({ n: 4.5 })).toBe(NaN)
  expect(formula('fact(n)').run({ n: 0.1 * 30 })).toBe(6)
  const f = { label: 'Ways', formula: 'choose(4,x)', checks: [[1, 4], [2, 6]] }
  const spec = BOARDS.graph!.check({ x: { label: 'k', min: 0, max: 4 }, y: { label: 'Ways', min: 0, max: 8 }, series: [f], alt: 'x' })
  expect(spec.series[0].points).toEqual([[0, 1], [1, 4], [2, 6], [3, 4], [4, 1]])
})
test('values in a drawing: words say what they are, places stay plain numbers', () => {
  expect(fill('<text x="{{E}}" y="{{1/0:1}}">{{E}} J, {{ln(0-1)}}, {{E:2}}, {{if(1<2, 7.125, 0):1}}</text>', { E: 3.98e-19 })).toBe('<text x="0" y="0">3.98e-19 J, undefined, 3.98e-19, 7.1</text>')
})

const ctl = (name: string, min: number, max: number, value: number, step?: number) => ({ name, min, max, value, ...(step && { step }) })
const model = (b: Record<string, unknown>) => BOARDS.model!.check({ alt: 'x', ...b })
/** What the model board shows once answered, with its buttons and boxes left out. */
const shown = (spec: unknown, values?: Record<string, number>, t = 0): string => {
  const ui = new Proxy({}, { get: (_, k) => String(k) }) as never
  const work = BOARDS.model!.start(spec)
  const seen: unknown[] = []
  const tree = BOARDS.model!.view(spec, { ...work, values: { ...work.values, ...values }, t }, { ui, open: true, answers: false, set: async () => undefined, typed: key => ({ key, onInput: () => undefined, onSubmit: () => undefined }) })
  seen.push(tree)
  return JSON.stringify(seen)
}
test('a model with tiny values is checked as strictly as any other', () => {
  const photon = (E: string, want: number) => () => model({ controls: [ctl('L', 100, 900, 500)], formulas: { E }, outputs: [{ name: 'E' }], checks: [{ expect: { E: want } }] })
  photon('6.626e-34*3e8/(L*1e-9)', 3.98e-19)()
  fails(photon('L*0', 3.98e-19), /gives E = 0, but you expected 3.98e-19/)
  fails(photon('6.626e-34*3e8/(L*1e-9)', 0), /gives E = 3.98e-19, but you expected 0/)
})
test('every output and plot line of a model has to be checked', () => {
  const b = { controls: [ctl('p', 0, 9, 5)], formulas: { q: '2*p', r: '999' }, outputs: [{ name: 'q' }] }
  fails(() => model({ ...b, checks: [{ expect: { p: 5 } }] }), /only expects a control/)
  fails(() => model({ ...b, outputs: [{ name: 'q' }, { name: 'r' }], checks: [{ expect: { q: 10 } }] }), /No check tests "r"/)
  fails(() => model({ ...b, plot: { x: 'p', lines: ['r'] }, checks: [{ expect: { q: 10 } }] }), /No check tests "r"/)
  model({ ...b, checks: [{ expect: { q: 10 } }] })
  const grow = { controls: [], over_time: { until: 100, start: { N: '1' }, rates: { N: '0.5*N' } }, outputs: [{ name: 'N' }] }
  fails(() => model({ ...grow, checks: [{ t: 0, expect: { N: 1 } }] }), /after time 0/)
  fails(() => model({ ...grow, checks: [{ t: 101, expect: { N: 1 } }] }), /from 0 to 100/)
  // Between two of the moments that are kept: e^0.5.
  model({ ...grow, checks: [{ t: 1, expect: { N: 1.6487 } }] })
})
test('a graph drawn from a formula has to be checked', () => {
  const g = (s: object) => () => BOARDS.graph!.check({ x: { label: 'x', min: 0, max: 24 }, y: { label: 'y', min: 0, max: 100 }, series: [{ label: 'Memory', formula: '100*exp(-x/10)', ...s }], alt: 'x' })
  fails(g({}), /needs "checks"/)
  fails(g({ checks: [[10, 50]] }), /gives 36.79 at x = 10, but you expected 50/)
  g({ checks: [[10, 36.8]] })()
})
test('a model over time holds up at both ends of a control', () => {
  // Cooling: T = 20 + 70 e^(-kt).
  const cooling = (max: number) => model({ controls: [ctl('k', 0.001, max, 0.5)], over_time: { until: 365, unit: 'min', start: { T: '90' }, rates: { T: '-k*(T-20)' } }, outputs: [{ name: 'T' }],
    plot: { x: 'k', lines: ['T'] }, checks: [{ expect: { T: 20 } }, { set: { k: 5 }, expect: { T: 20 } }, { set: { k: 5 }, t: 0.2, expect: { T: 45.75 } }, { set: { k: 0.001 }, t: 100, expect: { T: 83.34 } }] })
  const cool = shown(cooling(5), { k: 5 }, 365)
  expect(cool).toContain('"20"')
  expect(cool).not.toContain('worked out')
  expect(shown(cooling(5000), { k: 5 }, 365)).toContain('has a gap')
})
test('a model over time stops where it runs away, and ends where it should', () => {
  // x' = x^2 from 1 is 1/(1-t): it runs away at t = 1.
  const away = model({ controls: [], over_time: { until: 2, start: { x: '1' }, rates: { x: 'x^2' } }, outputs: [{ name: 'x' }], checks: [{ t: 0.5, expect: { x: 2 } }] })
  expect(shown(away, {}, 0.5)).not.toContain('worked out')
  expect(shown(away, {}, 1.5)).toContain('worked out')
  // A tank that empties at a steady rate ends at exactly 0, and a swing passes through 0.
  const tank = model({ controls: [], over_time: { until: 10, start: { V: '10' }, rates: { V: '-1' } }, outputs: [{ name: 'V' }], checks: [{ expect: { V: 0 } }, { t: 3.3, expect: { V: 6.7 } }] })
  expect(shown(tank, {}, 10)).toContain('"0"')
  model({ controls: [], over_time: { until: 10, start: { x: '1', v: '0' }, rates: { x: 'v', v: '-x' } }, outputs: [{ name: 'x' }], checks: [{ t: 1.5708, expect: { x: 0 } }, { t: 3.14159, expect: { x: -1 } }] })
  // A tap that is on for half of each minute: 30 litres in 60 minutes.
  model({ controls: [], over_time: { until: 60, start: { V: '0' }, rates: { V: 'if(mod(t,1)<0.5,1,0)' } }, outputs: [{ name: 'V' }], checks: [{ expect: { V: 30 } }] })
})
test('settings are shown as given, and whole-number models are plotted at whole numbers', () => {
  const m = model({ controls: [ctl('T', 0, 1000, 298.1534), ctl('N', 1, 2e6, 1048577)], formulas: { K: 'T/3' }, outputs: [{ name: 'K' }], checks: [{ set: { T: 300 }, expect: { K: 100 } }] })
  for (const s of ['"298.1534"', '"1048577"', '"99.38"']) expect(shown(m)).toContain(s)
  const ways = (step?: number) => shown(model({ controls: [ctl('k', 0, 4, 2, step)], formulas: { w: 'choose(4,k)' }, outputs: [{ name: 'w' }], plot: { x: 'k', lines: ['w'] }, checks: [{ expect: { w: 6 } }] }))
  // Five dots, and one more for the setting.
  for (const step of [1, undefined]) expect(ways(step).match(/<circle/g)!.length).toBe(6)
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
test('circuits: a store starts where it was, and every later moment is right, however long the watch', () => {
  // 10 V, 1 kΩ and 1 mF: V = 10(1 - e^-t). 10 V, 5 Ω and 10 H: I = 2(1 - e^(-t/2)).
  const rc = (start?: number) => [P('battery', 'a', 'b', 10), P('resistor', 'a', 'c', 1000), P('capacitor', 'c', 'b', 1e-3, start)]
  const lr = [P('battery', 'a', 'b', 10), P('resistor', 'a', 'c', 5), P('inductor', 'c', 'b', 10)]
  for (const until of [1e-4, 0.05, 5, 500, 1e5]) {
    for (const m of run(rc(), until)) close(m.volts[2]!, 10 * (1 - Math.exp(-m.t)), 1e-5)
    for (const m of run(rc(4), until)) close(m.volts[2]!, 10 - 6 * Math.exp(-m.t), 1e-5)
    for (const m of run(lr, until)) close(m.amps[2]!, 2 * (1 - Math.exp(-m.t / 2)), 1e-5)
  }
  expect(run(rc())[0]!.volts[2]).toBe(0)
  expect(run(rc(4))[0]!.volts[2]).toBe(4)
  close(run(rc(4))[0]!.amps[1]!, 0.006, 1e-6)
  close(run(lr)[0]!.volts[2]!, 10, 1e-6)
  // Two capacitors side by side add up, and two inductors in a row share the voltage.
  const both = run([P('battery', 'a', 'b', 10), P('resistor', 'a', 'c', 1000), P('capacitor', 'c', 'b', 5e-4), P('wire', 'c', 'd'), P('capacitor', 'd', 'b', 5e-4)], 5)
  for (const m of both) close(m.volts[2]!, 10 * (1 - Math.exp(-m.t)), 1e-4)
  const row = run([P('battery', 'a', 'b', 10), P('resistor', 'a', 'c', 5), P('inductor', 'c', 'd', 4), P('inductor', 'd', 'b', 6)], 10)
  for (const m of row) close(m.amps[2]!, 2 * (1 - Math.exp(-m.t / 2)), 1e-4)
  close(row[1]!.volts[3]! / row[1]!.volts[2]!, 1.5, 1e-3)
  const charging = (V: number) => () => BOARDS.build!.check({ kit: 'circuits', grid: [2, 2], edit: false, until: 5, alt: 'x', checks: [{ part: 'C1', value: V, unit: 'V' }], start: { links: [
    { type: 'battery', from: 'A1', to: 'A2', value: 10 }, { type: 'resistor', from: 'A1', to: 'B1', value: 1000 }, { type: 'capacitor', from: 'B1', to: 'B2', value: 0.001, start: V }, { type: 'wire', from: 'B2', to: 'A2' }] } })
  charging(0)()
  charging(4)()
})
test('circuits: a capacitor straight across a battery is full from the first moment shown', () => {
  const board = (value: number, unit: string) => () => BOARDS.build!.check({ kit: 'circuits', grid: [3, 2], edit: false, alt: 'x', checks: [{ part: 'B1', value, unit }], start: { links: [
    { type: 'battery', from: 'A1', to: 'A2', value: 9 }, { type: 'wire', from: 'A1', to: 'B1' }, { type: 'capacitor', from: 'B1', to: 'B2', value: 0.001 }, { type: 'wire', from: 'B1', to: 'C1' },
    { type: 'bulb', from: 'C1', to: 'C2', value: 10 }, { type: 'wire', from: 'C2', to: 'B2' }, { type: 'wire', from: 'B2', to: 'A2' }] } })
  board(9, 'V')()
  board(0.9, 'A')()
  fails(board(0, 'A'), /expected 0 A/)
})
test('a smooth curve is a line even when every point falls on a whole number, and a check of 0 is judged by what shows', () => {
  const curve = (raw: Record<string, unknown>, y: number[], checks: number[][], formula: string) => BOARDS.graph!.check({ x: { label: 'x', min: 0, max: raw.to }, y: { label: 'y', min: y[0], max: y[1] }, series: [{ label: 's', formula, checks }], alt: 'x' }) as { series: { dots: boolean }[] }
  expect(curve({ to: 200 }, [0, 100], [[0, 100], [50, 36.8]], '100*exp(-x/50)').series[0]!.dots).toBe(false)
  expect(curve({ to: 10 }, [0, 300], [[4, 210]], 'choose(10,x)').series[0]!.dots).toBe(true)
  fails(() => curve({ to: 24 }, [0, 1000], [[0, 0]], '100*2^x'), /expected 0/)
})
test('between whole numbers there is nothing to mark', () => {
  const m = model({ controls: [ctl('k', 0, 4, 2)], formulas: { w: 'choose(4,k)' }, outputs: [{ name: 'w' }], plot: { x: 'k', lines: ['w'] }, checks: [{ expect: { w: 6 } }] })
  for (const [k, circles] of [[2, 6], [2.2, 5]] as const) expect(shown(m, { k }).match(/<circle/g)!.length).toBe(circles)
})
test('a sudden stop leaves no gaps in a graph against a control', () => {
  const m = model({ controls: [ctl('mu', 0.3, 0.8, 0.5)], over_time: { until: 5, unit: 's', start: { v: '10' }, rates: { v: '-mu*9.8*sign(v)' } }, outputs: [{ name: 'v' }], plot: { x: 'mu', lines: ['v'] }, checks: [{ t: 1, expect: { v: 5.1 } }] })
  for (const t of [1, 2.5, 3.5, 5]) expect(`${t} ${shown(m, {}, t).includes('has a gap')}`).toBe(`${t} false`)
})
test('circuits: any part can be run by itself, and has a voltage and a current', () => {
  for (const [type, t] of Object.entries(circuits.types)) for (const value of type === 'switch' ? [0, 1] : [t.value]) {
    const { moments } = circuits.run([P(type, 'a', 'b', value)])
    expect(moments.length).toBeGreaterThan(0)
    for (const m of moments) expect(`${type} ${JSON.stringify(m.series)}`).toBe(`${type} [{"V":${type === 'battery' ? 9 : 0},"A":0}]`)
  }
  expect(number('4.7k')).toBe(4700)
})
test('circuits: brightness follows power', () => {
  // 9 V across 5 Ω is 16.2 W, and across 20 Ω is 4.05 W. In a row, 0.36 A gives them 0.648 W and 2.592 W.
  const [five, twenty] = [P('bulb', 'a', 'b', 5), P('bulb', 'a', 'b', 20)]
  const side = circuits.run([P('battery', 'a', 'b', 9), five, twenty]).moments[0]!.glow
  close(side[1]!, 16.2 / 17.2)
  close(side[2]!, 4.05 / 5.05)
  // Taking the other bulb away changes nothing for this one, and a stronger battery makes it brighter.
  close(circuits.run([P('battery', 'a', 'b', 9), twenty]).moments[0]!.glow[1]!, side[2]!)
  expect(circuits.run([P('battery', 'a', 'b', 18), twenty]).moments[0]!.glow[1]!).toBeGreaterThan(side[2]!)
  const row = circuits.run([P('battery', 'a', 'b', 9), P('bulb', 'a', 'c', 5), P('bulb', 'c', 'b', 20)]).moments[0]!.glow
  close(row[1]!, 0.648 / 1.648)
  close(row[2]!, 2.592 / 3.592)
})
test('circuits: a short is found from the wiring, and dead parts read 0', () => {
  const battery = P('battery', 'a', 'b', 9)
  const short = (...parts: Joined[]) => circuits.run([battery, ...parts]).warnings.join()
  expect(short(P('wire', 'a', 'b'), P('capacitor', 'a', 'c', 1e-3), P('bulb', 'c', 'b', 10))).toMatch(/Short circuit/)
  const long = Array.from({ length: 200 }, (_, i) => P('wire', i ? `p${i}` : 'a', i < 199 ? `p${i + 1}` : 'b'))
  expect(short(...long)).toMatch(/Short circuit/)
  expect(short(P('wire', 'a', 'c'), P('battery', 'c', 'b', 6))).toMatch(/Short circuit/)
  // Not shorts: equal batteries side by side, a large current through a real part, and a wire across one of two bulbs.
  expect(short(P('wire', 'a', 'c'), P('battery', 'c', 'b', 9), P('bulb', 'a', 'b', 9))).toBe('')
  expect(short(P('resistor', 'a', 'b', 1e-4))).toBe('')
  expect(short(P('capacitor', 'a', 'b', 1e-3))).toMatch(/into a capacitor/)
  const over = circuits.run([battery, P('bulb', 'a', 'c', 9), P('bulb', 'c', 'b', 9), P('wire', 'c', 'd'), P('wire', 'd', 'b')])
  expect(over.warnings.length).toBe(0)
  expect(over.moments[0]!.read.slice(1, 3)).toEqual(['9 V, 1 A', '0 V, 0 A'])
  const open = circuits.run([P('ammeter', 'c', 'd'), P('bulb', 'a', 'c', 10), battery, P('switch', 'd', 'b', 0), P('voltmeter', 'd', 'b')])
  expect(open.moments[0]!.read).toEqual(['0 A', '0 V, 0 A', '9 V, 0 A', '', '9 V'])
  // A balanced bridge has nothing through its middle, and a small real current isn't taken for nothing.
  const bridge = circuits.run([battery, P('resistor', 'a', 'x', 10), P('resistor', 'x', 'b', 20), P('resistor', 'a', 'y', 30), P('resistor', 'y', 'b', 60), P('ammeter', 'x', 'y'), P('resistor', 'a', 'b', 1e9)])
  expect([bridge.moments[0]!.read[5], bridge.moments[0]!.read[6]]).toEqual(['0 A', '9 V, 9 nA'])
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
  fails(() => drawing(`<svg ${v}><text>20&deg;C</text></svg>`), /themselves/)
  drawing(`<svg ${v}><text>20&#176;C &lt; 30°C &amp; up</text></svg>`)
  fails(() => drawing(`<svg ${v}><script>1</script></svg>`), /scripts/)
  fails(() => drawing(`<svg ${v}><text>a < b</text></svg>`), /bare|broken/)
  for (const [bad, why] of [
    ['<a href="https://x.com"><rect/></a>', /<a>/], ['<filter id="f"><feImage href="#a"/></filter>', /<feImage>/], ['<style>rect{}</style>', /<style>/], ['<image href="x.png"/>', /<image>/],
    ['<rect onclick="go()"/>', /onclick/], ['<rect width="1"onload=go() />', /onload/], ['<use href="https://x.com/a.svg#b"/>', /href="https/], ['<use xlink:href="//x.com/a"/>', /xlink:href/], ['<use href="other.svg#b"/>', /href="other/],
    ['<rect fill="url(https://x.com/a)"/>', /fill="url/], ['<rect style="fill:URL( \'x.svg#a\' )"/>', /style="fill/], ['<rect fill="url&#40;x.svg#a)"/>', /coded character/], ['<rect style="fill:u\\72l(x)"/>', /style=/],
    ['<use href="#a"><animate attributeName="href" to="#b"/></use>', /attributeName/], ['<SCRIPT>1</SCRIPT>', /<SCRIPT>/],
  ] as [string, RegExp][]) fails(() => drawing(`<svg ${v}>${bad}</svg>`), why)
  drawing(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${v}><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient><clipPath id="c"><rect width="4"/></clipPath>
    <marker id="m"><path d="M0 0L1 1"/></marker><symbol id="s"><circle r="1"/></symbol></defs><rect fill="url(#g)" clip-path="url('#c')" style="mask:url(&quot;#c&quot;)"/><path marker-end="url(#m)" d="M0 0" class="arrow blue"/>
    <use href="#s"/><use xlink:href='#s'/><text aria-label="on/off">ratio 1:2 http://x.com</text><circle r="1"><animate attributeName="r" values="1;2" dur="1s"/></circle></svg>`)
  const boxed = dress("<rect width='4' stroke='red' class='box blue'/>")
  expect(boxed).toContain('fill="#23344d"')
  expect(boxed.match(/stroke=/g)!.length).toBe(1)
  expect(boxed).not.toContain('class')
  fails(() => drawing(`<svg ${v}><rect class="shiny"/></svg>`), /no style called "shiny"/)
  drawing(chart({ label: 'x', min: 0, max: 10 }, { label: 'y & z', min: 0, max: 5 }, [{ label: 'a<b', points: [[0, 1], [5, NaN], [10, 4]] }]))
})

const PLAN = 'Lesson plan: 1. Name the keys (you are here) 2. Play a scale 3. Build a chord Follow it, and change it when their answers show you should.'
const REPORT = '<material>\nCovers scales (p. 3)\n</material>'
const LIMITS = 'Help allowed: a nudge\nStill open: "White keys", 1 miss.\nWrong belief to watch for: C is black\nOne question per message.'
const noteOf = (plan: string, ideas: string[], report = '') => ['Goal: play', plan, report, ideas.length ? `Ideas so far:\n${ideas.map(i => `- ${i}`).join('\n')}` : '', LIMITS].filter(Boolean).join('\n')

test('a note gives reports, the plan and ideas once, and always the limits', () => {
  const first = noteOf(PLAN, ['White keys are named A to G (new)', 'A sharp (♯) raises a note (learning)'], REPORT)
  expect(onlyNew(first, '')).toBe(first)
  const again = onlyNew(first, first)
  expect(again).toContain(LIMITS)
  expect(again).not.toContain('Covers scales')
  expect(again).not.toContain('Build a chord')
  expect(again).not.toContain('White keys are named')
  expect(again).toContain('They are on step 1. Name the keys.')
  expect(again).toContain('Ideas so far: 2 as last listed')
  // A third note, after two: what the second left out still counts as given.
  expect(onlyNew(first, `${first}\n${again}`)).toBe(again)
})

test('a note gives whatever changed', () => {
  const said = noteOf(PLAN, ['One (new)', 'Two (new)'], REPORT)
  const moved = PLAN.replace(' (you are here)', '').replace('scale', 'scale (you are here)')
  const next = onlyNew(noteOf(moved, ['One (learning)', 'Two (new)', 'Three (new)'], REPORT.replace('p. 3', 'p. 4')), said)
  expect(next).toContain('They are on step 2. Play a scale.')
  expect(next).toContain('p. 4')
  expect(next).toContain('1 as last listed in your earlier notes, and these, new or changed since:\n- One (learning)\n- Three (new)\nHelp allowed')
  // Changed and changed back: the newest mention counts.
  expect(onlyNew(noteOf(PLAN, ['One (new)', 'Two (new)']), `${said}\n${next}`)).toContain('- One (new)')
  const other = PLAN.replace('chord', 'song')
  expect(onlyNew(noteOf(PLAN, []), `${said}\n${noteOf(other, [])}`)).toContain('Build a chord')
  // Reworded or taken back: only a full list corrects what they were told, and only once.
  const fixed = noteOf('', ['Two (new)', 'Won (new)'])
  const [had, corrected] = [noteOf('', ['One (new)', 'Two (new)']), 'Ideas so far:\n- Two (new)\n- Won (new)\nHelp']
  expect(onlyNew(fixed, had)).toContain(corrected)
  expect(onlyNew(fixed, `${had}\n${onlyNew(fixed, had)}`)).toContain('Ideas so far: 2 as last listed')
  // An idea whose words begin another's isn't taken for it.
  expect(onlyNew(noteOf('', ['Keys (new)']), noteOf('', ['Keys (black) are raised (new)']))).toContain('- Keys (new)')
})
