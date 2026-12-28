# Changelog

## 0.2.0 - 2026-12-27

- **Lessons from your own files.** Say `teach me from` and the path of your notes, slides or past papers. Maestro looks inside before it chooses a subject or asks anything, reads the rest in the background, plans the lesson around them, and uses web research to check them and fill gaps. `/maestro:practice` matches their style too. Folders can have subfolders, up to 200 files and 25 MB in all, with 2.5 MB for one file.
- **Past papers stay yours to solve.** Maestro teaches with a similar question first, then lets you try the real one alone.
- **Answers are saved more reliably.** One that can't be saved is kept and tried again, and the lesson bar shows how many are waiting.
- **"Learned" is stricter.** An answer you got after a hint no longer counts as recalled without help, an unfamiliar problem counts only on a later day than you learned the idea, and an idea you miss always comes back the next day.
- **Mock tests are recorded question by question.**
- **You can switch subject, add files, or ask for a review in the middle of a lesson.**
- **Figures only when they're needed.** After one, your next few answers bring no new or changed figure unless you ask to see something. A changed figure takes the old one's place.
- **A lesson carries on when you reopen its chat**, with its notes, bar and saving.
- **Your messages are read more carefully.** Asking "why is that?" or "how do I do this?" no longer opens a figure's answers, and "idk, maybe 3?" counts as an answer.
- **A figure that couldn't be made can be tried again**, and ones that would have given the answer away or couldn't be solved are refused.
- **Lessons use fewer tokens.** Research, your files' report, the plan and your saved ideas are given to Claude once in a chat instead of with every message, and saving an answer reuses what it read last time. At the end of a lesson, Claude suggests a new chat for the next one, which costs less than a long old one.
- **The README recommends Sonnet for lessons**, because it costs less than Opus. How well the two teach hasn't been compared. A new page, `docs/METHODOLOGY.md`, tells how Maestro was made and what's still unproven.
- **Less about circuits.** Examples and figures now draw on many subjects, and the special instructions for circuits are only used when a figure needs them.

## 0.1.0 - 2026-12-27

The first release.

- **Lessons in any subject.** `/maestro:teach` opens with a question, finds out what you know from your answers, and gives help in steps instead of handing over the solution.
- **Reviews, practice and progress.** `/maestro:review` brings back what's due, `/maestro:practice` sets mixed problems or a mock test, and `/maestro:progress` shows what you've learned and what's slipping.
- **A strict idea of "learned".** An idea counts once you've recalled it without help on three different days and used it on one unfamiliar problem.
- **Figures in the chat**, in the Claude desktop app: pictures, working models, graphs, texts to mark, things to sort and things to build. Results stay hidden until you answer. In a terminal, lessons work in words.
- **A lesson bar and notes.** A bar above the message box shows where you are. In the desktop app, it and `/notes` open your plan, a summary, equations and key points.
- **Research for new subjects.** A subagent looks the subject up on the web in the background, and Claude plans the lesson from what it finds.
- **Records on your own computer**, which you can export or delete.
