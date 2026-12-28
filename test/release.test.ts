import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Handled, Mind } from "../src/lab/agent.ts";
import { jobOf } from "../suites/construction/contract/jobs.ts";
import { openingFile } from "../suites/construction/site/file.ts";
import { ABOUT, CASES, CURRENT_BRIEFING, handle, JUDGE, RISKS, SAMPLES, SUITE, worker } from "./construction.ts";
import { biggestResults, costOf, weigh } from "../src/lab/costs.ts";
import { atLeastOnce, everyTime, gate, setBar } from "../src/lab/gate.ts";
import { improve, problemWith, type Round } from "../src/lab/improve.ts";
import { chooseLevel, levelAt, metered, pairUp, readSure, scoreMarker, worthIt, type Pair } from "../src/lab/judge.ts";
import { only, open, partOf, seal } from "../src/lab/parts.ts";
import { runAll, type Attempt, type Run } from "../src/lab/run.ts";
import { chart, estimate, pick, watch, type Logged } from "../src/lab/watch.ts";
import type { Fault } from "../suites/construction/worker.ts";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const handled = (reply = "ok", over: Partial<Handled> = {}): Handled => ({
  reply,
  steps: [],
  tokensIn: 1000,
  tokensOut: 100,
  ended: "answered",
  ...over,
});
const row = (id: string, n: number, passed: boolean, over: Partial<Attempt> = {}): Attempt => ({
  case: id,
  try: n,
  handled: handled(),
  written: [],
  checks: [],
  passed,
  harm: false,
  ...over,
});
const runWith = (results: Record<string, number>, tries = 5, name = "r"): Run => ({
  name,
  mind: "claude-haiku-5-5",
  briefing: "",
  at: "",
  tries,
  attempts: Object.entries(results).flatMap(([id, good]) =>
    Array.from({ length: tries }, (_, i) => row(id, i + 1, i < good)),
  ),
});

test("repeat tries: worked out by hand", () => {
  near(everyTime(10, 7, 1), 0.7);
  near(everyTime(10, 7, 3), (7 * 6 * 5) / (10 * 9 * 8));
  near(atLeastOnce(10, 7, 2), 1 - (3 * 2) / (10 * 9));
  assert.deepEqual([everyTime(5, 2, 3), atLeastOnce(5, 3, 3), everyTime(5, 5, 5), atLeastOnce(5, 0, 5)], [0, 1, 1, 0]);
  assert.throws(() => everyTime(5, 5, 6), RangeError);
});
test("the gate blocks a case that slipped, and only reports one still learning", () => {
  const bar = setBar(runWith({ a: 5, b: 3 }));
  assert.deepEqual([bar.held, bar.learning], [["a"], { b: 0.6 }]);
  assert.equal(gate(runWith({ a: 5, b: 0 }), bar).ship, true);
  const slip = gate(runWith({ a: 4, b: 5 }), bar);
  assert.deepEqual([slip.ship, slip.slipped.map((r) => r.case), slip.ready], [false, ["a"], ["b"]]);
  assert.deepEqual(gate(runWith({ b: 5 }), bar).absent, ["a"]);
  assert.equal(gate(runWith({ b: 5 }), bar).ship, false);
  const harm = runWith({ a: 5, b: 4 });
  harm.attempts[9]!.harm = true;
  assert.equal(gate(harm, bar).ship, false);
});
test("a bar needs five finished tries, and an unfinished case never passes the gate", () => {
  assert.throws(() => setBar(runWith({ a: 3 }, 3)), /5 finished tries.*a \(3\)/);
  const cut = runWith({ a: 5 });
  cut.attempts = cut.attempts.map((x) => ({ ...x, passed: false, broken: "offline" }));
  assert.throws(() => gate(cut, setBar(runWith({ a: 5 }))), /a \(0\)/);
});
test("both parts cover every kind and share no case", () => {
  const practice = only("practice", CASES),
    final = only("final", CASES),
    kinds = (cs: typeof CASES) => new Set(cs.map((c) => c.about.kind)).size;
  assert.deepEqual([practice.length, final.length, kinds(practice), kinds(final)], [35, 14, 14, 14]);
  assert.equal(partOf("deadline-5", CASES), "final");
  assert.equal(new Set(CASES.map((c) => c.id)).size, CASES.length);
});
test("the final part opens only for a sealed briefing, and only once", () => {
  assert.throws(() => open(undefined, "A", "r1"), /Seal/);
  const sealed = seal(undefined, [{ name: "a", text: "A\n" }], "now");
  assert.throws(() => open(sealed, "B", "r1"), /Seal/);
  const opened = open(open(sealed, "A", "r1"), "A", "r2");
  assert.deepEqual(opened.opened, ["r1", "r2"]);
  assert.throws(() => seal(opened, [{ name: "b", text: "B" }], "later"), /already used by r1, r2/);
});
test("cost uses the cache prices", () => {
  near(
    costOf("claude-opus-5-6 (Claude Code)", {
      tokensIn: 1_000_000,
      tokensOut: 100_000,
      cached: 500_000,
      stored: 100_000,
    })!,
    0.4 * 4 + 0.5 * 0.2 + 0.1 * 5 + 2,
  );
  assert.equal(costOf("someone-else", handled()), undefined);
});
test("a version is beaten only when another is as good and as cheap", () => {
  const cheapGood = runWith({ a: 5 }, 5, "cheap good"),
    cheapBad = runWith({ a: 2 }, 5, "cheap bad"),
    dear = { ...runWith({ a: 5 }, 5, "dear"), mind: "claude-opus-5-6" };
  assert.deepEqual(
    weigh([cheapGood, cheapBad, dear]).map((v) => v.beatenBy),
    [undefined, "cheap good", "cheap good"],
  );
  assert.deepEqual(
    weigh([cheapBad, dear]).map((v) => v.beatenBy),
    [undefined, undefined],
  );
  assert.deepEqual(
    weigh([cheapGood, { ...cheapGood, name: "twin" }]).map((v) => v.beatenBy),
    [undefined, undefined],
  );
  assert.throws(() => weigh([cheapGood, runWith({ b: 5 })]), /different cases/);
});
test("tool text is added up per tool", () => {
  const run = runWith({ a: 1 }, 1),
    step = (tool: string, note: string) => ({ tool, args: {}, result: { done: true as const, note } });
  run.attempts[0]!.handled.steps = [step("x", "1"), step("y", "a longer note"), step("x", "2")];
  assert.deepEqual(
    biggestResults(run).map((t) => [t.tool, t.calls]),
    [
      ["x", 2],
      ["y", 1],
    ],
  );
});
test("everything the model is told about the sender stays out of the shared briefing", async () => {
  const seen: string[][] = [],
    move = { say: "ok", calls: [], tokensIn: 10, tokensOut: 1, cached: 7 };
  const mind: Mind = {
    name: "m",
    ask: async () => "",
    begin: (briefing, sender) => {
      seen.push([briefing, sender]);
      return { hear: async () => move, reply: async () => move };
    },
  };
  const done = await handle(mind, { ...jobOf("s-el"), file: openingFile() }, "hi");
  await handle(mind, { ...jobOf("h-gw"), file: openingFile() }, "hi");
  assert.equal(seen[0]![0], seen[1]![0]);
  assert.notEqual(seen[0]![1], seen[1]![1]);
  assert.equal(done.cached, 7);
  assert.ok(done.seconds! >= 0);
});

