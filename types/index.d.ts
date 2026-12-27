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
  /** What Claude is told with the learner's next message. Empty when saving in the background isn't working. */
  note: string
  /** Looking the subject up: asked for when a lesson starts, then done in the background. Empty when it isn't needed. */
  research: '' | 'wanted' | 'running' | 'done' | 'failed'
}

declare module 'claude-code' {
  interface PluginState {
    maestro: { lesson: Shaped<Lesson | null>; shown: Shaped<Shown> }
  }
}
