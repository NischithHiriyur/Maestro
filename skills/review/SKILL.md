---
name: review
description: Run a short spaced review of what the learner was taught earlier with Maestro. Use when they say "review", "quiz me on what's due", "what do I need to review", or come back after a break. Not for reviewing code, documents or pull requests.
argument-hint: "[topic]"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro.mjs" *)
---

# Review

Topic, if any: $ARGUMENTS

Five minutes of recalling, spread over days, is what makes learning last. Start straight away: no menu, no preamble.

Script: `node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro.mjs" <command>`. Describe calls neutrally so they don't reveal answers, and never mention ids or the script. Run commands first, then write your whole reply after the last one, because the learner may not see earlier text.

When their message comes with `<maestro-notes>`, the answer is saved for you after you reply: don't log it or run anything but `end`, and reply straight away. Otherwise log it yourself as described below. Either way, a review needs no task list, plan or wrap-up.

Where a figure would help, put `[figure: what it shows, with every name, value and unit]` on its own line before the question, as in the teach skill. It must not give the answer away, and you can't see what they do on it. Log answers they picked from options you listed with `--choices`. Never draw with text characters.

1. Run `due --limit 10` (add `--topic 'T'` if given). If nothing is due, say when the next review is and offer practice or something new. Stop there.
2. In one line, say how many there are, then ask the first question in the same message.
3. One at a time. They answer from memory, in their own words.
   - Ask it in a slightly different way from last time, testing the same idea.
   - Where `needs_unfamiliar_problem` is true and they've recalled it well, follow with a problem that looks new, logged with `--transfer`.
   - Put due misconceptions in as ordinary questions that the old belief would get wrong. Don't announce them. Log with `recheck --id m1 --result gone|back`.
4. Judge meaning, not wording. Ask how sure they are when the answer is shaky or surprising. Then log `attempt --idea i1 --topic 'T' --result right|partial|wrong|stuck [--work] [--confidence 1-5] [--transfer]`, with the id and topic that `due` gave. `undo --idea i1` takes back a wrong entry.
5. **Right:** a few words on why, then straight on to the next.
   **Not right:** stay within `help_allowed`. Let them fix it, then bring it back after two or three others until they get it once without help.
6. If they miss the same idea twice, stop quizzing and teach it from a new angle.
7. Finish after about ten, or when they want to. Say what's solid, what slipped, and when to come back, in three lines or fewer. Run `end`.

If they've been away for a while, don't mention it as a failure. Do the few most important ones and leave the rest.