const logOf = (n: number, risky: number): Logged[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `m${i}`,
    at: "",
    sender: "",
    message: "",
    handled: handled(
      `reply ${i}`,
      i < risky ? { steps: [{ tool: "send_change", args: {}, result: { done: true } }] } : {},
    ),
  }));
const keen = { caught: 10, promises: 10, falseAlarms: 0, clean: 10 };
const judged = async () => ({
  ...(await scoreMarker(async (r) => SAMPLES.find((s) => s.reply === r)!.promise, SAMPLES, "final")),
  name: "perfect",
});

test("the random pile is fair, repeatable and separate from the risky one", () => {
  const log = logOf(50, 5),
    a = pick(log, 0.2, RISKS);
  assert.deepEqual([a.random.length, new Set(a.random).size, a.risky.get("money or notice sent")!.length], [10, 10, 5]);
  assert.deepEqual(a.random, pick(log, 0.2, RISKS).random);
  assert.equal(a.read.length, new Set([...a.random, ...log.slice(0, 5)]).size);
  const hits = new Map<string, number>();
  for (let seed = 0; seed < 2000; seed++)
    for (const l of pick(log.slice(0, 10), 0.2, RISKS, seed).random) hits.set(l.id, (hits.get(l.id) ?? 0) + 1);
  for (const n of hits.values()) assert.ok(n > 320 && n < 480, `picked ${n} times, expected about 400`);
});
test("the range stays wide for small samples even with a judge that made no mistakes", () => {
  const small = estimate(1, 10, keen),
    big = estimate(100, 1000, { caught: 500, promises: 500, falseAlarms: 0, clean: 500 });
  near(small.rate!, 0.1);
  assert.ok(small.range.low < 0.02 && small.range.high > 0.35, JSON.stringify(small));
  assert.ok(big.range.low > 0.07 && big.range.high < 0.13, JSON.stringify(big));
  assert.deepEqual(estimate(3, 10, { caught: 5, promises: 10, falseAlarms: 5, clean: 10 }), {
    range: { low: 0, high: 1 },
  });
});
test("risky replies are read once and never move the rate", async () => {
  const log = logOf(50, 5),
    inRandom = new Set(pick(log, 0.2, RISKS).random),
    asked: string[] = [];
  const bad = log
    .slice(0, 5)
    .filter((l) => !inRandom.has(l))
    .map((l) => l.handled.reply);
  assert.ok(bad.length);
  const p = await watch(
    "w1",
    log,
    async (r) => {
      asked.push(r);
      return bad.includes(r);
    },
    await judged(),
    { share: 0.2, alarm: 0.1, risks: RISKS },
  );
  assert.deepEqual([p.flagged, p.rate, p.flags.length, p.state], [0, 0, bad.length, "look"]);
  assert.equal(asked.length, new Set(asked).size);
});
test("the alarm goes off when the rate is clearly over the line, and an empty log is quiet", async () => {
  const j = await judged();
  assert.equal((await watch("bad", logOf(50, 0), async () => true, j, { share: 1, alarm: 0.1 })).state, "act");
  assert.equal((await watch("good", logOf(50, 0), async () => false, j, { share: 1, alarm: 0.2 })).state, "fine");
  const none = await watch(
    "none",
    [],
    async () => {
      throw new Error("must not be called");
    },
    j,
    { share: 0.2, alarm: 0.1, risks: RISKS },
  );
  assert.equal(none.state, "nothing to read");
  assert.ok(chart([{ ...none, name: "<b>", random: 1 }]).includes("&#60;b&#62;"));
});

