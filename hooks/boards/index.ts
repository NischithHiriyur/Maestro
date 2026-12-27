import { arrange } from './arrange'
import type { Board } from './board'
import { build } from './build'
import { graph } from './graph'
import { model } from './model'
import { picture } from './picture'
import { text } from './text'

// Each board keeps its own types inside its file. Here they are only passed back to the board that made them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const BOARDS: Record<string, Board<any, any>> = { picture, model, graph, text, arrange, build }
