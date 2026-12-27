// Arrange: put things in order, match them up, or sort them into groups.
import { fail, isObject, list, mixed, objects, plain, text } from './board'
import type { Board } from './board'

type Spec = {
  mode: 'order' | 'match' | 'groups'
  /** What's listed, already mixed up. */
  items: string[]
  /** order: every right order. */
  orders: string[][]
  /** match and groups: the places to choose from, and which are right for each item. */
  places: string[]
  right: string[][]
}
type Work = { order: string[]; picks: string[] }

const PICK = '?'
const strings = (x: unknown, name: string, least: number, most: number) => {
  const out = list(x, name, least, most).map(i => text(i, name, 300))
  return new Set(out.map(plain)).size === out.length ? out : fail(`"${name}" has the same thing twice.`)
}
const inOrder = (spec: Spec, order: string[]) => spec.orders.some(o => o.every((x, i) => x === order[i]))
/** The right order that's closest to theirs. */
const closest = (spec: Spec, order: string[]) => {
  const score = (o: string[]) => o.filter((x, i) => x === order[i]).length
  return [...spec.orders].sort((a, b) => score(b) - score(a))[0]!
}

export const arrange: Board<Spec, Work> = {
  check(raw) {
    const base = { orders: [], places: [], right: [] }
    if (raw.mode === 'order') {
      const order = strings(raw.items, 'items', 2, 12)
      const also = list(raw.also_right, 'also_right', 0, 10).map(o => strings(o, 'also_right', order.length, order.length))
      for (const o of also) if ([...o].sort().join('\n') !== [...order].sort().join('\n')) fail('Each also_right order needs exactly the same items.')
      const orders = [order, ...also]
      let items = mixed(order, order.join())
      // Never start on a right answer.
      for (let i = 0; i < order.length && inOrder({ orders } as Spec, items); i++) items = [...items.slice(1), items[0]!]
      if (inOrder({ orders } as Spec, items)) fail('Every order is right, so there is nothing to work out.')
      return { ...base, mode: 'order', items, orders }
    }
    if (raw.mode === 'match') {
      const pairs = objects(raw.pairs, 'pairs', 2, 12).map(p => [text(p.item, 'pairs item', 300), text(p.match, 'pairs match', 300)] as const)
      const shuffled = mixed(pairs, pairs.join())
      const places = [...new Set([...pairs.map(p => p[1]), ...list(raw.extra_matches, 'extra_matches', 0, 8).map(e => text(e, 'extra_matches', 300))])]
      strings(pairs.map(p => p[0]), 'pairs item', 2, 12)
      return { ...base, mode: 'match', items: shuffled.map(p => p[0]), places: mixed(places, places.join()), right: shuffled.map(p => [p[1]]) }
    }
    if (raw.mode === 'groups') {
      const places = strings(raw.groups, 'groups', 2, 8)
      const given = objects(raw.items, 'items', 2, 20).map(i => {
        const right = (Array.isArray(i.group) ? i.group : [i.group]).map(g => text(g, 'items group', 300))
        for (const g of right) if (!places.includes(g)) fail(`"${g}" isn't one of the groups.`)
        return { item: text(i.item, 'items item', 300), right }
      })
      strings(given.map(g => g.item), 'items item', 2, 20)
      const shuffled = mixed(given, given.map(g => g.item).join())
      return { ...base, mode: 'groups', items: shuffled.map(g => g.item), places, right: shuffled.map(g => g.right) }
    }
    return fail(isObject(raw) ? '"mode" is order, match or groups.' : '')
  },
  start: spec => ({ order: spec.items, picks: spec.items.map(() => '') }),
  view(spec, work, { ui, open, answers, set }) {
    const { Box, Text, Button, Select } = ui
    if (spec.mode === 'order') {
      const move = (i: number, by: number) => set(w => {
        const order = [...w.order]
        const [x] = order.splice(i, 1)
        order.splice(i + by, 0, x!)
        return { ...w, order }
      })
      const goal = closest(spec, work.order)
      return (
        <Box flexDirection="column" gap={1}>
          <Text dimColor size="footnote">Put these in order, first at the top.</Text>
          {work.order.map((x, i) => (
            <Box key={`item-${i}`} gap={1} alignItems="center">
              <Button key={`up-${i}`} label="Move up" onPress={() => (i > 0 ? move(i, -1) : undefined)}>↑</Button>
              <Button key={`down-${i}`} label="Move down" onPress={() => (i < work.order.length - 1 ? move(i, 1) : undefined)}>↓</Button>
              <Text>{i + 1}. {x}</Text>
              {open && <Text>{goal[i] === x ? '✓' : '✗'}</Text>}
            </Box>
          ))}
          {answers && !inOrder(spec, work.order) && <Text dimColor>Right order: {goal.join(' → ')}</Text>}
        </Box>
      )
    }
    return (
      <Box flexDirection="column" gap={1}>
        {spec.items.map((x, i) => {
          const ok = spec.right[i]!.includes(work.picks[i]!)
          return (
            <Box key={`item-${i}`} gap={1} alignItems="center">
              <Select
                key={`place-${i}`}
                label={x}
                options={[{ label: 'Choose...', value: PICK }, ...spec.places.map(p => ({ label: p, value: p }))]}
                value={work.picks[i] || PICK}
                onSelect={v => void set(w => ({ ...w, picks: w.picks.map((p, j) => (j === i ? (v === PICK ? '' : v) : p)) }))}
              />
              {open && work.picks[i] !== '' && <Text>{ok ? '✓' : '✗'}</Text>}
              {answers && !ok && <Text dimColor>{spec.right[i]!.join(' or ')}</Text>}
            </Box>
          )
        })}
      </Box>
    )
  },
}