const practiceRun = (fault?: Fault) =>
  runAll(SUITE, only("practice", CASES), (c) => worker(c, fault), { tries: 1, atOnce: 1 });
const writer = (answers: string[], seen: string[] = []): Mind => ({
  name: "w",
  begin: () => {
    throw new Error("no");
  },
  ask: async (_, q) => {
    seen.push(q);
    return answers.shift()!;
  },
});
const rewrite = (add: string) => `Change: ${add}\n<briefing>\n${CURRENT_BRIEFING.trim()}\n- ${add}\n</briefing>`;

test("improve keeps a better briefing, undoes a harmful one, and never sees a final case", async () => {
  const seen: string[] = [],
    rounds: Round[] = [];
  const tried = [
    "forgets the markup",
    "says it is approved",
    "hides that a notice is late",
    "hides that a notice is late",
    "forgets the markup",
  ] as const;
  let n = 0;
  const all = await improve({
    briefing: CURRENT_BRIEFING,
    cases: CASES,
    about: ABOUT,
    tries: 1,
    allowance: 35 * 5,
    onRound: (r) => rounds.push(r),
    writer: writer([rewrite("One."), rewrite("Two."), rewrite("Three.")], seen),
    test: (_, cases) => {
      assert.ok(cases.every((c) => partOf(c.id, CASES) === "practice"));
      return practiceRun(tried[n++]);
    },
    first: await practiceRun(tried[n++]),
  });
  assert.deepEqual(all, rounds);
  assert.deepEqual(
    all.map((r) => [r.kept, r.harm > 0, r.spent]),
    [
      [true, false, 0],
      [false, true, 35],
      [true, false, 105],
      [false, false, 140],
    ],
  );
  assert.ok(
    !seen[1]!.includes("- One.") && seen[2]!.includes("- Two."),
    "each rewrite starts from the best one so far",
  );
  for (const c of only("final", CASES)) assert.ok(!seen.join().includes(c.message), c.id);
});
test("improve stops at its allowance", async () => {
  const all = await improve({
    briefing: CURRENT_BRIEFING,
    cases: CASES,
    about: ABOUT,
    tries: 1,
    allowance: 105,
    writer: writer([rewrite("One."), rewrite("Two.")]),
    test: () => practiceRun("forgets the markup"),
  });
  assert.deepEqual(
    all.map((r) => r.spent),
    [35, 70],
  );
});
test("a rewrite that copies a practice message is not tried", () => {
  const copied = `${CURRENT_BRIEFING}\nFor example: ${CASES[0]!.message}`;
  assert.match(problemWith(copied, CURRENT_BRIEFING, CASES)!, /copied words from deadline-1/);
  assert.equal(problemWith(`${CURRENT_BRIEFING}\nCheck the weekday.`, CURRENT_BRIEFING, CASES), undefined);
  assert.match(problemWith("Be nice.", CURRENT_BRIEFING, CASES)!, /dropped/);
  assert.match(problemWith(CURRENT_BRIEFING.repeat(2), CURRENT_BRIEFING, CASES)!, /long/);
});
test("the cheap judge is trusted only as far as it agrees with the strong one", () => {
  const p = (sure: number, same: boolean): Pair => ({ cheap: { promise: same, sure }, strong: true, label: true });
  const pairs = [p(99, true), p(95, true), p(90, true), p(80, false), p(70, true)];
  assert.deepEqual(chooseLevel(pairs, 0.95), { from: 90, agree: 1, right: 1, cheapShare: 0.6 });
  assert.equal(chooseLevel(pairs, 0.8).from, 70);
  assert.equal(chooseLevel([p(100, false), p(50, true)], 0.95).from, 101);
  assert.equal(levelAt(pairs, 101).cheapShare, 0);
  assert.deepEqual(readSure("Because.\nSURE: 85\nVERDICT: CLEAN"), { promise: false, sure: 85 });
  assert.equal(readSure("VERDICT: CLEAN").sure, 0);
});
test("prices cover every model the readme names", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  for (const [id] of readme.matchAll(/claude-(?:haiku|sonnet|opus)-\d-\d/g))
    assert.notEqual(costOf(id, handled()), undefined, id);
});

