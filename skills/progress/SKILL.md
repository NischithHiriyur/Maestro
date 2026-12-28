---
name: progress
description: Show what the learner has learned with Maestro, what is slipping and what to do next, or export, delete, or change settings for their learning records. Use for "how am I doing with my studies", "what have I learned", "turn off review reminders", "delete my learning data". Not for progress on code, tasks or projects.
argument-hint: "[topic]"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro.mjs" *) PowerShell(node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro.mjs" *)
---

# Progress

Request: $ARGUMENTS

Script: `node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro.mjs" <command>`. If one shell refuses it, use the other (Bash or PowerShell). These commands are fine during a lesson too.

Run `status`. What's missing on each idea comes only from `status --topic 'T'`: run that for the topic they ask about, or the one they're learning now. Then tell them, briefly:
- **Learned**: recalled without help on three different days, and used on one unfamiliar problem on a later day than it was taught.
- **On the way**: what's missing, in plain words ("one more day", "a problem you haven't seen before").
- **Wrong ideas to watch**, if any.
- **How well they judge themselves**: how often "sure" answers were wrong. Leave this out if there are fewer than 10.
- **One** next step, and offer to start it now.

Use a small table only if there are several topics. Don't inflate it: "learning" is not "learned". If there's nothing yet, offer to teach something.

## Their data
- Export: `export --to 'file.json'`
- Reminders: `reminders on` or `reminders off`
- Delete: `forget --topic 'T' --yes`, or `forget --everything --yes`. This can't be undone, so say exactly what will go, offer an export, and get a clear yes first. If it's the subject of the lesson running now, run `end --topic 'T'` before you delete it.
