// Works out formulas such as "rate * sqrt(x) + 2". It reads maths only: there is no way to run code from here.
export type Vars = Record<string, number>
export type Formula = { text: string; names: string[]; run: (vars: Vars) => number }
type Node = (v: Vars) => number

const factorial = (n: number) => {
  if (n < 0 || !Number.isInteger(n)) return NaN
  let out = 1
  for (let i = 2; i <= n && out < Infinity; i++) out *= i
  return out
}
const normcdf = (z: number) => {
  if (Number.isNaN(z)) return NaN
  if (z > 8) return 1
  if (z < -8) return 0
  const n = 400
  const h = z / n
  let sum = 1 + Math.exp((-z * z) / 2)
  for (let i = 1; i < n; i++) sum += (i % 2 ? 4 : 2) * Math.exp((-(i * h) * (i * h)) / 2)
  return 0.5 + (sum * h) / 3 / Math.sqrt(2 * Math.PI)
}
const choose = (n: number, k: number) => {
  if (k < 0 || k > n || k > 10000) return k > 10000 ? NaN : 0
  let out = 1
  for (let i = 1; i <= k; i++) out = (out * (n - k + i)) / i
  return out
}
/** Each function and how many inputs it takes: fewest, most. */
const FUNCTIONS: Record<string, [number, number, (...a: number[]) => number]> = {
  sin: [1, 1, Math.sin], cos: [1, 1, Math.cos], tan: [1, 1, Math.tan],
  asin: [1, 1, Math.asin], acos: [1, 1, Math.acos], atan: [1, 1, Math.atan], atan2: [2, 2, Math.atan2],
  sinh: [1, 1, Math.sinh], cosh: [1, 1, Math.cosh], tanh: [1, 1, Math.tanh],
  exp: [1, 1, Math.exp], ln: [1, 1, Math.log], log: [1, 1, Math.log10], log2: [1, 1, Math.log2],
  sqrt: [1, 1, Math.sqrt], cbrt: [1, 1, Math.cbrt], abs: [1, 1, Math.abs], sign: [1, 1, Math.sign],
  floor: [1, 1, Math.floor], ceil: [1, 1, Math.ceil], round: [1, 1, Math.round],
  min: [1, 20, Math.min], max: [1, 20, Math.max], mod: [2, 2, (a, b) => a - b * Math.floor(a / b)],
  clamp: [3, 3, (x, a, b) => Math.min(b, Math.max(a, x))], if: [3, 3, (c, a, b) => (c ? a : b)],
  fact: [1, 1, factorial], choose: [2, 2, choose],
  normcdf: [1, 1, normcdf], normpdf: [1, 1, z => Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)],
}
const CONSTANTS: Vars = { pi: Math.PI, e: Math.E }
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)
const COMPARE = ['<', '>', '<=', '>=', '==', '!=']

