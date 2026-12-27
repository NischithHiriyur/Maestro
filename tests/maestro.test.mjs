import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SCRIPT = fileURLToPath(new URL("../scripts/maestro.mjs", import.meta.url));
// Local noon on 1 March 2027 plus n days, so tests don't depend on the time zone.
const at = (n, h = 12) => new Date(2027, 2, 1 + n, h).toISOString();
const key = (n) => { const d = new Date(2027, 2, 1 + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function learner(dir = "maestro test é ") {
  const home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), dir)), "data");
  const raw = (day, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", env: { ...process.env, MAESTRO_HOME: home, MAESTRO_NOW: typeof day === "string" ? day : at(day) } });
  const run = (day, ...args) => { const r = raw(day, ...args); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const bad = (day, re, ...args) => { const r = raw(day, ...args); assert.equal(r.status, 1); assert.match(r.stderr, re); };
  const withIdea = (...extra) => { run(0, "start", "--topic", "T", ...extra); run(0, "add", "--topic", "T", "--idea", "A", "--question", "q", "--answer", "a"); return api; };
  const topic = (id) => path.join(home, "topics", id, "state.json");
  // Everything on disk, to show that nothing changed.
  const disk = () => Object.fromEntries(fs.readdirSync(home, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => [path.join(f.parentPath, f.name), fs.readFileSync(path.join(f.parentPath, f.name), "utf8")]));
  const api = { home, raw, run, bad, withIdea, topic, disk, file: path.join(home, "state.json") };
  return api;
}
const level = (r) => Number(r.help_allowed[0]);

test("learned needs three separate days and an unfamiliar problem", () => {
  const l = learner().withIdea();
  for (let k = 0; k < 5; k++) assert.equal(l.run(0, "attempt", "--idea", "i1", "--result", "right").status, "learning");
  assert.deepEqual(l.run(0, "attempt", "--idea", "i1", "--result", "right").needs, ["correct recall on 2 more days", "one unfamiliar problem solved alone"]);
  l.run(1, "attempt", "--idea", "i1", "--result", "right");
  const third = l.run(4, "attempt", "--idea", "i1", "--result", "right");
  assert.equal(third.status, "learning");
  assert.deepEqual(third.needs, ["one unfamiliar problem solved alone"]);
  assert.equal(l.run(4, "attempt", "--idea", "i1", "--result", "right", "--transfer").status, "learned");
});

test("a later miss reopens a learned idea", () => {
  const l = learner().withIdea();
  for (const d of [0, 1, 4]) l.run(d, "attempt", "--idea", "i1", "--result", "right", "--transfer");
  const miss = l.run(9, "attempt", "--idea", "i1", "--result", "wrong");
  assert.equal(miss.status, "learning");
  assert.ok(miss.reopened);
  assert.equal(l.run(9, "attempt", "--idea", "i1", "--result", "right").status, "learning", "helped on this one");
  assert.equal(l.run(10, "attempt", "--idea", "i1", "--result", "right").status, "learned");
});

test("right after help does not count", () => {
  const l = learner().withIdea();
  l.run(0, "attempt", "--idea", "i1", "--result", "stuck");
  assert.equal(l.run(0, "attempt", "--idea", "i1", "--result", "right", "--transfer").needs[0], "correct recall on 3 more days");
  assert.equal(l.run(0, "attempt", "--idea", "i1", "--result", "right").needs[0], "correct recall on 2 more days");
});

test("asking for the answer never raises help; work raises it faster", () => {
  const l = learner().withIdea();
  for (let k = 0; k < 4; k++) assert.equal(level(l.run(0, "attempt", "--idea", "i1", "--result", "demand")), 0);
  assert.equal(level(l.run(0, "attempt", "--idea", "i1", "--result", "wrong")), 1);
  const w = learner().withIdea();
  assert.equal(level(w.run(0, "attempt", "--idea", "i1", "--result", "wrong", "--work")), 2);
});

test("help always reaches the full solution and stops there", () => {
  const l = learner().withIdea();
  assert.deepEqual([0, 0, 0, 0, 0].map(() => level(l.run(0, "attempt", "--idea", "i1", "--result", "stuck"))), [1, 2, 3, 4, 4]);
});

test("gaps grow with success, and a miss comes back tomorrow", () => {
  const l = learner().withIdea();
  const next = (d) => l.run(d, "status", "--topic", "T").topics[0].ideas[0].next_review;
  l.run(0, "attempt", "--idea", "i1", "--result", "right");
  const first = next(0);
  assert.ok(first > key(0));
  const day = [...Array(30).keys()].find((n) => key(n) === first);
  l.run(day, "attempt", "--idea", "i1", "--result", "right");
  const second = [...Array(200).keys()].find((n) => key(n) === next(day));
  assert.ok(second - day > day, `second gap ${second - day} should beat first gap ${day}`);
  l.run(second, "attempt", "--idea", "i1", "--result", "wrong");
  assert.equal(next(second), key(second + 1));
});

test("there is a review just before the target date", () => {
  const l = learner().withIdea("--by", key(20));
  let d = 0, seen = [];
  while (d < 20) { l.run(d, "attempt", "--idea", "i1", "--result", "right"); const n = l.run(d, "status", "--topic", "T").topics[0].ideas[0].next_review; seen.push(n); d = [...Array(400).keys()].find((x) => key(x) === n); }
  assert.ok(seen.includes(key(19)), seen.join());
});

test("a session past midnight is one day", () => {
  const l = learner().withIdea();
  l.run(at(0, 23), "attempt", "--idea", "i1", "--result", "right");
  assert.equal(l.run(at(1, 1), "attempt", "--idea", "i1", "--result", "right").needs[0], "correct recall on 2 more days");
});

test("misconceptions return tomorrow, then a week later", () => {
  const l = learner().withIdea();
  assert.ok(l.run(0, "attempt", "--idea", "i1", "--result", "wrong", "--confidence", "5").confident_error);
  l.run(0, "misconception", "--idea", "i1", "--belief", "B", "--truth", "C");
  assert.ok(l.run(0, "recheck", "--id", "m1", "--result", "gone").not_yet);
  assert.equal(l.run(1, "due").misconceptions.length, 1);
  assert.equal(l.run(1, "recheck", "--id", "m1", "--result", "gone").passed_once.recheck_on, key(8));
  assert.equal(l.run(5, "due").misconceptions.length, 0);
  assert.equal(l.run(8, "recheck", "--id", "m1", "--result", "back").still_there.recheck_on, key(9));
  l.run(9, "recheck", "--id", "m1", "--result", "gone");
  assert.equal(l.run(16, "recheck", "--id", "m1", "--result", "gone").resolved, "B");
});

test("the closing date counts wrong beliefs too", () => {
  const l = learner().withIdea();
  l.run(0, "attempt", "--idea", "i1", "--result", "right");
  l.run(0, "misconception", "--idea", "i1", "--belief", "B", "--truth", "C");
  assert.equal(l.run(0, "end").next_review, `tomorrow (${key(1)})`);
  l.run(1, "recheck", "--id", "m1", "--result", "gone");
  assert.match(l.run(1, "due").next_review, /^(tomorrow|in \d+ days) \(/);
});

test("an answer picked from choices never counts towards learned", () => {
  const l = learner().withIdea();
  for (const d of [0, 2, 5, 9]) l.run(d, "attempt", "--idea", "i1", "--result", "right", "--choices", "--transfer");
  const out = l.run(12, "attempt", "--idea", "i1", "--result", "right", "--transfer");
  assert.notEqual(out.status, "learned");
  assert.match(l.run(12, "attempt", "--idea", "i1", "--result", "right", "--choices").next, /choices/);
  l.run(20, "attempt", "--idea", "i1", "--result", "right");
  assert.equal(l.run(30, "attempt", "--idea", "i1", "--result", "right").status, "learned");
});

test("an answer can't land on another topic's idea by accident", () => {
  const l = learner().withIdea();
  l.run(0, "start", "--topic", "U");
  l.run(0, "add", "--topic", "U", "--idea", "B", "--question", "q", "--answer", "a");
  const before = l.disk();
  l.bad(0, /Nothing was saved: i1 is "A", from "t", not "u".*i2 \(B\)/, "attempt", "--idea", "i1", "--result", "right");
  l.bad(0, /Nothing was saved/, "misconception", "--idea", "i1", "--belief", "x", "--truth", "y");
  assert.deepEqual(l.disk(), before);
  l.run(0, "attempt", "--idea", "i2", "--result", "right");
  l.run(0, "attempt", "--idea", "i1", "--topic", "T", "--result", "right"); // a mixed review names the topic
});

test("undo takes back the latest answer, and only that", () => {
  const l = learner().withIdea();
  const now = () => ({ ...JSON.parse(fs.readFileSync(l.file, "utf8")), ...JSON.parse(fs.readFileSync(l.topic("t"), "utf8")) });
  l.bad(0, /Nothing to undo/, "undo", "--idea", "i1");
  l.run(0, "attempt", "--idea", "i1", "--result", "wrong", "--work");
  const { before: _, ...idea } = now().ideas.i1;
  const { lesson, log } = now();
  l.run(1, "attempt", "--idea", "i1", "--result", "right");
  l.run(1, "undo", "--idea", "i1");
  assert.deepEqual(now().ideas.i1, idea);
  assert.deepEqual(now().lesson, lesson);
  assert.deepEqual(now().log, log);
  l.bad(1, /Nothing to undo/, "undo", "--idea", "i1");
});

test("a whole exchange is saved in one go, or not at all", () => {
  const l = learner();
  l.run(0, "start", "--topic", "T");
  const turn = (x, ...more) => spawnSync(process.execPath, [SCRIPT, "turn", ...more], { input: typeof x === "string" ? x : JSON.stringify(x), encoding: "utf8", env: { ...process.env, MAESTRO_HOME: l.home, MAESTRO_NOW: at(0) } });
  const add = [{ idea: "A", question: "q", answer: "a" }];
  const r = turn({ goal: "G", add, attempts: [{ idea: "new1", result: "wrong", work: true, confidence: null }], misconceptions: [{ idea: "new1", belief: "bees", truth: "y" }] }, "--topic", "T");
  assert.equal(r.status, 0, r.stderr);
  const { note } = JSON.parse(r.stdout);
  for (const s of ["Goal: G", "A (learning)", 'Still open: "A", 1 miss. If it\'s not right this time: 3:', "Wrong belief to watch for: bees"]) assert.ok(note.includes(s), `${s}\n${note}`);
  assert.equal(l.run(0, "brief", "--topic", "T").note, note);
  assert.equal(turn({ fix: [{ idea: "i1", statement: "A, put right", answer: "b" }] }, "--topic", "T").status, 0);
  const [fixed] = l.run(0, "brief", "--topic", "T").ideas;
  assert.deepEqual(fixed, { id: "i1", idea: "A, put right", question: "q", answer: "b" });
  const before = l.disk();
  for (const [x, re] of [
    [{ add: [{ idea: "B", question: "q", answer: "a" }], attempts: [{ idea: "i9", result: "right" }] }, /No idea/],
    [{ attempts: [{ idea: "new1", result: "right" }] }, /No idea/], [{ attempts: "x" }, /list/], ["nope", /JSON/], [{ add, attempts: [{ idea: "new1", result: "great" }] }, /must be one of/],
  ]) { const b = turn(x, "--topic", "T"); assert.equal(b.status, 1); assert.match(b.stderr, re); }
  assert.deepEqual(l.disk(), before);
  l.run(0, "end");
  assert.equal(turn({ attempts: [{ idea: "i1", result: "right" }] }, "--topic", "T", "--closing").status, 0);
  assert.equal(l.run(0, "status").lesson_in_progress, null);
  assert.equal(turn({ attempts: [{ idea: "i1", result: "right" }] }).status, 0, "a mixed review needs no topic");
});

test("research waits for a plan, then the plan takes over", () => {
  const l = learner();
  l.run(0, "start", "--topic", "T");
  const send = (verb, input) => spawnSync(process.execPath, [SCRIPT, verb, "--topic", "T"], { input, encoding: "utf8", env: { ...process.env, MAESTRO_HOME: l.home, MAESTRO_NOW: at(0) } });
  assert.equal(l.run(0, "brief", "--topic", "T").researched, false);
  assert.equal(send("research", "  ").status, 1);
  send("turn", JSON.stringify({ plan: ["Made too early"] }));
  const r = JSON.parse(send("research", "Found: ümlaut facts").stdout);
  assert.equal(r.researched, true);
  assert.match(r.note, /make the lesson plan[^]*<research>\nFound: ümlaut facts\n<\/research>/);
  for (const plan of ["x", [], [1], Array(16).fill("s")]) assert.equal(send("turn", JSON.stringify({ plan })).status, 1);
  const p = JSON.parse(send("turn", JSON.stringify({ plan: ["First", "Second"] })).stdout).note;
  assert.match(p, /Lesson plan: 1\. First \(you are here\) 2\. Second/);
  assert.ok(!p.includes("<research>"), "only sent until there's a plan");
  assert.equal(send("turn", JSON.stringify({ plan_step: 3 })).status, 1);
  assert.match(JSON.parse(send("turn", JSON.stringify({ plan_step: 2 })).stdout).note, /2\. Second \(you are here\)/);
  const again = l.run(1, "start", "--topic", "T").topic;
  assert.deepEqual([again.plan, again.planStep, again.research], [["First", "Second"], 2, "Found: ümlaut facts"]);
});

test("notes collect a summary, equations and points, and leave out what is still open", () => {
  const l = learner();
  l.run(0, "start", "--topic", "T");
  const send = (input, status = 0) => {
    const r = spawnSync(process.execPath, [SCRIPT, "turn", "--topic", "T"], { input: JSON.stringify(input), encoding: "utf8", env: { ...process.env, MAESTRO_HOME: l.home, MAESTRO_NOW: at(0) } });
    assert.equal(r.status, status, r.stderr);
    return status ? null : JSON.parse(r.stdout).notes;
  };
  const eq = { math: "V = I × R", means: "volts" };
  let n = send({ summary: "So far.", equations: [eq, eq, { math: "P = V × I" }], add: [{ idea: "Loops share voltage", question: "q", answer: "a", kind: "fact" }], attempts: [{ idea: "new1", result: "wrong" }], misconceptions: [{ idea: "new1", belief: "b", truth: "Not used up" }] });
  assert.equal(n.summary, "So far.");
  assert.deepEqual(n.equations.map((e) => e.math), ["V = I × R", "P = V × I"]);
  assert.deepEqual([n.points, n.watch], [[], []], "they're still working that one out");
  n = send({ equations: [{ id: "e1", means: "voltage" }, { id: "e2", remove: true }], attempts: [{ idea: "i1", result: "right" }] });
  assert.deepEqual(n.equations, [{ math: "V = I × R", means: "voltage" }]);
  assert.deepEqual([n.points[0].text, n.watch], ["Loops share voltage", ["Not used up"]]);
  for (const bad of [{ summary: "x".repeat(601) }, { equations: [{}] }, { equations: [{ id: "e9", math: "x" }] }]) send(bad, 1);
  assert.equal(l.run(0, "brief", "--topic", "T").notes.isDue, false);
  assert.equal(l.run(30, "brief", "--topic", "T").notes.isDue, true);
});

test("an interrupted lesson resumes, and ended ones don't", () => {
  const l = learner().withIdea();
  l.run(0, "attempt", "--idea", "i1", "--result", "wrong", "--work");
  assert.equal(l.run(1, "start", "--topic", "t").resumed_unfinished_lesson, true);
  assert.equal(level(l.run(1, "attempt", "--idea", "i1", "--result", "demand")), 2, "help level survives");
  assert.equal(l.run(1, "end").ended, true);
  assert.equal(l.run(1, "start", "--topic", "T").resumed_unfinished_lesson, false);
});

test("a damaged file falls back to the backup and keeps the damaged copy", () => {
  const l = learner().withIdea();
  l.run(0, "attempt", "--idea", "i1", "--result", "right");
  fs.writeFileSync(l.file, "{ not json");
  assert.match(l.run(0, "status").notice, /backup/);
  assert.equal(l.run(0, "attempt", "--idea", "i1", "--result", "right").idea, "i1");
  assert.ok(fs.readdirSync(l.home).some((f) => f.includes("damaged")));
  fs.writeFileSync(l.file, "x"); fs.writeFileSync(path.join(l.home, "state.backup.json"), "x");
  l.bad(0, /can't be read/, "start", "--topic", "New");
  assert.equal(fs.readFileSync(l.file, "utf8"), "x", "must not overwrite");
});

test("each topic has its own folder, and a lesson touches only that one", () => {
  const l = learner().withIdea();
  assert.deepEqual(l.run(0, "start", "--topic", "Con").other_topics, ["T"]);
  assert.ok(!("other_topics" in l.run(0, "start", "--topic", "Con")), "only for a new topic"); // "con" is not allowed as a folder name on Windows
  l.run(0, "add", "--topic", "Con", "--idea", "B", "--question", "q", "--answer", "a");
  const t = fs.readFileSync(l.topic("t"), "utf8");
  l.run(0, "attempt", "--idea", "i2", "--result", "right");
  assert.equal(fs.readFileSync(l.topic("t"), "utf8"), t);
  assert.ok(!t.includes('"B"'));
  assert.deepEqual(l.run(1, "due").ideas.map((i) => i.id), ["i1"], "reviews still look at every topic");
  assert.deepEqual(l.run(9, "due").ideas.map((i) => i.id), ["i1", "i2"]);
  // A damaged topic comes back from its own backup. The other one isn't touched.
  l.run(1, "attempt", "--idea", "i1", "--topic", "T", "--result", "right");
  fs.writeFileSync(l.topic("t"), "{ no");
  assert.match(l.run(1, "start", "--topic", "T").notice, /backup/);
  fs.writeFileSync(l.topic("t"), "x"); fs.writeFileSync(l.topic("t").replace(".json", ".backup.json"), "x");
  const before = l.disk();
  l.bad(1, /can't be read/, "start", "--topic", "T");
  assert.deepEqual(l.disk(), before);
});

test("records from the old single file are split up without losing anything", () => {
  const l = learner().withIdea();
  l.run(0, "attempt", "--idea", "i1", "--result", "wrong");
  l.run(0, "misconception", "--idea", "i1", "--belief", "x", "--truth", "y");
  l.run(0, "start", "--topic", "U");
  l.run(0, "add", "--topic", "U", "--idea", "B", "--question", "q", "--answer", "a");
  l.run(0, "attempt", "--idea", "i2", "--result", "right");
  const out = (name) => { const to = path.join(path.dirname(l.home), name); l.run(0, "export", "--to", to); return JSON.parse(fs.readFileSync(to, "utf8")); };
  const all = out("a.json");
  const old = JSON.stringify({ ...all, version: 1 });
  fs.rmSync(l.home, { recursive: true }); fs.mkdirSync(l.home);
  fs.writeFileSync(l.file, old); fs.writeFileSync(path.join(l.home, "state.backup.json"), old);
  l.run(0, "reminders", "on");
  assert.deepEqual(out("b.json"), all);
  assert.equal(fs.readFileSync(path.join(l.home, "state.old.json"), "utf8"), old, "the old file is kept");
  assert.ok(!("ideas" in JSON.parse(fs.readFileSync(l.file, "utf8"))));
  // Cut short before the main file was replaced: the old file is still there beside the folders.
  fs.writeFileSync(l.file, old);
  assert.deepEqual(out("c.json"), all);
  l.run(0, "forget", "--topic", "T", "--yes");
  assert.ok(!Object.values(l.disk()).some((text) => text.includes('"A"')), "a deleted topic is gone from every file");
  assert.deepEqual(Object.keys(out("d.json").ideas), ["i2"]);
});

test("commands running at once don't lose records", async () => {
  const l = learner(); l.run(0, "start", "--topic", "T");
  await Promise.all([...Array(8).keys()].map((n) => new Promise((ok, no) => spawn(process.execPath, [SCRIPT, "add", "--topic", "T", "--idea", `idea ${n}`, "--question", "q", "--answer", "a"], { env: { ...process.env, MAESTRO_HOME: l.home } }).on("exit", (c) => (c ? no(new Error(`exit ${c}`)) : ok())))));
  assert.equal(l.run(0, "status").topics[0].new, 8);
});

test("other scripts, odd names and quotes work", () => {
  const l = learner();
  for (const t of ["日本語", "constructor", "__proto__", "C++ & \"friends\""]) {
    assert.equal(l.run(0, "start", "--topic", t).new_topic, true, t);
    assert.equal(l.run(0, "start", "--topic", t).new_topic, false, t);
  }
});

test("bad input is refused clearly and changes nothing", () => {
  const l = learner().withIdea();
  const before = l.disk();
  l.bad(0, /not a real date/, "start", "--topic", "T", "--by", "2027-02-30");
  l.bad(0, /No idea/, "attempt", "--idea", "i99", "--result", "right");
  l.bad(0, /must be one of/, "attempt", "--idea", "i1", "--result", "great");
  l.bad(0, /1 to 5/, "attempt", "--idea", "i1", "--result", "right", "--confidence", "9");
  l.bad(0, /Nothing was added/, "add", "--topic", "T", "--idea", "ok", "--question", "q", "--answer", "a", "--idea", "half");
  l.bad(0, /Unknown option/, "due", "--wat", "1");
  l.bad(0, /Commands:/, "toString");
  assert.deepEqual(l.disk(), before);
});

test("practice keeps word lists apart from mixed problems", () => {
  const l = learner().withIdea();
  l.run(0, "add", "--topic", "T", "--idea", "mesa", "--question", "q", "--answer", "a", "--kind", "vocabulary");
  assert.equal(l.run(0, "pick").mixed.length, 0, "nothing practised yet");
  for (const i of ["i1", "i2"]) l.run(0, "attempt", "--idea", i, "--result", "right");
  const p = l.run(0, "pick");
  assert.deepEqual([p.mixed.map((i) => i.id), p.keep_together.map((i) => i.id)], [["i1"], ["i2"]]);
});

test("the reminder shows once a day, only when due, and can be turned off", () => {
  const l = learner();
  assert.equal(l.raw(0, "remind").stdout, "");
  assert.ok(!fs.existsSync(l.home), "does not create files");
  l.withIdea();
  assert.equal(l.raw(0, "remind").stdout, "");
  assert.match(JSON.parse(l.raw(2, "remind").stdout).systemMessage, /1 idea is ready/);
  assert.equal(l.raw(2, "remind").stdout, "");
  l.run(3, "reminders", "off");
  assert.equal(l.raw(3, "remind").stdout, "");
  fs.writeFileSync(l.file, "x");
  assert.equal(l.raw(4, "remind").status, 0);
});

test("export and delete", () => {
  const l = learner().withIdea();
  const to = path.join(path.dirname(l.home), "out.json");
  l.run(0, "export", "--to", to);
  l.bad(0, /already exists/, "export", "--to", to);
  l.bad(0, /add --yes/, "forget", "--topic", "T");
  l.run(0, "start", "--topic", "Other");
  l.run(0, "forget", "--topic", "T", "--yes");
  assert.deepEqual(l.run(0, "status").topics.map((t) => t.topic), ["Other"]);
  fs.writeFileSync(path.join(l.home, "mine.txt"), "keep");
  l.bad(0, /add --yes/, "forget", "--everything");
  l.run(0, "forget", "--everything", "--yes");
  assert.deepEqual(fs.readdirSync(l.home), ["mine.txt"]);
  assert.equal(l.run(0, "status").topics.length, 0);
});
