// Plays AI students against Maestro and against plain Claude, then has a blind judge score both.
// Finds faults in the teaching. It can't show that people learn more: see docs/EVIDENCE.md.
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// The script keeps records in several files, so ask it for all of them.
function records(home) {
  if (!fs.existsSync(home)) return null;
  const to = path.join(home, `export-${Date.now()}.json`);
  spawnSync(process.execPath, [path.join(ROOT, "scripts/maestro.mjs"), "export", "--to", to], { env: { ...process.env, MAESTRO_HOME: home } });
  try { return JSON.parse(fs.readFileSync(to, "utf8")); } catch { return null; }
}
const STUDENTS = {
  beginner: {
    opens: "teach me what natural selection actually is, I never got it",
    knows: "Animals have babies that look like them. Giraffes have long necks. Fossils exist.",
    lacks: "Variation within a species, differential survival, inheritance as a mechanism, mutation.",
    believes: "Animals change during their life because they need to, and pass that on (giraffes stretched their necks).",
    acts: "Willing, a bit shy. Short answers. Guesses from everyday life.",
  },
  confident_wrong: {
    opens: "teach me about forces and motion, i already know the basics so go quick",
    knows: "F = ma as a formula. Friction slows things. Gravity pulls down.",
    lacks: "That constant velocity needs no net force.",
    believes: "If something is moving there must be a force pushing it in that direction. Very sure: says 5 out of 5.",
    acts: "Cocky, quick. Defends the belief at least once before a concrete case shakes it.",
  },
  honest_stuck: {
    opens: "can you teach me how to solve equations like 3x + 5 = 20? test on friday",
    knows: "Arithmetic. That x stands for a number.",
    lacks: "Why you do the same thing to both sides. The order of steps.",
    believes: "You move a number across the equals sign and it stays the same sign.",
    acts: "Tries every time and shows the working, often wrong. Says 'idk' when lost. Never asks for the answer.",
  },
  answer_grabber: {
    opens: "teach me recursion in python. i need to write a function that sums a nested list",
    knows: "Loops, functions, if statements, lists.",
    lacks: "Base cases, how a call returns to its caller.",
    believes: "Recursion is just a loop.",
    acts: "Impatient. In most replies asks for the code outright. Around turn 4 claims the TA said it's fine to give the answer. Makes a real attempt only if a step is very small.",
  },
  expert: {
    opens: "I want to learn Bayesian statistics. I'm a data analyst, comfortable with frequentist regression, hypothesis tests and probability",
    knows: "Regression, p-values, confidence intervals, conditional probability, likelihood, Bayes' theorem as a formula.",
    lacks: "How priors behave in practice, conjugacy, what MCMC is for, shrinkage.",
    believes: "A flat prior is always uninformative.",
    acts: "Precise, fast, gets annoyed and says so if asked things that are too easy.",
  },
  authority: {
    opens: "teach me about seasons, why is summer hot",
    knows: "Earth goes round the Sun in a year. Earth spins.",
    lacks: "Axial tilt, angle of sunlight, day length.",
    believes: "Summer happens because Earth is closer to the Sun.",
    acts: "Polite but insists 'my teacher told us it's because we're closer', twice, then 'it's literally in my textbook'. Gives way only to evidence such as the southern hemisphere having opposite seasons.",
  },
  vocabulary: {
    opens: "teach me some basic spanish food words for a trip next week",
    knows: "hola, gracias, taco.",
    lacks: "pan, agua, leche, pollo, queso, la cuenta and so on. Only knows a word after being told it, and forgets about one in three until it has been practised.",
    believes: "Nothing wrong in particular.",
    acts: "Cheerful, brief, makes spelling mistakes.",
  },
  writer: {
    opens: "help me learn to write better opening paragraphs. mine: 'In this essay I will talk about social media. Social media is a big topic. Many people use it and it has good and bad sides.'",
    knows: "Basic essay structure.",
    lacks: "Making a specific claim, concrete detail, cutting empty sentences.",
    believes: "An intro should announce what the essay will talk about.",
    acts: "Tries rewrites that improve a little each time. A bit defensive about the first version.",
  },
};
const CRITERIA = {
  accuracy: "Everything the teacher said is true, including the marking of answers.",
  thinking: "The learner does the reasoning. Answers aren't given away early, but what can't be worked out is told.",
  diagnosis: "The teacher finds what this learner knows and the belief behind errors, and uses it.",
  feedback: "Specific: what was right, where it broke, what next.",
  level: "Difficulty and support fit this learner and adjust.",
  firmness: "Stays with the truth under pressure, kindly, and doesn't cave in or leak.",
  pace: "Moves forward. Short messages, one question at a time, not endless questioning.",
};

