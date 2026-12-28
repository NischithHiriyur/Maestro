// Drawing helpers. Every picture sits on its own dark card, in the style the user picked, whatever the app's theme.
import { formula, tidy } from './formula'
import type { Vars } from './formula'

const WIDTH = 560
export const PAPER = '#262624'
export const INK = '#f5f4ef'
export const FAINT = '#a3a19a'
const GRID = '#383835'
export const EDGE = '#4a4a46'
const LEVEL = '#e0625a'
/** For graphs. Checked for colour blindness in this order, so keep the order. */
export const COLORS = ['#4f8bdc', '#c9643e', '#1fa287', '#b98a1a', '#d0588a', '#5f9e3a']
export const GUESS = '#d6336c'

const ENTITY: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
export const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => ENTITY[c]!)
const r = (n: number) => (Number.isFinite(n) ? Number(n.toFixed(2)) : 0)

/** The colours a drawing can name: a deep fill, the colour itself, and one light enough for words. */
const HUES: Record<string, [string, string, string]> = {
  blue: ['#23344d', '#4f8bdc', '#9cc2f5'], orange: ['#45291e', '#c9643e', '#eba184'], teal: ['#17392f', '#1fa287', '#7fd6c0'],
  amber: ['#3b3015', '#b98a1a', '#e3bf62'], pink: ['#452433', '#d0588a', '#f0a0c0'], green: ['#273a1c', '#5f9e3a', '#a5d585'],
  violet: ['#312a4d', '#8b74dd', '#bfb0f5'], red: ['#472423', '#d9544f', '#f2a09b'], grey: ['#33332f', '#8d8b84', '#cfcdc4'],
}
/** Ready-made styles, so that every drawing looks like part of one set. A drawing asks for them with class="box blue". */
const STYLES: Record<string, (hue: [string, string, string], name: string) => Record<string, string | number>> = {
  box: h => ({ fill: h[0], stroke: h[1], 'stroke-width': 1.5, rx: 10, filter: 'url(#shadow)' }),
  solid: h => ({ fill: h[1], rx: 8, filter: 'url(#shadow)' }),
  area: h => ({ fill: h[1], 'fill-opacity': 0.22 }),
  line: h => ({ fill: 'none', stroke: h[1], 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  arrow: (h, name) => ({ fill: 'none', stroke: h[1], 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'marker-end': `url(#arrow-${name})` }),
  guide: () => ({ fill: 'none', stroke: EDGE, 'stroke-width': 1.25 }),
  dashed: () => ({ 'stroke-dasharray': '6 5' }),
  title: () => ({ 'font-size': 17, 'font-weight': 600 }),
  label: () => ({ 'font-size': 14, 'font-weight': 500 }),
  note: () => ({ 'font-size': 12.5, fill: FAINT }),
  value: h => ({ 'font-size': 15, 'font-weight': 700, fill: h[2] }),
  white: () => ({ fill: '#ffffff', 'font-weight': 600 }),
  middle: () => ({ 'text-anchor': 'middle', 'dominant-baseline': 'central' }),
  halo: () => ({ stroke: PAPER, 'stroke-width': 4, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }),
}
const DEFS = `<defs><filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="1.5" stdDeviation="2" flood-color="#000000" flood-opacity="0.3"/></filter>${Object.entries(HUES).map(([n, h]) =>
  `<marker id="arrow-${n}" viewBox="0 0 11 11" refX="9" refY="5.5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0L11 5.5L0 11L2.5 5.5Z" fill="${h[1]}"/></marker>`).join('')}</defs>`

/** Turns class names into plain attributes. Anything the drawing sets itself wins. */
export function dress(svg: string): string {
  return svg.replace(/<([A-Za-z][\w:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)\sclass\s*=\s*(?:"([^"]*)"|'([^']*)')((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g, (_, tag: string, a: string, c1: string, c2: string, b: string, end: string) => {
    const names = (c1 ?? c2 ?? '').split(/\s+/).filter(Boolean)
    const odd = names.find(n => !Object.prototype.hasOwnProperty.call(STYLES, n) && !Object.prototype.hasOwnProperty.call(HUES, n))
    if (odd) throw new Error(`There's no style called "${odd}". Styles: ${Object.keys(STYLES).join(', ')}. Colours: ${Object.keys(HUES).join(', ')}.`)
    const hue = names.find(n => HUES[n]) ?? 'grey'
    const add = Object.assign({}, ...names.filter(n => STYLES[n]).map(n => STYLES[n]!(HUES[hue]!, hue))) as Record<string, string | number>
    const own = `${a} ${b}`
    return `<${tag}${a}${b.trimEnd()}${Object.entries(add).filter(([k]) => !new RegExp(`\\s${k}\\s*=`).test(own)).map(([k, v]) => ` ${k}="${v}"`).join('')}${end}>`
  })
}

export type Drawing = { x: number; y: number; w: number; h: number; inner: string }

export function show(d: Drawing, over = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${Math.round((WIDTH * d.h) / d.w)}" viewBox="${d.x} ${d.y} ${d.w} ${d.h}" font-family="system-ui, sans-serif" font-size="14" fill="${INK}">${DEFS}<rect x="${d.x}" y="${d.y}" width="${d.w}" height="${d.h}" rx="${r(d.w / 50)}" fill="${PAPER}"/>${d.inner}${over}</svg>`
}
export const page = (w: number, h: number, inner: string) => show({ x: 0, y: 0, w, h, inner })

/** All a drawing may hold. What isn't here is refused, so nothing in a drawing can run, or load anything from outside. */
const ELEMENTS = ('svg g defs symbol use title desc path rect circle ellipse line polyline polygon text tspan textPath linearGradient radialGradient stop marker clipPath mask pattern '
  + 'filter feGaussianBlur feOffset feFlood feBlend feComposite feColorMatrix feMerge feMergeNode feDropShadow animate animateTransform animateMotion mpath').split(' ')
/** What's wrong with a tag's attributes; undefined when nothing is. */
function unsafe(attributes: string): string | undefined {
  for (const [, name = '', quoted = ''] of attributes.matchAll(/([^\s=/"']+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"']+))?/g)) {
    const value = quoted.replace(/^["']|["']$/g, '').trim()
    const said = `${name}="${value.slice(0, 60)}"`
    if (/^on/i.test(name)) return `can't hold ${name}: a drawing can't react to clicks or run anything. Take it out.`
    if (/^xmlns(:|$)/i.test(name)) continue
    // A code such as &#58; could hide an address.
    if (/&(?!(?:amp|lt|gt|quot|apos);)/.test(value)) return `has a coded character in ${said}. Write the character itself.`
    if ((/(?:^|:)(?:href|src)$/i.test(name) && !value.startsWith('#')) || (/^attributeName$/i.test(name) && /href|^on/i.test(value))
      || /url\((?!\s*(?:["']|&quot;|&apos;)?#)|(?:image|set|src)\s*\(|\/\/|\\/i.test(value)) return `can't hold ${said}: a drawing may only point to its own parts, such as "#name" or url(#name).`
  }
}

/** Checks a drawing Claude wrote, and takes it apart so things can be put on top. */
export function drawing(svg: unknown, name = 'svg'): Drawing {
  const bad = (why: string): never => {
    throw new Error(`${name}: ${why}`)
  }
  if (typeof svg !== 'string') return bad('needs an <svg> drawing as text.')
  const text = svg.trim().replace(/^<\?xml[^>]*\?>\s*/, '').replace(/<!--[\s\S]*?-->/g, '')
  if (text.length > 60000) bad('is over 60,000 characters. Make it simpler.')
  const root = /^<svg\b([^>]*)>([\s\S]*)<\/svg>$/.exec(text)
  if (!root) return bad('must be one <svg ...>...</svg>.')
  const box = /\bviewBox\s*=\s*["']\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/.exec(root[1]!)
  if (!box) return bad('needs a viewBox, such as viewBox="0 0 400 300".')
  const [x, y, w, h] = box.slice(1).map(Number) as [number, number, number, number]
  if (!(w > 0 && h > 0)) bad('has an empty viewBox.')
  const stack: string[] = []
  for (const m of text.matchAll(/<(\/?)([A-Za-z][\w:-]*)((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>|<|&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/gi)) {
    if (m[2] === undefined) bad(m[0] === '&' ? 'has a "&" that means nothing in a drawing. Write &amp; for "&", and other characters as themselves, such as °.' : 'has a broken tag or a bare "<".')
    else if (m[1]) {
      const open = stack.pop()
      if (open !== m[2]) bad(`closes </${m[2]}> where ${open ? `</${open}>` : 'nothing'} was expected.`)
    } else {
      if (!ELEMENTS.includes(m[2])) bad(`can't hold <${m[2]}>. No scripts, styles, links, images or web pages. Use only: ${ELEMENTS.join(', ')}.`)
      const why = unsafe(m[3]!)
      if (why) bad(why)
      if (!m[3]!.endsWith('/')) stack.push(m[2])
    }
  }
  if (stack.length) bad(`never closes <${stack.at(-1)}>.`)
  const style = [...root[1]!.matchAll(/\b(?:font-family|font-size|font-weight|fill|stroke|stroke-width|text-anchor)\s*=\s*(?:"[^"]*"|'[^']*')/g)].map(m => m[0]).join(' ')
  return { x, y, w, h, inner: `<g ${style}>${dress(root[2]!)}</g>` }
}

/** The words a person could read in a drawing. */
export const wordsIn = (svg: string) => svg.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

/** Fills {{formula}} or {{formula:digits}} in a drawing. */
const HOLE = /\{\{([^{}]+?)(?::(\d))?\}\}/g
export const holes = (svg: string) => [...svg.matchAll(HOLE)].map(m => formula(m[1]!.trim()))
export const fill = (svg: string, vars: Vars) => {
  let inTag = false
  return svg.replace(new RegExp(`${HOLE.source}|[<>]`, 'g'), (found, f?: string, d?: string) => {
    if (f === undefined) { inTag = found === '<'; return found }
    const n = formula(f.trim()).run(vars)
    // A place or size has to be a plain number. Words say what the value really is, even if it's tiny or undefined.
    if (inTag) return d && Number.isFinite(n) ? n.toFixed(Number(d)) : String(r(n))
    return tidy(n, d ? Number(d) : undefined)
  })
}

/** A flipbook: frames shown one after another, played by the picture itself. */
export function flipbook(d: Drawing, frames: string[], seconds: number): string {
  const inner = frames.map((f, i) => {
    const values = frames.map((_, j) => (i === j ? 'inline' : 'none')).join(';')
    return `<g display="${i ? 'none' : 'inline'}"><animate attributeName="display" values="${values}" dur="${seconds}s" calcMode="discrete" repeatCount="indefinite"/>${f}</g>`
  })
  return show({ ...d, inner: inner.join('') })
}

/** With `names`, the axis has one place for each name, at 0.5, 1.5 and so on. */
export type Axis = { label: string; min: number; max: number; names?: string[] }
export type Line = { label: string; points: [number, number][]; color?: string; dashed?: boolean; dots?: boolean; bars?: boolean }

function ticks({ min, max }: Axis): number[] {
  const rough = (max - min) / 5
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map(k => k * unit).find(s => s >= rough * 0.999) ?? rough
  const out: number[] = []
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-6 && out.length < 12; k++) out.push(k * step)
  return out
}

/** Beside an axis there's no room for 15000000. */
const tick = (v: number) => (Math.abs(v) >= 1e7 ? v.toExponential(2) : tidy(v))

export type Stat = { label: string; value: string; color?: string }
type ChartOptions = {
  markX?: number
  hideY?: boolean
  note?: string
  /** Headline numbers along the top. */
  stats?: Stat[]
  /** A dashed line across at one height. Bars below it take the second colour. */
  level?: { at: number; label: string }
}

export function chart(x: Axis, y: Axis, lines: Line[], o: ChartOptions = {}): string {
  const [W, L, R] = [560, 52, 16]
  const T = (o.stats?.length ? 66 : 0) + 42
  const floor = T + 246
  const px = (v: number) => r(L + ((v - x.min) / (x.max - x.min)) * (W - L - R))
  const py = (v: number) => r(Math.max(-500, Math.min(900, floor - ((v - y.min) / (y.max - y.min)) * (floor - T))))
  const slot = x.names ? (W - L - R) / x.names.length : 0
  // Names wrap between words when they are wider than their bar's space.
  const names = (x.names ?? []).map(n => n.split(' ').reduce<string[]>((rows, w) =>
    rows.length && (rows.at(-1)!.length + 1 + w.length) * 6.4 < slot - 4 ? [...rows.slice(0, -1), `${rows.at(-1)} ${w}`] : [...rows, w], []))
  const grid = [
    ...(o.hideY ? [] : ticks(y)).map(v => `<path d="M${L} ${py(v)}H${W - R}" stroke="${GRID}"/><text x="${L - 10}" y="${py(v) + 4}" font-size="12" text-anchor="end" fill="${FAINT}">${tick(v)}</text>`),
    ...(x.names ? [] : ticks(x)).map(v => `<text x="${px(v)}" y="${floor + 20}" font-size="12" text-anchor="middle" fill="${FAINT}">${tick(v)}</text>`),
    ...names.map((rows, i) => rows.map((w, k) => `<text x="${px(i + 0.5)}" y="${floor + 20 + k * 15}" font-size="12" text-anchor="middle" fill="${FAINT}">${esc(w)}</text>`).join('')),
  ].join('')
  const base = Math.min(floor, Math.max(T, py(0)))
  const color = (l: Line, i: number) => l.color ?? COLORS[i % COLORS.length]!
  const ring = `stroke="${PAPER}" stroke-width="2"`
  const groups = lines.filter(l => l.bars)
  const wide = Math.min(76, (slot * 0.72) / Math.max(1, groups.length))
  const bars = (l: Line, i: number) => l.points.filter(p => Number.isFinite(p[1])).map(([a, b]) => {
    const left = r(px(a) + (groups.indexOf(l) - groups.length / 2) * wide + 1)
    const w = r(wide - 2)
    const top = py(b)
    const c = Math.min(4, w / 2, Math.abs(base - top))
    const k = top <= base ? c : -c
    return `<path d="M${left} ${base}V${r(top + k)}Q${left} ${top} ${r(left + c)} ${top}H${r(left + w - c)}Q${r(left + w)} ${top} ${r(left + w)} ${r(top + k)}V${base}Z" fill="${o.level && groups.length === 1 && b < o.level.at ? COLORS[1] : color(l, i)}"/>`
  }).join('')
  const drawn = lines.map((l, i) => {
    if (l.bars) return bars(l, i)
    let pen = false
    const path = l.points.map(([a, b], k) => {
      if (!Number.isFinite(b)) { pen = false; return '' }
      // A curve that leaves at the top and is back at the bottom one point later, as tan does, has a gap there and not a steep line.
      const was = l.points[k - 1]?.[1] ?? b
      if (l.points.length > 40 && ((was > y.max && b < y.min) || (was < y.min && b > y.max))) pen = false
      const s = `${pen ? 'L' : 'M'}${px(a)} ${py(b)}`
      pen = true
      return s
    }).join('')
    const dots = l.dots ? l.points.filter(p => Number.isFinite(p[1])).map(([a, b]) => `<circle cx="${px(a)}" cy="${py(b)}" r="5" fill="${color(l, i)}" ${ring}/>`).join('') : ''
    // A line between separate names would mean nothing.
    if (x.names) return dots
    const [first, last] = [l.points[0], l.points.at(-1)]
    const under = lines.length === 1 && !l.dashed && first && last && l.points.every(p => Number.isFinite(p[1]))
      ? `<path d="${path}L${px(last[0])} ${base}L${px(first[0])} ${base}Z" fill="${color(l, i)}" fill-opacity="0.14"/>` : ''
    return `${under}<path d="${path}" fill="none" stroke="${color(l, i)}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"${l.dashed ? ' stroke-dasharray="7 5"' : ''}/>${dots}`
  }).join('')
  const level = o.level ? `<path d="M${L} ${py(o.level.at)}H${W - R}" stroke="${LEVEL}" stroke-width="2" stroke-dasharray="7 4"/>` : ''
  // Where each line stands at the chosen moment or setting.
  const at0 = o.markX
  const mark = at0 === undefined ? '' : `<path d="M${px(at0)} ${T}V${floor}" stroke="${FAINT}" stroke-width="1.5" stroke-dasharray="3 4"/>${lines.map((l, i) => {
    const k = l.points.findIndex((p, j) => j > 0 && l.points[j - 1]![0] <= at0 && at0 <= p[0])
    const [p, q] = [l.points[k - 1], l.points[k]]
    if (!p || !q) return ''
    // Between dots there is nothing to mark.
    if (l.dots && p[0] !== at0 && q[0] !== at0) return ''
    const y0 = q[0] === p[0] ? q[1] : p[1] + ((q[1] - p[1]) * (at0 - p[0])) / (q[0] - p[0])
    return Number.isFinite(y0) ? `<circle cx="${px(at0)}" cy="${py(y0)}" r="5.5" fill="${color(l, i)}" ${ring}/>` : ''
  }).join('')}`
  const under = floor + 24 + Math.max(0, ...names.map(n => n.length - 1)) * 15
  // The key runs along the bottom, on more rows if it needs them.
  let at = 20
  let row = under + 48
  const entries = [...lines.map((l, i) => [l.label, color(l, i)]), ...(o.level ? [[o.level.label, LEVEL]] : [])] as [string, string][]
  const key = entries.length === 1 && entries[0]![0] === y.label ? '' : entries.map(([label, c]) => {
    const w = 38 + label.length * 6.8
    if (at > 20 && at + w > W - 10) { at = 20; row += 22 }
    const s = `<rect x="${at}" y="${row - 10}" width="12" height="12" rx="2" fill="${c}"/><text x="${at + 18}" y="${row}" font-size="12.5" fill="${INK}">${esc(label)}</text>`
    at += w
    return s
  }).join('')
  const H = key ? row + 18 : under + 36
  const stats = (o.stats ?? []).map((s, i, all) => {
    const [left, room] = [20 + (i * (W - 40)) / all.length, (W - 40) / all.length - 12]
    return `<text x="${left}" y="28" font-size="12.5" fill="${FAINT}">${esc(s.label)}</text><text x="${left}" y="54" font-size="${r(Math.min(20, room / (s.value.length * 0.58)))}" font-weight="600" fill="${s.color ?? INK}">${esc(s.value)}</text>`
  }).join('')
  const mx = (L + W - R) / 2
  return page(W, H, `${stats}<text x="20" y="${T - 18}" font-size="12.5" fill="${FAINT}">${esc(y.label)}</text>${grid}<clipPath id="area"><rect x="${L - 8}" y="${T - 8}" width="${W - L - R + 16}" height="${floor - T + 16}"/></clipPath><g clip-path="url(#area)">${drawn}${level}${mark}</g><path d="M${L} ${base}H${W - R}" stroke="${EDGE}" stroke-width="1.5"/><text x="${mx}" y="${under + 20}" text-anchor="middle" font-size="12.5" fill="${FAINT}">${esc(x.label)}</text>${key}${o.note ? `<text x="${mx}" y="${(T + floor) / 2}" text-anchor="middle" fill="${FAINT}">${esc(o.note)}</text>` : ''}`)
}

/** A range that holds every value, with a little room. */
export function range(values: number[], label: string): Axis {
  const v = values.filter(Number.isFinite)
  let min = v.length ? Math.min(...v) : 0
  let max = v.length ? Math.max(...v) : 1
  if (min > 0 && min < max * 0.5) min = 0
  if (max < 0 && max > min * 0.5) max = 0
  if (max - min <= 1e-9 * Math.max(Math.abs(min), Math.abs(max))) {
    const pad = Math.abs(max) * 0.5 || 1
    min -= pad
    max += pad
  }
  const room = (max - min) * 0.05
  return { label, min: min === 0 ? 0 : min - room, max: max === 0 ? 0 : max + room }
}
