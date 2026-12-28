/** What the notes show. */
export type Notes = {
  goal: string
  plan: string[]
  /** The plan's step they're on, from 1. */
  step: number
  summary: string
  points: { text: string; status: string }[]
  equations: { math: string; means: string }[]
  watch: string[]
  /** Something here is due to be recalled, so the notes would give it away. */
  isDue: boolean
}

/** One figure in the chat, drawn where the teacher's `[figure: ...]` line is. */
export type Figure = {
  /** Counts figures, so each one's boxes are its own. */
  n: number
  /** Empty when there's nothing to draw: it couldn't be made. */
  kind: string
  /** The board as the maker sent it, for changing it later. */
  source: unknown
  spec: unknown
  work: unknown
  /** True while it's being made. */
  making: boolean
  /** False while the learner still has to predict. */
  open: boolean
  /** True once the teacher has given the right answers in the chat. */
  answers: boolean
  /** Made to be tried out rather than predicted, so it's never locked. */
  explore: boolean
  /** A changed one has taken its place, further down. */
  moved: boolean
  /** The teacher wanted it too soon after the last one, so it was never made. */
  skipped: boolean
}

/** What the chat shows: the figures, and the notes from /notes. It outlives a lesson, since its messages stay. */
export type Shown = {
  /** By what the teacher's line says it shows. */
  figures: Record<string, Figure>
  /** The figures with the teacher's newest question. */
  latest: string[]
  count: number
  /** The subject /notes shows. */
  topic: string
  notes: Notes | null
  /** They chose to see the notes anyway. */
  peeking: boolean
  /** The lesson bar above the message box: one row, opened to show the notes, or hidden until the next lesson. */
  bar: 'small' | 'open' | 'hidden'
}

export type Lesson = {
  topic: string
  /** The teacher's last message and the learner's, which figures are made from. */
  teacher: string
  learner: string
  /** A review or a practice test, so the notes start hidden. */
  testing: boolean
  /** How many messages the learner has sent in it. */
  answers: number
  /** How many since the last figure was made or changed. */
  since: number
  /** What the script last had to tell Claude about it. Empty until it has said something. */
  note: string
  /** Looking the subject up: asked for when a lesson starts, then done in the background. Empty when it isn't needed. */
  research: '' | 'wanted' | 'running' | 'done' | 'failed'
  /** Reading the learner's own files, in the background. Empty when there are none to read. */
  reading: '' | 'running' | 'done' | 'failed'
  /** Which files `reading` is about, and why they couldn't be read. */
  files: string
  why: string
}

/** One message from the learner and the reply to it, with the lesson as it was when they sent it. */
export type Exchange = {
  /** The script saves each id once, so trying again is safe. */
  id: string
  /** When they sent it. */
  at: string
  topic: string
  testing: boolean
  teacher: string
  learner: string
  /** The turn that was still running when they sent it, whose reply isn't about it. */
  during: string
  /** Empty until a reply has finished. */
  reply: string
  /** That reply went on to another subject. */
  switched: boolean
  /** How many rounds of saving it have failed. */
  tries: number
}

/** A subagent researching a subject. */
export type Job = { agentId: string; topic: string }

declare module 'claude-code' {
  interface PluginState {
    maestro: { lesson: Shaped<Lesson | null>; kept: Shaped<Lesson | null>; shown: Shaped<Shown>; asked: Shaped<Exchange[]>; unsaved: Shaped<Exchange[]>; jobs: Shaped<Job[]> }
  }
}
