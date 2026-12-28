// Works out formulas such as "rate * sqrt(x) + 2". It reads maths only: there is no way to run code from here.
export type Vars = Record<string, number>
export type Formula = { text: string; names: string[]; run: (vars: Vars) => number }
type Node = (v: Vars) => number

/** Sums leave specks such as 5.6e-17 where the answer is 0. A speck is judged beside the numbers it came from, so real tiny values stay. */
export const clean = (n: number, size: number) => (Math.abs(n) < 1e-14 * Math.abs(size) ? 0 : n)
/** The whole number this is meant to be; NaN when it isn't one. */
const whole = (n: number) => (Math.abs(n - Math.round(n)) < 1e-9 ? Math.round(n) : NaN)
const factorial = (x: number) => {
  const n = whole(x)
  if (!(n >= 0)) return NaN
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
const choose = (a: number, b: number) => {
  const [n, k] = [whole(a), whole(b)]
  if (Number.isNaN(n + k)) return NaN
  if (k < 0 || k > n || k > 10000) return k > 10000 ? NaN : 0
  let out = 1
  for (let i = 1; i <= k; i++) out = (out * (n - k + i)) / i
  return out
}
/** Each function and how many inputs it takes: fewest, most. */
const FUNCTIONS: Record<string, [number, number, (...a: number[]) => number]> = {
  sin: [1, 1, x => clean(Math.sin(x), x)], cos: [1, 1, x => clean(Math.cos(x), x)], tan: [1, 1, x => clean(Math.tan(x), x)],
  asin: [1, 1, Math.asin], acos: [1, 1, Math.acos], atan: [1, 1, Math.atan], atan2: [2, 2, Math.atan2],
  sinh: [1, 1, Math.sinh], cosh: [1, 1, Math.cosh], tanh: [1, 1, Math.tanh],
  exp: [1, 1, Math.exp], ln: [1, 1, Math.log], log: [1, 1, Math.log10], log2: [1, 1, Math.log2],
  sqrt: [1, 1, Math.sqrt], cbrt: [1, 1, Math.cbrt], abs: [1, 1, Math.abs], sign: [1, 1, Math.sign],
  floor: [1, 1, Math.floor], ceil: [1, 1, Math.ceil], round: [1, 1, Math.round],
  min: [1, 20, Math.min], max: [1, 20, Math.max], mod: [2, 2, (a, b) => clean(a - b * Math.floor(a / b), a)],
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
    const fixed = has(CONSTANTS, t) ? CONSTANTS[t]! : NaN
    // Checking the type is much quicker than looking up who owns the name, and models run this many thousands of times.
    return v => (typeof v[t] === 'number' ? v[t]! : fixed)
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
      else if (take('%')) { const b = unary(); left = v => { const x = a(v); return clean(x % b(v), x) } }
      else return left
    }
  }
  const sum = (): Node => {
    const first = product()
    const signs: number[] = []
    const rest: Node[] = []
    for (;;) {
      if (take('+')) signs.push(1)
      else if (take('-')) signs.push(-1)
      else break
      rest.push(product())
    }
    if (!rest.length) return first
    // A speck is judged against the largest number in the whole sum, as that is what was rounded.
    return v => {
      let total = first(v)
      let most = Math.abs(total)
      for (let i = 0; i < rest.length; i++) {
        const x = signs[i]! * rest[i]!(v)
        most = Math.max(most, Math.abs(x))
        total = clean(total + x, most)
      }
      return total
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

/** The whole numbers in a range, or evenly spread ones if there are more than `most`. */
export const wholeNumbers = (min: number, max: number, most = 200): number[] => {
  const first = Math.ceil(min)
  const every = Math.max(1, Math.ceil((max - first) / most))
  const out = Array.from({ length: Math.max(0, Math.floor((max - first) / every) + 1) }, (_, i) => first + i * every)
  return out.length && out.at(-1)! < Math.floor(max) ? [...out, Math.floor(max)] : out
}
/** Does a line have values at whole numbers only, as fact and choose do? Points at whole numbers alone can't tell. */
export const onlyWhole = (points: [number, number][]) => points.some(([x]) => !Number.isInteger(x)) && points.every(([x, y]) => Number.isInteger(x) || !Number.isFinite(y))

const SCALE: Vars = { G: 1e9, M: 1e6, k: 1e3, K: 1e3, m: 1e-3, u: 1e-6, U: 1e-6, 'µ': 1e-6, 'μ': 1e-6, n: 1e-9, N: 1e-9, p: 1e-12 }
/**
 * Reads "10", "1,000" or "3/4" as a number; null when it isn't one. Circuit values may end in a prefix, such as "4.7k".
 * Elsewhere that must be refused: "5 m" means metres. So must "1,5", which is one and a half in much of the world.
 */
export function number(text: string, prefixes = true): number | null {
  const m = /^([-+]?(?:[1-9]\d{0,2}(?:,\d{2,3})*,\d{3}(?:\.\d*)?|\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*(?:\/\s*(\d+\.?\d*|\.\d+)|([GMkKmuUµμnNp]))?$/.exec(text.trim().replace(/−/g, '-'))
  if (!m || (m[3] && !prefixes)) return null
  const n = (Number(m[1]!.replace(/,/g, '')) / (m[2] ? Number(m[2]) : 1)) * (m[3] ? SCALE[m[3]]! : 1)
  return Number.isFinite(n) ? n : null
}

/** Exact when six digits are enough to be exact, otherwise rounded. */
const rounded = (n: number, digits: number) => {
  const six = Number(n.toPrecision(6))
  return Math.abs(n - six) <= 1e-12 * Math.abs(n) ? six : Number(n.toPrecision(digits))
}

/** A worked-out number as a person would write it. Show a number that was given with String, which rounds nothing. */
export function tidy(n: number, digits?: number): string {
  if (!Number.isFinite(n)) return 'undefined'
  const a = Math.abs(n)
  // With no decimals it's a count, so a small part of one is 0. Otherwise a tiny value isn't passed off as 0.00.
  if (digits !== undefined && (!digits || !n || a >= 0.5 * 10 ** -digits)) return (a < 0.5 * 10 ** -digits ? 0 : n).toFixed(digits)
  const near = Math.round(n)
  if (a < 1e15 && Math.abs(n - near) <= 1e-12 * a) return String(near || 0)
  if (a >= 1e7 || a < 1e-4) return n.toExponential(2)
  return String(a >= 1e5 ? near : rounded(n, a >= 1000 ? 6 : 4))
}

const PREFIXES = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']] as const
/** With a metric prefix: 0.0047 and "F" give "4.7 mF". */
export function metric(n: number, unit: string): string {
  if (!Number.isFinite(n)) return `? ${unit}`
  if (!n) return `0 ${unit}`
  const [k, p] = PREFIXES.find(([s]) => Math.abs(n) >= s * 0.9995) ?? PREFIXES[7]
  return `${rounded(n / k, 3)} ${p}${unit}`
}
