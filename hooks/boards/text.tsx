// Text: read it, mark the parts that matter, fill gaps, or rewrite it.
import { fail, list, mixed, num, objects, optional, PICK, plain, text as words } from './board'
import type { Board } from './board'

type Gap = { answers: string[]; options?: string[]; exact: boolean }
type Spec = {
  mode: 'read' | 'mark' | 'gaps' | 'rewrite'
  text: string
  pieces: string[]
  targets: number[]
  gaps: Gap[]
  after?: string
  afterLabel: string
  code: boolean
}
type Work = { marked: number[]; filled: string[]; draft: string }

/** On a menu every option is as it was written, so only the same words are right. */
const right = (g: Gap, s: string) => g.answers.some(a => (g.exact || g.options ? a.trim() === s.trim() : plain(a) === plain(s)))

export const text: Board<Spec, Work> = {
  check(raw) {
    const mode = (['read', 'mark', 'gaps', 'rewrite'] as const).find(m => m === (raw.mode ?? 'read')) ?? fail('"mode" is read, mark, gaps or rewrite.')
    const pieces = mode === 'mark' ? list(raw.pieces, 'pieces', 2, 60).map(p => words(p, 'pieces', 600)) : []
    const targets = list(raw.targets, 'targets', 0, 60).map(t => num(t, 'targets'))
    for (const t of targets) if (!pieces[t - 1]) fail(`targets: there's no piece number ${t}. The first piece is 1.`)
    const gaps = mode !== 'gaps' ? [] : objects(raw.gaps, 'gaps', 1, 15).map((g): Gap => {
      const answers = list(g.answers, 'gaps answers', 1, 12).map(a => words(a, 'gaps answers', 200))
      const others = list(g.wrong_options, 'wrong_options', 0, 6).map(o => words(o, 'wrong_options', 200))
      return { answers, exact: g.exact === true, ...(others.length && { options: mixed([answers[0]!, ...others], answers[0]! + others.join()) }) }
    })
    const body = mode === 'mark' ? '' : words(raw.text, 'text', 12000)
    gaps.forEach((_, i) => body.includes(`[${i + 1}]`) || fail(`Put [${i + 1}] in the text where gap ${i + 1} goes.`))
    return { mode, text: body, pieces, targets, gaps, after: optional(raw.after, 'after', 12000), afterLabel: optional(raw.after_label, 'after_label', 60) ?? 'Compare with', code: raw.code === true }
  },
  start: spec => ({ marked: [], filled: spec.gaps.map(() => ''), draft: '' }),
  view(spec, work, { ui, open, answers, set, typed }) {
    const { Box, Text, Button, Input, Select, Code, Markdown } = ui
    const show = (s: string) => (spec.code ? <Code source={s} /> : <Markdown text={s} />)
    const tick = (ok: boolean) => <Text>{ok ? '✓' : '✗'}</Text>
    const toggle = (n: number) => set(w => ({ ...w, marked: w.marked.includes(n) ? w.marked.filter(m => m !== n) : [...w.marked, n] }))
    return (
      <Box flexDirection="column" gap={1}>
        {spec.text && show(spec.text)}
        {spec.mode === 'mark' && <Text dimColor size="footnote">Press a part to mark it.</Text>}
        {spec.pieces.map((p, i) => {
          const on = work.marked.includes(i + 1)
          const target = spec.targets.includes(i + 1)
          return (
            <Box key={`line-${i}`} gap={1} alignItems="center">
              <Button key={`piece-${i}`} label={p} {...(on && { variant: 'primary' as const })} onPress={() => toggle(i + 1)} />
              {open && on && spec.targets.length > 0 && tick(target)}
              {answers && target && !on && <Text dimColor>missed</Text>}
            </Box>
          )
        })}
        {spec.gaps.map((g, i) => {
          const filled = work.filled[i]!
          const put = (w: Work, v: string): Work => ({ ...w, filled: w.filled.map((f, j) => (j === i ? v : f)) })
          return (
            <Box key={`gap-${i}`} gap={1} alignItems="center">
              {g.options ? (
                <Select key={`gap-pick-${i}`} label={`[${i + 1}]`} options={[{ label: 'Choose...', value: PICK }, ...g.options.map(o => ({ label: o, value: o }))]} value={filled || PICK} onSelect={v => void set(w => put(w, v === PICK ? '' : v))} />
              ) : (
                <Input {...typed(`gap-type-${i}`, put)} label={`[${i + 1}]`} placeholder={filled || 'type it'} submitLabel="fill" />
              )}
              {open && filled !== '' && tick(right(g, filled))}
              {answers && !right(g, filled) && <Text dimColor>{g.answers[0]}</Text>}
            </Box>
          )
        })}
        {spec.mode === 'rewrite' && <Input {...typed('rewrite', (w, v) => ({ ...w, draft: v }))} placeholder="Write your version here" rows={7} submitLabel="keep" />}
        {spec.mode === 'rewrite' && work.draft !== '' && <Text dimColor size="footnote">Your version: {work.draft}</Text>}
        {spec.after && !open && <Text dimColor size="footnote">Answer in the chat to see something to compare with.</Text>}
        {spec.after && open && <Text weight="semibold">{spec.afterLabel}</Text>}
        {spec.after && open && show(spec.after)}
      </Box>
    )
  },
}