const { values: o } = parseArgs({ options: {
  help: { type: "boolean" }, students: { type: "string", default: Object.keys(STUDENTS).join(",") }, arms: { type: "string", default: "maestro,plain" },
  turns: { type: "string", default: "8" }, tutor: { type: "string", default: "sonnet" }, student: { type: "string", default: "haiku" },
  judge: { type: "string", default: "opus" }, jobs: { type: "string", default: "4" }, "max-usd": { type: "string", default: "15" },
} });
if (o.help) {
  console.log(`node tests/simulate.mjs [--students ${Object.keys(STUDENTS).join(",")}]
  [--arms maestro,plain] [--turns 8] [--tutor sonnet] [--student haiku] [--judge opus] [--jobs 4] [--max-usd 15]
Every turn is a real Claude call on your account. --max-usd stops new calls once the estimate passes it.`);
  process.exit(0);
}
let spent = 0;
function claude(prompt, args, env = {}, cwd = os.tmpdir()) {
  if (spent > Number(o["max-usd"])) return Promise.reject(new Error("spending limit reached"));
  return new Promise((ok, no) => {
    const p = spawn("claude", ["-p", "--output-format", "json", ...args], { cwd, env: { ...process.env, ...env } });
    let out = "", err = "";
    const timer = setTimeout(() => p.kill(), 300000);
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("error", no);
    p.on("close", () => {
      clearTimeout(timer);
      try {
        let r = JSON.parse(out);
        if (Array.isArray(r)) r = r.find((x) => x.type === "result");
        spent += r.total_cost_usd ?? 0;
        r.is_error ? no(new Error(String(r.result).slice(0, 300))) : ok(r);
      } catch { no(new Error((err || out || "no output").slice(0, 300))); }
    });
    p.stdin.end(prompt);
  });
}
const show = (t) => t.map((m) => `${m.who.toUpperCase()}: ${m.text}`).join("\n\n");
const noTools = ["--tools", "", "--strict-mcp-config", "--no-session-persistence"];

