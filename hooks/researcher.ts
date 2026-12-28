// Looks a new subject up in the background. A subagent searches the web and reports. The report is saved with the
// topic and reaches Claude with the learner's next message, so nobody waits and nothing interrupts the lesson.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Job } from '../types'

/** Subagents at work, and the topic each one is for. A subagent works on through a plugin reload, so this is kept. */
const jobs = atom({ plugin: 'maestro', key: 'jobs' } as const, [] as Job[], { shape: 'jobs-1' })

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
  // A plugin that answers a start itself leaves the id out.
  await update($, jobs, all => [...all, { agentId: agentId ?? '', topic }])
  return true
}

/** The topic a finished subagent was working on, once. */
export async function finished($: EngineInterface, agentId: string): Promise<string | undefined> {
  const all = await read($, jobs)
  const job = all.find(j => j.agentId === agentId) ?? all.find(j => !j.agentId)
  if (job) await update($, jobs, now => now.filter(j => j.agentId !== job.agentId || j.topic !== job.topic))
  return job?.topic
}

/** Whether this subject is being researched already. */
export async function isResearching($: EngineInterface, topic: string): Promise<boolean> {
  return (await read($, jobs)).some(j => j.topic === topic)
}

/** Forgets the subagents that a restart ended. */
export async function dropStopped($: EngineInterface): Promise<void> {
  if (!(await read($, jobs)).length) return
  const alive = (await $.agent.list()).filter(a => a.type === 'maestro:researcher' && ['pending', 'running', 'waiting'].includes(a.status)).map(a => a.id)
  await update($, jobs, all => all.filter(j => (j.agentId ? alive.includes(j.agentId) : alive.length > 0)))
}
