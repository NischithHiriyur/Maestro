// Looks a new subject up in the background. A subagent searches the web and reports. The report is saved with the
// topic and reaches Claude with the learner's next message, so nobody waits and nothing interrupts the lesson.
import type { EngineInterface } from 'claude-code'

/** Subagents at work, and the topic each one is for. */
const jobs: { agentId: string | undefined; topic: string }[] = []

export async function defineResearcher($: EngineInterface): Promise<void> {
  await $.agent.register({
    name: 'researcher',
    description: 'Researches a subject for a Maestro lesson. Maestro starts it by itself.',
    prompt: String(await $.fs.read(`${$.plugin.root}/hooks/researcher.md`)),
    tools: ['WebSearch', 'WebFetch'],
    model: 'sonnet',
    maxTurns: 30,
    omitClaudeMd: true,
  })
}

/** True if it started. */
export async function research($: EngineInterface, topic: string, goal: string): Promise<boolean> {
  const { agentId, deny } = await $.agent.spawn({
    subagentType: 'maestro:researcher',
    description: `Research ${topic}`.slice(0, 60),
    prompt: `Subject: ${topic}\nWhat the learner wants to be able to do: ${goal || "not said, so cover a beginner's first steps"}`,
  })
  if (deny !== undefined) return false
  jobs.push({ agentId, topic })
  return true
}

/** The topic a finished subagent was working on, once. */
export const finished = (agentId: string): string | undefined => {
  // A plugin that answers a start itself leaves the id out.
  const at = [jobs.findIndex(j => j.agentId === agentId), jobs.findIndex(j => j.agentId === undefined)].find(i => i >= 0)
  return at === undefined ? undefined : jobs.splice(at, 1)[0]!.topic
}
