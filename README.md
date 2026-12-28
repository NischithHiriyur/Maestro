# Maestro

**Learn any subject in Claude Code, with figures in the chat that hide the result until you've answered.**

Maestro is a plugin: an add-on that turns Claude into a teacher. You talk to it in the same box where you type to Claude. You don't need to know any programming.

![A graph of an outbreak among 1,000 people over 60 days. The number ill now rises to about 480 around day 15, then falls. The number recovered climbs to nearly 1,000.](docs/images/outbreak.png)

One person in a hundred is ill. When will the outbreak peak, and how many will be ill at once? You say what you think first. Then the curves appear, and you can change things and watch what happens.

It works the same way for a language, a period of history, a piece of music, an essay, code or maths.

![Eight white piano keys and five black ones, with three white keys numbered 1, 2 and 3.](docs/images/keyboard.png)


(Pictures here come from Maestro's own drawing code. They aren't screenshots.)

## What a lesson feels like

From a test lesson, shortened. The student here was an AI playing a student.

> **Maestro:** Picture a small pond. Tiny water fleas eat the algae, minnows eat the water fleas, and a heron eats the minnows. Suppose a disease wipes out almost all the minnows. What do you think happens to the algae? Go with your gut.
>
> **Student:** Algae would probably boom! Fewer minnows means less stuff getting eaten.
>
> **Maestro:** Your gut got the first step right: fewer minnows means more water fleas. But the water fleas are the ones eating the algae, so a flea boom likely means the algae get grazed down.
>
> Try it on a new case. In a meadow, grass is eaten by rabbits, and rabbits are eaten by foxes. A disease kills most of the foxes. What happens to the rabbits, and what happens to the grass?

## Install

You need:

- [Claude Code](https://code.claude.com/docs).
- [Node.js](https://nodejs.org) 18 or later, a free program that figures, notes and saved progress all need. Without it you can still have lessons in words.
- The Claude desktop app, up to date, to see figures. In a terminal, lessons work in words.

Open a terminal (Terminal on a Mac, PowerShell on Windows), type `claude` and press Enter. Then type these one at a time:

```
/plugin marketplace add NischithHiriyur/Maestro
/plugin install maestro@maestro
```

Then start a new session, in the terminal or in the desktop app's Code tab on the same computer, and type `teach me` and a subject. If Claude asks to run a command with `maestro.mjs` in it, that's Maestro opening or saving your records: allow it.

<details>
<summary>Figures not showing?</summary>

Update the desktop app, and check that Node.js is installed. Our figure tests pass on Claude Code 2.1.358, and most of them failed on 2.1.337. A figure takes a few seconds to appear after the message. If one can't be made, you see a line saying what it would have shown.

</details>

## Commands

| Type | To |
|---|---|
| `/maestro:teach photosynthesis` | Start or continue a lesson. "Teach me photosynthesis" works too |
| `teach me from` and the full path of a file or folder | Learn from your own notes, slides or past papers |
| `/maestro:review` | Spend about five minutes on what's due |
| `/maestro:practice` | Get mixed problems. Add `test` for a mock test |
| `/maestro:progress` | See what you've learned, what's slipping and what's next |
| `/notes` | See your plan, key points and equations (desktop app). Add a subject to see its notes |
| `end lesson` | Stop the lesson and go back to normal Claude |

## What it does

![A food web. Arrows labelled "eaten by" run from grass to rabbit and mouse, from rabbit to fox and hawk, and from mouse to hawk.](docs/images/food-web.png)

- **Figures to try things out in.** Label a picture, change a model, predict a curve, mark up text, put things in order, or build something step by step. Nothing you do on a figure is sent to Claude. You answer in the chat.
- **You think first.** You predict, try and explain. It can feel harder than reading.
- **Help comes in steps.** A nudge, a hint, one worked step, then the full solution. Showing your work gets you help sooner. Plain facts, like names and dates, it just tells you.
- **A plan for your goal.** Maestro researches a new subject on the web while you learn. Claude then makes a short plan, and later sessions carry on from it.
- **Lessons from your own files.** Give the path of your notes, slides or past papers, and the lesson follows your course: its order, its terms and its kinds of question. Web research checks them and fills gaps. See [below](#learning-from-your-own-files).
- **Ideas come back.** Reviews are spaced out over days and weeks. An idea counts as learned once you've recalled it without help on three different days and used it on one unfamiliar problem, on a later day than you learned it. Multiple choice doesn't count.
- **Notes that fill in as you learn.** A bar above the message box shows where you are, and opens your notes in the desktop app. If you hide it, `/notes` brings it back.

![A bar chart of marks in five subjects, with the average (82.2), the highest (95, Computer) and the lowest (68, History) across the top.](docs/images/bars.png)

## Learning from your own files

Type `teach me from` and the full path of a file or folder. For example:

```
teach me from "C:\Users\Sam\Documents\Biology\week 3.pdf"
```

To copy a path on Windows, right-click the file or folder and choose **Copy as path**. On a Mac, right-click it, hold the Option key and choose **Copy ... as Pathname**.

- PDFs, pictures and text files work. Save PowerPoint and Word files as PDFs first.
- One file can be up to 2.5 MB, or 0.4 MB if it's a text file. A folder can have subfolders, with up to 200 files and 25 MB in all.
- If a file is too big, split it, or save only the pages you need as a new PDF. Maestro tells you which files it couldn't use.

## What it uses

Lessons use your Claude allowance, like any chat. So does the work in the background: saving each answer, drawing figures, researching a new subject and reading your files. A big folder uses more.

To use less:

- **Choose Sonnet for lessons.** Pick it in the model menu by the message box in the desktop app, or type `/model sonnet` in a terminal. Do it before your first message, because changing model partway makes Claude read the whole chat again. Sonnet's list prices are half of Opus's (checked in December 2026). We haven't compared how well the two teach, so if explanations seem weak or wrong, try Opus.
- **Start a new chat each study day.** Your plan and progress carry over, and a long old chat costs more to continue.
- **Turn off plugins and connectors you don't need while studying.** They can add a lot to every chat before the lesson starts.

Maestro doesn't change your model for you. Its background work uses models of its own: Opus draws the figures, and Sonnet saves answers, researches and reads files.

## Your data

Your records stay on your computer, in a folder called `.maestro` in your home directory. They are sent to Claude as part of your lessons. The only other thing that goes out is web searches and page visits when a subject or a fact is looked up. The background researcher is given only the subject and your goal, and is told never to search for anything personal.

If you teach it from your own files, they are sent to Claude to be read. Maestro keeps a report of what's in them, and where the files are, with that topic's records. It doesn't copy the files, and the web researcher never sees them. Deleting the topic deletes the report.

To export or delete your records, or turn off the review reminder (at most once a day), ask in `/maestro:progress`. Uninstalling the plugin keeps your records. To remove them too, delete the `.maestro` folder.

## Development

[How Maestro was made](docs/METHODOLOGY.md) covers what was added and removed, how bugs were found, and what is still unproven.

<details>
<summary>Commands for working on Maestro</summary>

There's no build step and nothing to install. Run these in the repository folder:

```
claude --plugin-dir .                  # try it without installing
node --test tests/maestro.test.mjs     # test the record-keeping
claude plugin test .                   # test the figures and notes
claude plugin validate .               # check the plugin files
node tests/simulate.mjs --help         # AI students against Maestro; real runs use your Claude allowance
```

To keep your own records safe while testing, set `MAESTRO_HOME` to a temporary folder.

</details>

## License

[MIT](LICENSE). Review timing uses [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (MIT), included in `scripts/vendor`.