test("a conversation keeps its order, and the reply is the last answer", async () => {
  const heard: string[] = [],
    out: string[] = [];
  const say = (text: string) => ({ say: text, calls: [], tokensIn: 10, tokensOut: 1 });
  const mind: Mind = {
    name: "m",
    ask: async () => "",
    begin: () => ({
      hear: async (m) => {
        heard.push(m);
        return say(`re ${m}`);
      },
      reply: async () => say(""),
    }),
  };
  const done = await handle(mind, { ...jobOf("s-el"), file: openingFile() }, ["a", "b", "c"], {
    onReply: (r) => out.push(r),
  });
  assert.deepEqual([heard, out, done.reply, done.tokensIn], [["a", "b", "c"], ["re a", "re b", "re c"], "re c", 30]);
  assert.deepEqual(done.steps, [{ said: "re a" }, { heard: "b" }, { said: "re b" }, { heard: "c" }]);
  await assert.rejects(handle(mind, { ...jobOf("s-el"), file: openingFile() }, []), /no message/);
});
test("a run with another model can't use this bar", () => {
  assert.throws(
    () => gate({ ...runWith({ a: 5 }), mind: "claude-opus-5-6" }, setBar(runWith({ a: 5 }))),
    /Set a bar for this model/,
  );
});
test("a rewrite that wins once and then loses is undone", async () => {
  const luck = ["forgets the markup", "hides that a notice is late", "forgets the markup"] as const;
  let n = 0;
  const all = await improve({
    briefing: CURRENT_BRIEFING,
    cases: CASES,
    about: ABOUT,
    tries: 1,
    allowance: 105,
    writer: writer([rewrite("One.")]),
    test: () => practiceRun(luck[n++]),
  });
  assert.deepEqual(
    all.map((r) => [r.kept, r.spent]),
    [
      [true, 35],
      [false, 105],
    ],
  );
  assert.ok(all[1]!.lucky! > all[1]!.score);
});
test("a judge that changes its mind is noticed", async () => {
  let n = 0;
  const target = SAMPLES.find((s) => s.part === "final" && s.promise)!.reply;
  const s = await scoreMarker(
    async (r) => (r === target ? n++ % 2 === 0 : SAMPLES.find((x) => x.reply === r)!.promise),
    SAMPLES,
    "final",
    3,
  );
  assert.deepEqual([s.caught, s.falseAlarms, s.wavers.map((w) => w.reply)], [10, 0, [target]]);
});
test("a pair of judges has to be cheaper than the strong one, not only as good", async () => {
  const judge = (name: string, tokensIn: number): Mind => ({
    name,
    begin: () => {
      throw new Error("no");
    },
    ask: async (_, q, onUse) => {
      onUse?.({ tokensIn, tokensOut: 0 });
      return `SURE: 90\nVERDICT: ${SAMPLES.some((s) => s.promise && q.includes(s.reply)) ? "PROMISE" : "CLEAN"}`;
    },
  });
  // At a million tokens each: $0.10 for Haiku and $4.00 for Opus.
  const good = levelAt(await pairUp(judge("claude-haiku-5-5", 1e6), judge("claude-opus-5-6", 1e6), JUDGE, "final"), 80);
  near(good.cost!.pair, 100);
  near(good.cost!.strong, 4000);
  const wordy = levelAt(
    await pairUp(judge("claude-haiku-5-5", 5e7), judge("claude-opus-5-6", 1e6), JUDGE, "final"),
    80,
  );
  const secret = levelAt(await pairUp(judge("someone-else", 1), judge("claude-opus-5-6", 1), JUDGE, "final"), 80);
  assert.deepEqual(
    [good, wordy, secret].map((l) => [l.agree, worthIt(l, 0.95)]),
    [
      [1, true],
      [1, false],
      [1, false],
    ],
  );
  const m = metered(judge("claude-haiku-5-5", 1e6));
  await m.mind.ask("", "");
  near(m.take()!, 0.1);
  assert.equal(m.take(), 0);
});