export function formula(text: string): Formula {
  if (typeof text !== 'string' || !text.trim()) throw new Error('A formula is empty.')
  if (text.length > 500) throw new Error('A formula is longer than 500 characters. Split it up.')
  const bad = (why: string): never => {
    throw new Error(`Formula "${text}": ${why}`)
  }
  const tokens = text.match(/\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|<=|>=|==|!=|\S/g) ?? []
  const names = new Set<string>()
  let at = 0
  let depth = 0
  const take = (t: string) => (tokens[at] === t ? (at++, true) : false)
  const deeper = (fn: () => Node): Node => {
    if (++depth > 60) bad('it is nested too deeply.')
    const out = fn()
    depth--
    return out
  }

  const atom = (): Node => {
    const t = tokens[at++]
    if (t === undefined) return bad('it ends too soon.')
    if (/^\.?\d/.test(t)) {
      const n = Number(t)
      return () => n
    }
    if (t === '(') {
      const inside = deeper(compare)
      return take(')') ? inside : bad('a bracket is never closed.')
    }
    if (!/^[A-Za-z_]/.test(t)) return bad(`"${t}" isn't allowed there.`)
    if (take('(')) {
      if (!has(FUNCTIONS, t)) bad(`there's no function "${t}". Use: ${Object.keys(FUNCTIONS).join(', ')}.`)
      const [least, most, fn] = FUNCTIONS[t]!
      const args = [deeper(compare)]
      while (take(',')) args.push(deeper(compare))
      if (!take(')')) bad(`"${t}(" is never closed.`)
      if (args.length < least || args.length > most) bad(`${t} takes ${least === most ? least : `${least} to ${most}`} inputs.`)
      return v => fn(...args.map(a => a(v)))
    }
    if (!has(CONSTANTS, t)) names.add(t)
    return v => (has(v, t) ? v[t]! : has(CONSTANTS, t) ? CONSTANTS[t]! : NaN)
  }
  const power = (): Node => {
    const base = atom()
    if (!take('^')) return base
    const up = deeper(unary)
    return v => Math.pow(base(v), up(v))
  }
  const unary = (): Node => {
    if (take('-')) {
      const x = deeper(unary)
      return v => -x(v)
    }
    return take('+') ? deeper(unary) : power()
  }
  const product = (): Node => {
    let left = unary()
    for (;;) {
      const a = left
      if (take('*')) { const b = unary(); left = v => a(v) * b(v) }
      else if (take('/')) { const b = unary(); left = v => a(v) / b(v) }
      else if (take('%')) { const b = unary(); left = v => a(v) % b(v) }
      else return left
    }
  }
  const sum = (): Node => {
    let left = product()
    for (;;) {
      const a = left
      if (take('+')) { const b = product(); left = v => a(v) + b(v) }
      else if (take('-')) { const b = product(); left = v => a(v) - b(v) }
      else return left
    }
  }
  function compare(): Node {
    const a = sum()
    const op = tokens[at]
    if (!op || !COMPARE.includes(op)) return a
    at++
    const b = sum()
    return v => {
      const x = a(v)
      const y = b(v)
      return +(op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : op === '>=' ? x >= y : op === '==' ? x === y : x !== y)
    }
  }
  const run = compare()
  if (at < tokens.length) bad(`"${tokens[at]}" isn't expected there. Write * for multiply.`)
  return { text, names: [...names], run }
}

/** Reads "4.7k", "10u", "1,000" or "3/4" as a number; null when it isn't one. */
export function number(text: string): number | null {
  const m = /^([-+]?[\d.,]+(?:e[-+]?\d+)?)\s*(?:\/\s*([\d.]+)|([GMkKmuUµnN]))?$/.exec(text.trim().replace('−', '-'))
  if (!m) return null
  const scale: Vars = { G: 1e9, M: 1e6, k: 1e3, K: 1e3, m: 1e-3, u: 1e-6, U: 1e-6, 'µ': 1e-6, n: 1e-9, N: 1e-9 }
  const n = (Number(m[1]!.replace(/,/g, '')) / (m[2] ? Number(m[2]) : 1)) * (m[3] ? scale[m[3]]! : 1)
  return Number.isFinite(n) ? n : null
}

/** A number as a person would write it. */
export function tidy(n: number, digits?: number): string {
  if (!Number.isFinite(n)) return 'undefined'
  if (digits !== undefined) return (Math.abs(n) < 0.5 * 10 ** -digits ? 0 : n).toFixed(digits)
  const a = Math.abs(n)
  if (a < 1e-12) return '0'
  if (a >= 1e7 || a < 1e-4) return n.toExponential(2)
  return String(Number(n.toPrecision(a >= 1000 ? 6 : 4)))
}

const PREFIXES = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']] as const
/** With a metric prefix: 0.0047 and "F" give "4.7 mF". */
export function metric(n: number, unit: string): string {
  if (!Number.isFinite(n)) return `? ${unit}`
  if (Math.abs(n) < 1e-10) return `0 ${unit}`
  const [k, p] = PREFIXES.find(([s]) => Math.abs(n) >= s * 0.9995) ?? PREFIXES[7]
  return `${Number((n / k).toPrecision(3))} ${p}${unit}`
}