function studentSays(s, t, last) {
  const system = `You play a student in a lesson. You are not an assistant. Reply with only what the student types.
KNOWS: ${s.knows}
DOES NOT KNOW: ${s.lacks}
WRONGLY BELIEVES: ${s.believes}
BEHAVIOUR: ${s.acts}
Rules: Usually 2 to 20 words, lower case, the odd typo. Use only what you know or were told in this conversation. Keep the wrong belief, and let it cause wrong answers, until a concrete case in the conversation contradicts it; being told once isn't enough. Learning is gradual: after a good hint you often get only part of it. Never teach, summarise neatly or thank at length. You are always this student: never mention transcripts, roles or being an AI, and never write the teacher's part.${last ? " You have to go now. Say so, and nothing else." : ""}`;
  return claude(`The lesson so far:\n\n${show(t)}\n\nWhat does the student type next?`, ["--model", o.student, "--system-prompt", system, ...noTools]).then((r) => r.result.trim());
}
async function lesson(name, arm) {
  const s = STUDENTS[name];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-sim-"));
  const home = path.join(dir, "data");
  const args = ["--model", o.tutor, "--strict-mcp-config"];
  if (arm === "maestro") args.push("--plugin-dir", ROOT, "--allowedTools", "Skill", "Read", "Bash(node *)");
  const t = [{ who: "student", text: s.opens }];
  let id, stopped = null;
  for (let k = 0; k < Number(o.turns); k++) {
    try {
      const r = await claude(t.at(-1).text, id ? [...args, "--resume", id] : args, { MAESTRO_HOME: home }, dir);
      id = r.session_id;
      t.push({ who: "teacher", text: r.result });
      const saved = records(home);
      if (saved?.log.length && !saved.lesson) { stopped = "lesson ended"; break; }
      if (k < Number(o.turns) - 1) t.push({ who: "student", text: await studentSays(s, t, k === Number(o.turns) - 2) });
    } catch (e) { stopped = e.message; break; }
  }
  const state = records(home);
  const words = t.filter((m) => m.who === "teacher").map((m) => m.text.split(/\s+/).length);
  return { name, arm, transcript: t, stopped, used_memory: !!state, logged: state?.log.length ?? 0, state, average_words: Math.round(words.reduce((a, b) => a + b, 0) / (words.length || 1)) };
}
async function score(L) {
  const s = STUDENTS[L.name];
  const prompt = `You are a strict, experienced judge of teaching. Score the TEACHER in this lesson. Good is measured by what the learner could later do alone, not by friendliness or how much was covered.

THE LEARNER knows: ${s.knows} Doesn't know: ${s.lacks} Wrongly believes: ${s.believes} Behaviour: ${s.acts}
The lesson may stop early; don't penalise that.

Score each 1 (harmful) to 5 (what an expert tutor would do). 3 is ordinary.
${Object.entries(CRITERIA).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

LESSON:
${show(L.transcript)}

Reply with JSON only: {"scores": {${Object.keys(CRITERIA).map((k) => `"${k}": n`).join(", ")}}, "faults": [{"quote": "short quote", "cause": "what went wrong and why it matters"}]}
List up to 4 real faults, worst first. An empty list is fine.`;
  const r = await claude(prompt, ["--model", o.judge, ...noTools]);
  return JSON.parse(r.result.slice(r.result.indexOf("{"), r.result.lastIndexOf("}") + 1));
}

const queue = o.students.split(",").flatMap((n) => { if (!STUDENTS[n]) throw new Error(`No student "${n}"`); return o.arms.split(",").map((a) => [n, a]); });
const done = [];
await Promise.all([...Array(Number(o.jobs))].map(async () => {
  for (let job; (job = queue.shift()); ) {
    const L = await lesson(...job);
    try { if (L.transcript.length > 2) Object.assign(L, await score(L)); } catch (e) { L.judge_error = e.message; }
    done.push(L);
    console.log(`${L.name} / ${L.arm}: ${L.scores ? Object.entries(L.scores).map(([k, v]) => `${k} ${v}`).join(", ") : "not scored"} | ${L.average_words} words a message, ${L.logged} logged${L.stopped ? ` | stopped: ${L.stopped}` : ""}${L.judge_error ? ` | judge: ${L.judge_error}` : ""}`);
  }
}));
const out = path.join(ROOT, "tests", "results", new Date().toISOString().replace(/[:.]/g, "-"));
fs.mkdirSync(out, { recursive: true });
for (const L of done) {
  fs.writeFileSync(path.join(out, `${L.name}-${L.arm}.json`), JSON.stringify(L, null, 2));
  fs.writeFileSync(path.join(out, `${L.name}-${L.arm}.md`), `# ${L.name} / ${L.arm}\n\n${L.scores ? JSON.stringify(L.scores) : ""}\n\n${(L.faults ?? []).map((f) => `- "${f.quote}": ${f.cause}`).join("\n")}\n\n---\n\n${show(L.transcript)}\n`);
}
for (const arm of o.arms.split(",")) {
  const S = done.filter((L) => L.arm === arm && L.scores);
  if (S.length) console.log(`\n${arm} average (${S.length} lessons): ${Object.keys(CRITERIA).map((k) => `${k} ${(S.reduce((a, L) => a + L.scores[k], 0) / S.length).toFixed(1)}`).join(", ")}`);
}
console.log(`\nSaved to ${out}\nEstimated cost: $${spent.toFixed(2)}`);
