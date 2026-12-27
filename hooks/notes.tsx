// The notes /notes shows: the plan, and what the lesson has covered so far. They come from the saved records.
import type { ElementTable, RenderElement } from 'claude-code'

import type { Notes } from '../types'

const STATUS: Record<string, string> = { learned: 'learned', learning: 'still learning', new: 'new' }

export function notesView({ Box, Text, Button }: ElementTable<'desktop'>, n: Notes, isHidden: boolean, show: () => void): RenderElement {
  const part = (title: string, body: unknown) => (
    <Box key={`part-${title}`} flexDirection="column" gap="xs">
      <Text weight="semibold">{title}</Text>
      {body as never}
    </Box>
  )
  const bullet = (mark: string, words: string, after = '') => (
    <Box gap="sm" alignItems="flex-start">
      <Text dimColor>{mark}</Text>
      <Box flexShrink={1}><Text>{words}{after && <Text dimColor size="footnote">{`  ${after}`}</Text>}</Text></Box>
    </Box>
  )
  const isEmpty = !n.summary && !n.points.length && !n.equations.length && !n.watch.length
  return (
    <Box flexDirection="column" gap="lg">
      {n.goal !== '' && part('Goal', <Text>{n.goal}</Text>)}
      {n.plan.length > 0 && part('Plan', n.plan.map((p, i) => (
        <Box key={`step-${i}`} gap="sm" alignItems="flex-start">
          <Text dimColor={i + 1 !== n.step}>{i + 1 < n.step ? '✓' : `${i + 1}`}</Text>
          <Box flexShrink={1}><Text dimColor={i + 1 !== n.step} weight={i + 1 === n.step ? 'semibold' : 'regular'}>{p}</Text></Box>
        </Box>
      )))}
      {isHidden && !isEmpty && (
        <Box flexDirection="column" gap="sm" alignItems="flex-start">
          <Text dimColor>The rest is hidden while you recall it. Remembering it yourself first is what makes it stick.</Text>
          <Button key="show-notes" label="Show my notes anyway" onPress={show} />
        </Box>
      )}
      {!isHidden && n.summary !== '' && part('So far', <Text>{n.summary}</Text>)}
      {!isHidden && n.equations.length > 0 && part('Equations', n.equations.map((q, i) => (
        <Box key={`eq-${i}`} flexDirection="column" gap="xs" borderStyle="round" borderColor="promptBorder" paddingX="md" paddingY="sm">
          <Text size="heading" weight="medium">{q.math}</Text>
          {q.means !== '' && <Text dimColor size="footnote">{q.means}</Text>}
        </Box>
      )))}
      {!isHidden && n.points.length > 0 && part('Key points', n.points.map(p => bullet('•', p.text, STATUS[p.status])))}
      {!isHidden && n.watch.length > 0 && part('Easy to mix up', n.watch.map(w => bullet('!', w)))}
      {isEmpty && <Text dimColor>Key points and equations will collect here as you learn them.</Text>}
    </Box>
  )
}
