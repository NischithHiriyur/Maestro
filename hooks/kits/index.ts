// A kit adds real calculation for one field to the Build board. To add one: write it and list it here, with NAME.md beside it
// for the board maker, and add its line under Kits in boards/guide.md. The maker is only sent NAME.md when it asks.
import type { Shape } from '../match'
import { circuits } from './circuits'

/** One link in something built: what it is, and the two points it joins. */
export type Joined = { name: string; type: string; from: string; to: string; value?: number; start?: number }
export type Moment = {
  t: number
  /** For each link: what to write beside it, how much is flowing, and how brightly it glows (0 to 1). */
  read: string[]
  flow: number[]
  glow: number[]
  /** For each link: numbers that can be graphed, by unit. */
  series: Record<string, number>[]
}
export type KitResult = { warnings: string[]; moments: Moment[] }
export type Kit = {
  types: Record<string, { prefix: string; unit: string; value?: number }>
  /** The symbol for a link, drawn from -30 to 30 along a line. */
  symbol: (type: string, value?: number) => string
  /** What was built, with differences that don't matter removed. */
  shape: (links: Joined[]) => Shape
  run: (links: Joined[], until?: number) => KitResult
}
export const KITS: Record<string, Kit> = { circuits }
