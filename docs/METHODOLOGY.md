# How Maestro was made

This is the story behind the code: who did what, which features were added and removed, how bugs were found, and what is still unproven. The research behind the teaching is in [EVIDENCE.md](EVIDENCE.md).

It was put together from the project's saved chats, review notes, test results and code. Numbers from tests and reviews are the ones recorded at the time.

## The short version

- **The idea, direction and decisions came from one person**, the owner, [NischithHiriyur](https://github.com/NischithHiriyur). They used Maestro for their own studies and said what was wrong with it.
- **Claude, an AI, wrote the code, the teaching instructions, the tests and the documents**, including this one. It worked in Claude Code, from the owner's requests.
- **Most of the testing and all of the code reviews were done by AI too.** Several of the most important faults were found by the owner in real lessons, after every automated test had passed.
- **Nobody has measured whether Maestro helps people learn.** It hasn't been tried in a study with real learners.

Most of it was built on 19 and 20 December 2026. The first public version and most of the changes after it are from 27 December.

## How we worked

1. **Research, then a plan.** The owner's first request was to look up how people learn best, then plan a teacher around it. Each teaching rule had to point to a source. [EVIDENCE.md](EVIDENCE.md) says how closely each source was read, because some were only seen as summaries.
2. **Build something small and try it.** The first drawing window was a bare trial with the Moon's phases. It showed in minutes that dragging was slow and clicking on pictures didn't work, before any real figures depended on them.
3. **Use it for real.** The owner took lessons in circuits, piano, violin and other subjects, and reported what was slow, wrong or annoying.
4. **Fix the cause and add a test**, so that the same fault can't quietly return.
5. **Ask before anything costly or public.** The rule was that test lessons with an AI student need the owner's approval and a spending limit. Claude broke it once early on, running some without asking. Nothing was published without the owner's go-ahead.

## What was added, changed and removed

### The big changes of direction

| What we tried | What happened | What we did |
|---|---|---|
| Diagrams drawn with text characters | The owner wanted real pictures they could use | Built six kinds of interactive figure |
| A lesson window with the chat inside it | Dragging lagged, pictures couldn't be clicked, and replies waited for the drawing | Moved the talking back to the normal chat, and replaced dragging with buttons, menus and typing |
| A side panel for figures and notes | The owner said it looked poor and didn't support the teaching | Removed it. Figures now appear inside Claude's messages, and notes have their own card |
| Sending what the learner did on a figure to Claude | The owner wanted figures only for trying things out, and to talk to Claude directly | Removed it. Nothing done on a figure is sent |
| Opening with questions about goals and level | It asked a lot before giving anything back | A lesson now opens with one interesting question, and teaches something straight away |
| A figure in most messages | The owner found it too much | First we told Claude to keep one figure for each idea. It still drew one after every message, so now the code limits it too |
| Circuits as the main example | The owner said the project was too focused on them | Examples and pictures now come from many subjects. Circuits still work |
| Making a figure "twice as big" | The first version redrew the figure. The second enlarged it and passed its tests, but didn't work for the owner in the app | Removed it |

### Added along the way

- **Separate records for each subject**, after an answer about the violin was saved under circuits.
- **A background record keeper.** Saving used to happen before each reply. In a piano lesson, later replies took 11 to 15 seconds. In test lessons after the change, they took 3 to 8.
- **Web research and a lesson plan** for each new subject.
- **The lesson bar and `/notes`.**
- **One dark style for every figure**, matched to a chart the owner chose.
- **Lessons from your own files**, with web research to check them and fill gaps.
- **A stricter meaning of "learned".** The unfamiliar problem now has to be solved on a later day than the idea was taught.

### Considered, but not built

- **Versions for other AI tools.** The advice was "not yet": first find out whether Maestro helps real learners.
- **One lasting figure panel.** The advice was to reuse figures in the chat first.
- **Other ideas**, such as showing what a learner still remembers after a week. Three rounds of research and criticism produced a short list. So far only the later-day rule for "learned" has been built from it.

## How we found bugs

No single method was enough. Each one found things the others missed.

### 1. Automated tests

At the time of writing there are 203: 61 for the learning records, and 142 for figures, notes and the chat. They run in minutes and cost nothing. They check, for example, that figures don't show their answers early and that a save cut off halfway loses nothing.

They can't judge teaching, and they can't show how the desktop app really looks or behaves.

### 2. Lessons with AI students

[simulate.mjs](../tests/simulate.mjs) has one AI play a student, such as a shy beginner or someone confidently wrong, while Maestro teaches. In the first comparison, plain Claude taught the same students, and a separate AI judge scored both without being told which was which. These are averages out of 5, over six lessons each:

| | Maestro | Plain Claude |
|---|---|---|
| Student does the thinking | 4.0 | 1.7 |
| Finds misunderstandings | 3.2 | 2.0 |
| Useful feedback | 4.0 | 2.5 |
| Accuracy | 4.3 | 3.8 |

**This isn't proof that people learn more.** It was one small run, with AI students and an AI judge. It was mainly useful for finding faults. The faults were then fixed, and the full comparison wasn't run again.

Testing this way isn't free. Claude Code estimated the usage for that first round of building and testing at about $48, far more than planned. Later tests were kept small and had limits.

### 3. A tester that isn't allowed to fix anything

The owner asked for a reusable testing assistant. It gets instructions, decides in advance what counts as a pass, tries to break the thing, and reports with evidence. It never changes the project. (Its instructions aren't in this repository.)

It ran four lessons from files, with an AI as the student. The first, from a short PDF, worked, but showed four smaller teaching faults, such as asking two questions at once. The next three used a real slide deck, a scan we made ourselves and a 91-page PDF, and about $3.44 of the owner's Claude allowance. Together with free checks on files and folders, they found that:

- the saved lesson plan was deleted when web research arrived
- saving could fail through PowerShell on Windows
- a long PDF made the first reply expensive
- the limit of 2.5 MB in total was too small for many real files
- subfolders were ignored, and week 10 was read before week 2

### 4. Reviewers who don't know the project

We used reviewers from [EGM](https://github.com/google/elephant-goldfish-model), a plugin for Claude Code. Each starts fresh, without the project's history, so it can't share the builder's assumptions. Six of them read a frozen copy of the code separately. We checked their findings, most of them by making the fault happen, and listed 32 problems. All 84 tests were passing at the time. The worst were:

- an answer was lost for good if saving failed once
- an idea could count as learned when the learner had been helped
- "a + b" and "a - b" were saved as the same idea

Five AI assistants fixed these at the same time, each on its own copy. Three more reviews then found about 28 further points, **including mistakes the fixes had introduced**. Those were fixed too.

### 5. Real lessons

This found what everything else had missed:

- **A money-saving fix broke lessons from files.** To avoid the cost of long PDFs, Maestro stopped opening larger ones first on computers without a certain PDF tool. It then guessed "AP Calculus" from the file name of the owner's AP Physics C notes. All the tests passed. Now a lesson can't start from new files until Maestro has looked inside them.
- **Correct pictures were thrown away.** The check for given-away answers found the letter "D" inside the word "keyboard", so it rejected good piano pictures.
- **A wrong answer was marked right** in a violin lesson, while the figure had it correct. Claude is now told to work the answer out again when the two disagree. That makes mistakes less likely, but it can't rule them out.

### 6. A bug hunt with methods we hadn't used

An AI assistant first researched ways to test a project like this one. Then we:

- **Ran random commands against the learning records**, with thousands of simulated crashes in the middle of saving: about 33,000 commands on the version before the bug hunt, and about 13,000 after its fixes. They found no problems. To check that the test itself worked, we planted four faults in copies of the code, and it caught all four.
- **Replayed real messages from past lessons.** This showed that a question like "how did you derive J = I/A?" was treated as an answer, which opened the figure's results. It also showed that a lesson lost its notes when the chat was reopened the next day.
- **Ran two more fresh reviews**, one of them looking only for errors that fail silently. They reported 14 points. We checked each against the code and dealt with it.
- **Tried the instructions themselves.** The examples and commands in Maestro's instructions to Claude were run through the real code.

We ran eight of the new tests on the old code first, and watched all eight fail. A test that has never failed might not be testing anything.

Not every failed test was a bug. Some slow tests failed only because the computer was busy, and passed when run alone.

## Making it cheaper

The owner found that Maestro used too much of their Claude allowance. Before changing anything, we measured where the tokens went in lessons already saved. The longest one cost about $8.16 at list prices.

- **The same notes were sent again with every message.** Maestro gives Claude notes with each message, and all of them stay in the chat, so they are paid for again and again. By the end of that lesson each was about 11,000 characters. Now the reports, the plan and the saved ideas are given in full once, and after that only what changed. The help allowed, open questions, wrong beliefs and teaching rules are still sent every time, because Claude can drift from rules it isn't reminded of.
- **The record keeper read the whole list of ideas at full price each time.** The list now comes first in its request, so most of it can be reused from the last one at a much lower price.
- **Continuing an old chat is expensive.** Carrying on that lesson the next day cost about $0.94 for the first message alone. A new chat's first message cost about $0.29. Claude now suggests a new chat for the next session.

Replaying the notes from eight saved lessons through the new code made them 38% shorter in the longest lesson, 27 to 66% shorter in four others, and at most 11% shorter in three short ones. In the longest lesson we estimate that this saves about $0.50 on notes and $0.15 on record keeping, so roughly 8% of its cost. **These are estimates from replays. The change passed its automated tests, but hasn't been tried in a live lesson.** The owner chose to skip a paid test lesson, so we don't know the real saving, or whether the teaching stays as good.

We left out savings that could weaken the teaching, such as cheaper models for figures and files, and shorter rules.

A reviewer then warned that Claude could end up teaching from missing or old notes. We checked four cases: a long chat being compacted, a chat being reopened, a change of subject, and an answer that fails to save. In each, the notes are now given in full again, and automated tests cover all four. The check led to two fixes: full notes when a chat is nearly full, in case it's compacted before Claude reads them, and a corrected list when a saved idea is reworded or taken back.

**We now recommend Sonnet for lessons.** The owner chose this to save money. Sonnet's list prices are half of Opus's, and the chat itself was the biggest cost in the longest lesson, at about half of the total. We haven't compared how well the two teach, so this is a decision about cost, not a finding about quality. It's advice in the [README](../README.md#what-it-uses), and Maestro doesn't switch the model itself. Figures are still made by Opus.

## How we made decisions

For some bigger questions we used a "council": three AI advisors, one hopeful, one critical and one neutral. In the first round they didn't see each other's answers. In the second they replied to each other, and a final report said where they still disagreed. The owner made the decisions.

All the advisors and reviewers were versions of Claude, the same AI that wrote the code. They can share the same blind spots, so their agreement counts for less than agreement between different people.

## What we learned

- **Passing tests don't mean that it works.** Real use found faults that no test was looking for.
- **Fixes need reviewing too.** Some of ours caused new problems.
- **Telling an AI something isn't the same as making sure.** When asking for fewer figures didn't work, a limit in the code did.
- **Removing things helped.** The window, the panel and the bigger figures all took work to build, and Maestro is simpler without them.

## What is still unknown

- **Whether Maestro improves learning.** That needs real people and a test days or weeks later, without AI. [EVIDENCE.md](EVIDENCE.md#testing-maestro) describes one you can run on yourself.
- **How it works for other people.** The only real lessons we know of are the owner's.
- **Real scans and photos of notes.** Only a scan we made ourselves has been tried.
- **Mac and Linux.** It has only been tested on Windows.
- **The latest version in depth.** The owner tried one lesson in the desktop app. It opened with a question from their notes, drew fewer figures, and kept its place after the chat was reopened. Since then, the bigger-figure feature has been removed and the token savings [above](#making-it-cheaper) added, and those haven't been tried in a live lesson.
- **Whether Sonnet teaches as well as Opus.** We recommend it because it costs less.

Two faults are known and not fixed. Figures in older messages turn into plain words when a chat is reopened. In rare cases, an answer that saves late could bring back an older lesson summary or plan step.
