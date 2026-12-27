# Maestro

**Learn any subject in Claude Code, with figures in the chat that hide the result until you've answered.**

![A circuit with a 9 V battery and two bulbs. Bulb B1 is lit and reads 9 V, 900 mA. Bulb B2 sits behind an open switch and reads 0 V, 0 A.](docs/images/circuit.png)

Which bulb lights up? You say what you think first. Then the readings appear, and you can change things and watch what happens.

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
- [Node.js](https://nodejs.org) 18 or later, to save your progress. Without it you can still have lessons.
- The Claude desktop app, up to date, to see figures. In a terminal, lessons work in words.

In Claude Code in a terminal, type these one at a time:

```
/plugin marketplace add NischithHiriyur/Maestro
/plugin install maestro@maestro
```

Then start a new session, in the terminal or in the desktop app's Code tab on the same computer, and type `teach me` and a subject.

<details>
<summary>Figures not showing?</summary>

Update the desktop app. Our figure tests pass on Claude Code 2.1.353, and most of them failed on 2.1.337. A figure takes a few seconds to appear after the message. If one can't be made, you see a line saying what it would have shown.

</details>

## Commands

| Type | To |
|---|---|
| `/maestro:teach photosynthesis` | Start or continue a lesson. "Teach me photosynthesis" works too |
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
- **Ideas come back.** Reviews are spaced out over days and weeks. An idea counts as learned once you've recalled it without help on three different days and used it on one unfamiliar problem. Multiple choice doesn't count.
- **Notes that fill in as you learn.** A bar above the message box shows where you are, and opens your notes in the desktop app. If you hide it, `/notes` brings it back.

![A bar chart of marks in five subjects, with the average (82.2), the highest (95, Computer) and the lowest (68, History) across the top.](docs/images/bars.png)

## Your data

Your records stay on your computer, in a folder called `.maestro` in your home directory. They are sent to Claude as part of your lessons. The only other thing that goes out is web searches and page visits when a subject or a fact is looked up. The background researcher is given only the subject and your goal, and is told never to search for anything personal.

To export or delete your records, or turn off the review reminder (at most once a day), ask in `/maestro:progress`. Uninstalling the plugin keeps your records. To remove them too, delete the `.maestro` folder.

## Development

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
