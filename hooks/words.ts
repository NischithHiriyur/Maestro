// What a learner's message is, when code has to know: an attempt, or a wish to see something.
// The tests in tests/window.test.tsx hold messages that real learners wrote. Add to them when one is taken wrongly.
const plain = (words: string) => words.replace(/[‘’]/g, "'").trim()
  .replace(/^((ok(ay)?|so|well|um+|uh+|hm+|honestly|sorry|wait|but|and|also|please|pls|plz)\b[\s,.!]*)+/i, '')

const GIVES_UP = /^(i('?m| am) ((just|so|kinda|really|very|totally|completely|still|a bit) )*(stuck|lost|confused|not sure|unsure)|i ((really|still|just) )?(don'?t|do not) (know|get|understand)|idk|dunno|not sure|no (idea|clue)|pass|skip)\b/i
/** What comes after giving up can still be a guess: "idk, 3?" or "not sure, but maybe B". */
const GUESS = /^[\s,.:;?!-]*(?=[-+.]?\d)(.+)|\b(?:but|maybe|probably|perhaps|possibly|is it|i think|i guess|i'd say|could it be)\b[\s,]*(.*)/i
/** Asking for something, or asking something back. */
const ASKS = /^((can|could|would|will|may) (you|u|we|i)\b|(give|show|draw|make|tell|explain|remind|help|let) (me|us|a|an|it|this|that)\b|(help|hint)\b|just tell\b|i (need|want) (a |an |some |more )*(hint|help|clue|picture|diagram|figure)|before (we|you|i)\b|end lesson|stop teaching|what do you mean|\?+$|\.+$)/i
const QUESTION = /^(how|why|where|when|who|what|which( \w+)?)(('?s|'re) |\s+(is|are|was|were|do|does|did|can|could|should|would|will)\b)|^(how|why|what|which|who)\b(?! about| if).*\?$/i

/** Whether they tried to answer, which opens the figure. When in doubt it says no: a figure that stays closed gives nothing away. */
export function isAttempt(words: string): boolean {
  const w = plain(words)
  if (!w || ASKS.test(w)) return false
  const gaveUp = GIVES_UP.exec(w)
  if (gaveUp) {
    const guess = GUESS.exec(w.slice(gaveUp[0].length))
    return !!guess && isAttempt(guess[1] ?? guess[2] ?? '')
  }
  return !QUESTION.test(w)
}

const SEE = /\b(draw|sketch|pictures?|figures?(?!( \w+)? out)|diagrams?|images?|visual\w*|show me)\b/i
const SEE_REQUEST = /^((can|could|would|will|may) (you|u|we|i)|show|give|let me|i (want|need)|i'd like)\b.*\b(graph|plot|chart|map|timeline|see (it|this|that|one|an?|the|how))\b|^(show|graph|plot|map) (it|this|that|us)\b/i
/** Asking to see something, so a figure may be made whenever the last one was. */
export const asksToSee = (words: string) => SEE.test(words) || SEE_REQUEST.test(plain(words))
