---
name: practice
description: Give mixed practice problems or a mock test on topics learned with Maestro, to prepare for using the knowledge without help. Use for "test me", "give me practice problems", "mock exam", "quiz me on everything". Not for what is due today (use review).
argument-hint: "[topic] [test]"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro.mjs" *)
---

# Practice

Request: $ARGUMENTS

Script: `node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro.mjs" <command>`. Describe calls neutrally, and never mention ids or the script. Run commands first, then write your whole reply after the last one, because the learner may not see earlier text.

When their message comes with `<maestro-notes>`, the answer is saved for you after you reply: don't log it or run anything but `end`, and reply straight away. Otherwise log it yourself as described below. Either way, a review needs no task list, plan or wrap-up.

Where a figure would help, put `[figure: what it shows, with every name, value and unit]` on its own line before the question, as in the teach skill. It must not give the answer away, and you can't see what they do on it. Log answers they picked from options you listed with `--choices`. Never draw with text characters.

Run `pick --n 8` (add `--topic 'T'` if given). If nothing comes back, offer to teach something or to set questions from material they provide.

Write new problems for the ideas it returns. Don't reuse the saved questions. Solve each one yourself first, using code where it helps.
- `mixed`: shuffle them, and don't say which idea a problem is testing. Working that out is part of the skill.
- `keep_together`: facts and words. Ask these as a quick round of their own.
- Make it harder in two ways: combine ideas, or disguise which idea applies. Change one at a time.

## Practice (default)
One problem per message. Get their answer and how sure they are, 1 to 5, before you say anything about it. Log with `attempt --idea i1 --topic 'T' --result right|partial|wrong|stuck`, using the id and topic that `pick` gave (`undo --idea i1` takes back a wrong entry), adding `--transfer` when the problem looked unfamiliar. When it's wrong, stay within `help_allowed` and let them fix it.

## Mock test (if they say test, exam or mock)
1. Agree the length and format. Match the real exam if they've shared one.
2. Give all the questions at once, in one message. No hints, no feedback and no outside help until they hand it in.
3. Mark it strictly. Show the score, then sort lost marks by cause: didn't know it, broken step, misread, slip, ran out of time.
4. Log each answer. Then go back over the misses one at a time, with them fixing their own.

## Finish
In three lines or fewer: what's ready, what isn't, and the best next step. Point out anything they were sure of and got wrong, because they won't spot that alone. Run `end`.
