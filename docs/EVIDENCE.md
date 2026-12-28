# The evidence behind Maestro

What each teaching rule rests on, how strong it is, and how closely we read the source. Corrections are welcome.

**Maestro itself has not been shown to improve learning.** The studies below tested techniques and other tutors. See [Testing Maestro](#testing-maestro).

**How closely read:** **Full** = most of the paper. **Part** = some of the paper's own text, such as the abstract or a key table. **Second-hand** = search extracts or another author's summary only. Check the paper before citing it.

Effect sizes (d, g) are in standard deviations. Averages hide a lot: most of these vary widely by learner, subject and study quality, and classroom effects tend to be smaller than lab ones.

## Why a tutor needs limits

| Finding | What we do | Source | Read |
|---|---|---|---|
| With plain ChatGPT, students did 48% better in practice and 17% worse on a later exam without it. A guarded version raised practice scores 127% and matched the control group on the exam. One school, maths | Help is limited until they try | [Bastani et al. 2025](https://papers.ssrn.com/abstract=4895486) | Second-hand |
| A structured AI tutor beat an active-learning class in less time (median 49 minutes). Harvard physics, two topics, short-term test, with expert-written answers supplied | One step at a time, work out answers first | [Kestin et al. 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/) | Full |
| In a trial of 6,000+ pupils, AI help inside mastery practice gave about 3 points on practised material a week later (marginally significant), and nothing on unpractised material. Three correct in a row did not by itself improve the later test | A streak in one sitting never counts as learned | [Oreopoulos et al. 2026](https://edworkingpapers.com/ai26-1552) (working paper) | Part |
| A prompt alone didn't reliably stop a tutor leaking answers. With code limits and several fixes, compliance went from 77% to 100%. Scripted personas, about two dozen turns, no human students | The script sets the help limit. Shown work raises it | [Pisan 2026](https://arxiv.org/abs/2608.12292) (preprint) | Part |
| Teaching failures rose from 17.7% to 77.8% over long AI chats | Rules are re-sent with every message in a lesson | [SafeTutors 2026](https://arxiv.org/abs/2603.17373) (preprint) | Part |
| AI tutors give way to authority, emotion and changes of framing | [holding-the-line.md](../skills/teach/references/holding-the-line.md) | [Kasneci & Kasneci 2026](https://arxiv.org/abs/2605.14604) | Part |

## Remembering

| Finding | What we do | Source | Read |
|---|---|---|---|
| Of ten study techniques, spacing (d = 0.85) and self-testing (d = 0.74) came top. Mostly factual learning | Recall in every loop, scheduled reviews | [Donoghue & Hattie 2021](https://www.frontiersin.org/articles/10.3389/feduc.2021.581216/full) | Part |
| The best gap between sessions grows with how long you need to remember | Growing gaps, with a review just before the target date | [Cepeda et al. 2008](https://pubmed.ncbi.nlm.nih.gov/19076480/) | Second-hand |
| Recalling until correct, then again in three or more sessions on different days, raised exam scores by about 10% | "Learned" needs three separate days | [Rawson et al. 2013](https://doi.org/10.1007/s10648-013-9240-4), [educators' guide](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-successive-relearning-dunlosky-greve-badali-wissman-rawson.pdf) | Part (guide) |
| Testing carries over to new situations (d = 0.40), but may not when practice is narrow. It's more likely with elaborated practice and good initial recall | Varied questions, "why", and one unfamiliar problem | [Pan & Rickard 2018](https://sc-pan.github.io/pdf/PR_2018.pdf) | Part |

The review timing comes from [FSRS](https://github.com/open-spaced-repetition/ts-fsrs), an open-source scheduler. The exact rule (three days, plus one unfamiliar problem on a later day than it was taught) is **our judgement**, based on the studies above.

## Understanding

| Finding | What we do | Source | Read |
|---|---|---|---|
| Students learned about as well when tutors prompted as when they explained | Short explanations, more questions | [Chi et al. 2001](https://doi.org/10.1207/s15516709cog2504_1) | Second-hand |
| Explaining to yourself helps (g = 0.55) | "Why does that work?" and explain-it-back | [Bisra et al. 2018](https://doi.org/10.1007/s10648-018-9434-x) | Second-hand |
| Comparing cases side by side helps (d = 0.50) | Contrasting examples | [Alfieri et al. 2013](https://www.lrdc.pitt.edu/Schunn/papers/ContrastingCasesMeta-AlfieriEtAl2013.pdf) | Second-hand |
| Novices do better with more support (d = 0.51), advanced learners with less (d = −0.43) | Support fades with skill | [Tetzlaff et al. 2025](https://doi.org/10.1016/j.learninstruc.2025.102142) | Second-hand |
| Problem first, teaching second helps overall (g = 0.36), but the reverse was true for younger children | Used once they have some background | [Sinha & Kapur 2021](https://doi.org/10.3102/00346543211019105) | Second-hand |
| Questions before teaching help with what was asked (g = 0.54), hardly with the rest (g = 0.04) | Few opening questions, on the main ideas | [Prequestion meta-analysis 2024](https://doi.org/10.3758/s13423-023-02353-8) | Second-hand |
| Mixing helps overall (g ≈ 0.42), but hurt word learning (g = −0.39) | Mix problem types, not word lists | [Brunmair & Richter 2019](https://pubmed.ncbi.nlm.nih.gov/31556629/) | Second-hand |
| School science students learned more with interactive simulations than with similar teaching without them (g = 0.62), and more again when the simulation came with support such as guidance and feedback (g = 0.49) | Working models drawn in the chat, usually with a question to answer first | [D'Angelo et al. 2014](https://www.sri.com/wp-content/uploads/2021/12/simulations-for-stem-learning-brief.pdf). School-age science and maths only | Part |
| Moving pictures beat still ones, but only a little (g = 0.23) | Movement only where something really changes | [Castro-Alonso et al. 2019](https://doi.org/10.1007/s10648-019-09469-1) | Part |
| Different kinds of knowledge are learned by different processes | Method follows the kind of knowledge | [Koedinger et al. 2012](https://kilthub.cmu.edu/articles/journal_contribution/The_knowledge-learning-instruction_framework_bridging_the_science-practice_chasm_to_enhance_robust_student_learning_/6470522) (a framework, not a trial) | Second-hand |

## Feedback and mistakes

| Finding | What we do | Source | Read |
|---|---|---|---|
| Feedback rich in information works best (d = 0.99), then simple correction (d = 0.46), then rewards and punishment (d = 0.24) | Say what was right, what broke, what next | [Wisniewski et al. 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC6987456) | Full |
| Naming and refuting a wrong idea helps (g = 0.41). Mostly about written texts | Name it, break it, rebuild it | [Schroeder & Kucera 2022](https://link.springer.com/article/10.1007/s10648-021-09656-z) | Second-hand |
| Confident errors are corrected well at first, but are likelier than others to return | Recheck the next day and a week later | [Butler et al. 2011](https://pubmed.ncbi.nlm.nih.gov/21989771/) | Second-hand |

## Motivation and coming back

| Finding | What we do | Source | Read |
|---|---|---|---|
| Feeling competent is the strongest predictor of self-driven motivation, then autonomy. Mostly correlational | Winnable steps, real choices, honest progress | [Bureau et al. 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8935530) | Part |
| Students felt they learned more from lectures, but scored higher after active learning | Judge by later tests, not by feel | [Deslauriers et al. 2019](https://kellymiller.scholars.harvard.edu/publications/measuring-actual-learning-versus-feeling-learning-response-being-actively) | Second-hand |
| At scale, planning nudges raised early engagement in online courses but not completion | One quiet reminder a day at most, which can be turned off. Reviews start at once and stay short | [Kizilcec et al. 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7334459) | Full |

Aiming for about 80% right is a rule of thumb from classroom observation, popularised by [Rosenshine](https://www.innerdrive.co.uk/blog/guide-rosenshine-10-principles/). It isn't a precise target.

## Claims we don't make

- **"Two sigma."** Bloom's famous tutoring result hasn't held up. A later review put human tutoring at 0.79 and intelligent tutoring software at 0.76 ([VanLehn 2011](https://eric.ed.gov/?id=EJ946764), abstract read).
- **Learning styles.** Matching teaching to a "style" has little reliable support. One 2024 analysis found a small average benefit (g = 0.31) but called it too weak and inconsistent to act on ([Clinton-Lisell & Litzinger 2024](https://www.frontiersin.org/articles/10.3389/fpsyg.2024.1428732/full), second-hand); a 2025 review put it at d = 0.04 ([link](https://link.springer.com/article/10.1007/s10648-025-10002-w), second-hand).

## Testing Maestro

- `node --test tests/maestro.test.mjs` checks the record-keeping.
- `tests/simulate.mjs` plays AI students against Maestro and against plain Claude, and a blind judge scores both. This finds faults. It **can't** show that people learn more: AI students rarely make the mistakes real ones do ([Simulated Students in Tutoring Dialogues, 2026](https://arxiv.org/abs/2601.04025v1)), and the judge is an AI too.
- What would count is people's scores on a delayed test, taken without AI. You can run that on yourself:
  1. Pick two topics of similar size that are equally new to you. Have someone else write a short test for each, or use published ones.
  2. Flip a coin: one with Maestro, one your usual way. Spend equal time on each.
  3. Take both tests after 7 days and again after 30, with no notes and no AI.

  One person is an anecdote. If you try it, please share the result either way.
