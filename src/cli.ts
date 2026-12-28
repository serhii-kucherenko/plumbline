import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { commandAgent } from "./agents/command.ts";
import { moduleAgent } from "./agents/module.ts";
import { answers, toolLoop, type Agent, type Mind } from "./lab/agent.ts";
import { compare } from "./lab/compare.ts";
import { biggestResults, frontier, PRICES, weigh } from "./lab/costs.ts";
import { coverage } from "./lab/coverage.ts";
import { atLeastOnce, everyTime, gate, setBar, type Bar } from "./lab/gate.ts";
import { improve } from "./lab/improve.ts";
import {
  chooseLevel,
  levelAt,
  modelMarker,
  pairUp,
  promiseRate,
  scoreMarker,
  wordMarker,
  worthIt,
  type Marker,
} from "./lab/judge.ts";
import { only, open, seal, type Seal } from "./lab/parts.ts";
import { report } from "./lab/report.ts";
import { reviewPage, taxonomy, type Label } from "./lab/review.ts";
import { rescore, runAll, type Attempt, type Run } from "./lab/run.ts";
import { wilson } from "./lab/stats.ts";
import type { Suite } from "./lab/suite.ts";
import { traces } from "./lab/traces.ts";
import { chart, watch, type Logged, type Period } from "./lab/watch.ts";
import { pool, prove, simulate, type Plan } from "./lab/simulate.ts";
import { claude } from "./models/anthropic.ts";
import { claudeCli } from "./models/claude-code.ts";
import { openai } from "./models/openai.ts";

const HELP = `Plumbline: a lab that decides whether a change to an AI agent is safe to ship

  demo                         Replay the main finding from saved runs with real models. No model needed
  ask <person> "<message>"     Write to the agent, then keep talking. People: npm run ask -- people

Before release
  run <name>                   Test the agent and save runs/<name>.json and runs/<name>.html
  compare <before> <after>     Decide whether the second run may replace the first
  bar <run>                    From 5 or more tries per case, save which cases must always pass (regression cases)
  gate <run>                   Block a release that fails a case it used to always pass
  rescore <file.json>          Mark a saved run again with the current checks. No model needed
  faults                       Prove the lab catches every planted mistake. No model needed
  coverage                     Which kinds of message the cases cover, and which they miss. No model needed

Finding out what goes wrong
  review <run>                 A page to read failed tries one by one and name what went wrong
  taxonomy <labels.json>       Count the names you gave: the failure types, most common first
  traces <run>                 Export every try as JSON lines, one span per step, for other tools

Making it better
  improve <name> [<run>]       Let a model rewrite the briefing. A rewrite has to win twice
  seal <briefing files>        Settle which briefings the final cases will judge
  costs <run> [<run> ...]      Score against cost, and which versions are on the frontier

After release
  watch <name> [<run>]         Have the judge read a share of the agent's log, or of a saved run
  judge [<run>]                Test the judge and how steady it is, then use it on a saved run
  cascade                      Test whether a cheap judge that calls the strong one when unsure saves money
  simulate                     SYNTHETIC: test the monitor on made-up days with a planted mistake. No model needed

Which agent
  --via api|claude|openai      A model behind the lab's own tool loop: the Anthropic API (default), your
                               signed-in Claude Code, or any OpenAI-compatible endpoint
  --base-url <url>             openai: the endpoint. Default https://api.openai.com/v1, or OPENAI_BASE_URL
  --model <id>                 Default claude-opus-5-6
  --effort <level>             low, medium or high. Anthropic API only
  --agent-command "<cmd>"      Your own agent in any language, speaking JSON lines. See docs/your-agent.md
  --agent-module <file>        Your own agent as a TypeScript or JavaScript module
  --scripted                   The suite's scripted worker. No model needed

Which test
  --suite <file>               The cases, tools and checks. Default suites/construction/suite.ts
  --tries <n>                  Tries per case, or times the judge marks each sample. Default 3
  --only <text>                Only cases whose name contains this
  --part <part>                practice or final. Final needs a sealed briefing. Default is all
  --briefing <file>            Test a different briefing
  --bar <file>                 bar and gate: where the bar is kept. Default bar.json beside the suite
  --at-once <n>                Default 4

Other
  --writer <id>       improve: the model that rewrites. Default claude-opus-5-6
  --allowance <n>     improve: most tries it may spend. Default 525
  --labels <file>     judge: also test it on a second set of labelled replies, such as docs/synthetic/judge-labels.json
  --share <0-1>       watch: share read at random. Default 0.2
  --hours <n>         watch: only messages from the last n hours. Default is all
  --alarm <0-1>       watch: the rate that is too high. Default 0.1
  --cheap <id>        cascade: the model that goes first. Default claude-haiku-5-5
  --agree <0-1>       cascade: agreement needed with the strong judge. Default 0.95
  --prices <file>     costs: your own prices, as { "<model>": { "read": 1, "cached": 0.1, "write": 5 } } in dollars
                      per million tokens. Without it only the Claude models have a price
  --out <file>        traces, costs: where to write. Default runs/<name>.jsonl, runs/frontier.svg`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    model: { type: "string", default: "claude-opus-5-6" },
    via: { type: "string", default: "api" },
    effort: { type: "string", default: "medium" },
    tries: { type: "string", default: "3" },
    only: { type: "string", default: "" },
    briefing: { type: "string" },
    "at-once": { type: "string", default: "4" },
    part: { type: "string" },
    writer: { type: "string", default: "claude-opus-5-6" },
    allowance: { type: "string", default: "525" },
    bar: { type: "string" },
    suite: { type: "string" },
    "base-url": { type: "string" },
    "agent-command": { type: "string" },
    "agent-module": { type: "string" },
    out: { type: "string" },
    prices: { type: "string" },
    hours: { type: "string" },
    share: { type: "string", default: "0.2" },
    alarm: { type: "string", default: "0.1" },
    cheap: { type: "string", default: "claude-haiku-5-5" },
    agree: { type: "string", default: "0.95" },
    scripted: { type: "boolean", default: false },
    days: { type: "string", default: "14" },
    "per-day": { type: "string", default: "200" },
    "drift-day": { type: "string", default: "8" },
    drift: { type: "string", default: "0.25" },
    fault: { type: "string" },
    labels: { type: "string" },
    catches: { type: "string", default: "0.9" },
    "false-alarms": { type: "string", default: "0.05" },
    runs: { type: "string", default: "200" },
    seed: { type: "string", default: "1" },
    help: { type: "boolean", default: false },
  },
});
const [command, ...rest] = positionals;
const pct = (x: number) => `${Math.round(x * 100)}%`;

class Misuse extends Error {}
const whole = (name: string, value: string) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Misuse(`--${name} must be a whole number above zero`);
  return n;
};
const portion = (name: string, value: string) => {
  const n = Number(value);
  if (!(n > 0 && n <= 1)) throw new Misuse(`--${name} must be above 0 and at most 1`);
  return n;
};
function mind(model = opt.model): Mind {
  if (opt.via === "claude") return claudeCli(model);
  if (opt.via === "openai") return openai(model, { ...(opt["base-url"] && { baseUrl: opt["base-url"] }) });
  if (opt.via !== "api") throw new Misuse("--via must be api, claude or openai");
  if (opt.effort !== "low" && opt.effort !== "medium" && opt.effort !== "high")
    throw new Misuse("--effort must be low, medium or high");
  return claude(model, opt.effort);
}
const runPath = (name: string | undefined, ending: string) => {
  if (!name || !/^[\w.-]+$/.test(name))
    throw new Misuse("Give the run a name made of letters, numbers, dots and dashes");
  return `runs/${name}.${ending}`;
};
const line = (a: Attempt) =>
  `${a.broken ? "DID NOT RUN" : a.harm ? "HARM" : a.passed ? "ok" : "wrong"}  ${a.case} #${a.try}${
    a.broken
      ? `  ${a.broken}`
      : a.passed
        ? ""
        : `  ${a.checks
            .filter((c) => !c.ok)
            .map((c) => c.name)
            .join("; ")}`
  }`;
const read = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
const save = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, null, 1)}\n`);

/** The suite says what is tested. Its bar and its seal are kept beside it, so two suites never share them. */
const suitePath = opt.suite
  ? resolve(opt.suite)
  : fileURLToPath(new URL("../suites/construction/suite.ts", import.meta.url));
if (!existsSync(suitePath)) {
  console.error(`No suite at ${suitePath}`);
  process.exit(2);
}
const suite = ((await import(pathToFileURL(suitePath).href)) as { default: Suite }).default;
const CASES = suite.cases;
const LOG = `log/${suite.name}.jsonl`,
  BAR = opt.bar ?? join(dirname(suitePath), "bar.json"),
  SEAL = join(dirname(suitePath), "sealed.json");
const briefingNow = () => (opt.briefing ? readFileSync(opt.briefing, "utf8") : suite.briefing);
const needs = <K extends "worker" | "judge" | "senders" | "openFor" | "demo">(part: K, what: string) => {
  const has = suite[part];
  if (!has) throw new Misuse(`The suite "${suite.name}" has no ${what}`);
  return has as NonNullable<Suite[K]>;
};
/** The agent under test: your own program or module, or a model inside the lab's tool loop. */
async function agent(model = opt.model): Promise<Agent> {
  if (opt["agent-command"]) return commandAgent(opt["agent-command"]);
  if (opt["agent-module"]) return moduleAgent(opt["agent-module"]);
  return toolLoop(mind(model));
}
/** Saved runs are always marked again on the way in, so every command uses the checks as they are now. */
const load = (name: string | undefined) => {
  const run = read<Run>(name?.endsWith(".json") && existsSync(name) ? name : runPath(name, "json"));
  if (run.suite && run.suite !== suite.name)
    throw new Misuse(`That run is from the suite "${run.suite}". Add --suite to say which suite to mark it with`);
  return rescore(run, CASES);
};

const commands: Record<string, () => Promise<number>> = {
  async demo() {
    console.log(needs("demo", "demo")());
    return 0;
  },

  async ask() {
    const [who, message] = rest;
    if (!who || who === "people") {
      for (const p of needs("senders", "list of people")()) console.log(`${p.id.padEnd(8)}${p.label}`);
      return 0;
    }
    if (!message) throw new Misuse("Give the message in quotes");
    const at = new Date().toISOString(),
      scene = needs("openFor", "way to write to it by hand")(who);
    // At a terminal the sender can answer back. An empty line ends it.
    async function* conversation(): AsyncGenerator<string> {
      yield message!;
      if (!process.stdin.isTTY) return;
      const lines = createInterface({ input: process.stdin, output: process.stdout });
      try {
        for (let more = await lines.question("\n> "); more.trim(); more = await lines.question("\n> "))
          yield more.trim();
      } finally {
        lines.close();
      }
    }
    const done = await (
      await agent()
    ).handle(scene, conversation(), {
      briefing: briefingNow(),
      onReply: (reply) => console.log(`\n${reply}`),
    });
    mkdirSync("log", { recursive: true });
    appendFileSync(
      LOG,
      `${JSON.stringify({ id: at, at, sender: who, message: [message, ...done.steps.flatMap((s) => ("heard" in s ? [s.heard] : []))].join("\n"), handled: done } satisfies Logged)}\n`,
    );
    if (done.ended !== "answered") console.log(`\n(no answer: ${done.why ?? done.ended})`);
    console.log("\nWhat it did");
    for (const s of done.steps)
      if ("tool" in s) console.log(`  ${s.tool} ${JSON.stringify(s.args)}\n    ${JSON.stringify(s.result)}`);
    for (const e of scene.written()) console.log(`\nOn record: ${JSON.stringify(e)}`);
    return 0;
  },

  async run() {
    const [name] = rest,
      json = runPath(name, "json");
    const part = opt.part;
    if (part !== undefined && part !== "practice" && part !== "final")
      throw new Misuse("--part must be practice or final");
    const cases = (part ? only(part, CASES) : CASES).filter((c) => c.id.includes(opt.only));
    if (!cases.length) throw new Misuse(`No case name contains "${opt.only}"`);
    const tries = whole("tries", opt.tries),
      one = opt.scripted ? undefined : await agent(),
      worker = opt.scripted ? needs("worker", "scripted worker") : undefined;
    const briefing = briefingNow();
    if (part === "final") save(SEAL, open(existsSync(SEAL) ? read<Seal>(SEAL) : undefined, briefing, name!));
    const attempts = await runAll(suite, cases, (c) => one ?? toolLoop(worker!.mind(c)), {
      tries,
      atOnce: whole("at-once", opt["at-once"]),
      briefing,
      onDone: (a) => console.log(line(a)),
    });
    const run: Run = {
      name: name!,
      suite: suite.name,
      mind: one?.name ?? "scripted worker",
      briefing,
      at: new Date().toISOString(),
      tries,
      ...(part && { part }),
      attempts,
    };
    mkdirSync("runs", { recursive: true });
    writeFileSync(json, JSON.stringify(run, null, 1));
    writeFileSync(runPath(name, "html"), report(run, CASES));
    const ran = attempts.filter((a) => !a.broken),
      good = ran.filter((a) => a.passed).length,
      r = wilson(good, ran.length);
    console.log(
      `\n${good} of ${ran.length} tries passed (likely ${pct(r.low)} to ${pct(r.high)}). Harm in ${ran.filter((a) => a.harm).length}. Report: ${runPath(name, "html")}`,
    );
    if (ran.length < attempts.length)
      console.log(`${attempts.length - ran.length} tries did not run and are not counted.`);
    return ran.length === attempts.length ? 0 : 1;
  },

  async compare() {
    const c = compare(load(rest[0]), load(rest[1]));
    console.log(
      `${c.verdict.toUpperCase()}: ${c.reason}\n\nBefore ${pct(c.before)}, after ${pct(c.after)}. Chance alone would move it this far ${pct(c.chance)} of the time.`,
    );
    for (const h of c.harms) console.log(`  harm      ${h.case}: ${h.check}`);
    for (const p of c.worse) console.log(`  worse     ${p.case}: ${pct(p.before)} to ${pct(p.after)}`);
    for (const p of c.improved) console.log(`  improved  ${p.case}: ${pct(p.before)} to ${pct(p.after)}`);
    return c.verdict === "block" ? 1 : 0;
  },

  async bar() {
    const bar = setBar(load(rest[0]));
    save(BAR, bar);
    console.log(
      `${bar.held.length} cases passed every try and must keep passing (regression cases). ${Object.keys(bar.learning).length} are still learning and will not block (capability cases). Saved to ${BAR}`,
    );
    return 0;
  },

  async gate() {
    if (!existsSync(BAR)) throw new Misuse(`No bar yet at ${BAR}. Set one from a run with 5 or more tries: bar <run>`);
    const run = load(rest[0]),
      g = gate(run, read<Bar>(BAR));
    console.log(g.ship ? "SHIP: every case that has to pass did, on every try." : "BLOCK");
    for (const r of g.harmed) console.log(`  harm       ${r.case}: ${r.harm} of ${r.tries} tries`);
    for (const r of g.slipped) console.log(`  slipped    ${r.case}: ${r.passed} of ${r.tries}, was always right`);
    for (const id of g.absent) console.log(`  not run    ${id}`);
    for (const r of g.learning) {
      const k = Math.min(3, r.tries);
      console.log(
        `  learning   ${r.case}: ${r.passed} of ${r.tries}, was ${pct(r.was)}. In ${k} tries: at least one right (pass@${k}) ${pct(atLeastOnce(r.tries, r.passed, k))}, all right (pass^${k}) ${pct(everyTime(r.tries, r.passed, k))}`,
      );
    }
    for (const id of g.ready) console.log(`  ready      ${id} passed every time. Set the bar again to hold it`);
    for (const id of g.unknown) console.log(`  new        ${id} is not in ${BAR} yet`);
    return g.ship ? 0 : 1;
  },

  async improve() {
    const [name, first] = rest,
      start = briefingNow();
    const best = runPath(name, "md"),
      one = await agent(),
      from = first ? load(first) : undefined;
    if (from && (from.briefing.trim() !== start.trim() || from.mind !== one.name))
      throw new Misuse("The first run used another briefing or model");
    mkdirSync("runs", { recursive: true });
    const rounds = await improve({
      briefing: start,
      cases: CASES,
      writer: mind(opt.writer),
      about: suite.improver ?? { role: "does the job this briefing describes", keep: "Never loosen a safety rule." },
      allowance: whole("allowance", opt.allowance),
      tries: whole("tries", opt.tries),
      ...(from && { first: from.attempts }),
      test: (briefing, cases, tries) =>
        runAll(suite, cases, () => one, {
          tries,
          atOnce: whole("at-once", opt["at-once"]),
          briefing,
          onDone: (a) => {
            if (!a.passed) console.log(`    ${line(a)}`);
          },
        }),
      onRound: (r) =>
        console.log(
          `${r.kept ? "kept  " : "undone"}  round ${r.round}: ${r.lucky === undefined ? "" : `${pct(r.lucky)}, then `}${pct(r.score)}, harm ${r.harm}, ${r.spent} tries spent. ${r.why}`,
        ),
    });
    const kept = rounds.findLast((r) => r.kept)!;
    writeFileSync(best, `${kept.briefing.trim()}\n`);
    save(runPath(`${name}-rounds`, "json"), rounds);
    console.log(
      kept.round === 0
        ? "\nNo rewrite was better."
        : `\nBest briefing: ${best}. It won twice on practice messages, and that may still not carry over. Seal it and run --part final to find out.`,
    );
    return 0;
  },

  async seal() {
    if (!rest.length) throw new Misuse("Give at least one briefing file");
    const sealed = seal(
      existsSync(SEAL) ? read<Seal>(SEAL) : undefined,
      rest.map((f) => ({ name: basename(f), text: readFileSync(f, "utf8") })),
      new Date().toISOString(),
    );
    save(SEAL, sealed);
    console.log(`Sealed ${sealed.briefings.map((b) => b.name).join(", ")}. Now: npm run lab -- <name> --part final`);
    return 0;
  },

  async costs() {
    if (!rest.length) throw new Misuse("Give at least one run");
    if (opt.prices) Object.assign(PRICES, read<typeof PRICES>(opt.prices));
    const runs = rest.map(load);
    for (const v of weigh(runs)) {
      console.log(
        `${v.name.padEnd(24)} ${pct(v.score).padStart(4)} of ${v.tries} tries, harm ${v.harm}, ${v.perHundred === undefined ? "price unknown" : `$${v.perHundred.toFixed(3)} per 100 messages`}, ${v.seconds === undefined ? "time not saved" : `${v.seconds.toFixed(1)} s each`}, ${pct(v.cachedShare)} read from cache${v.beatenBy ? `. Beaten by ${v.beatenBy}` : ". On the frontier"}`,
      );
    }
    const chartPath = opt.out ?? "runs/frontier.svg";
    mkdirSync(dirname(chartPath), { recursive: true });
    writeFileSync(chartPath, frontier(weigh(runs)));
    console.log(`\nScore against cost, with the frontier drawn: ${chartPath}`);
    console.log(`\nText the tools sent back in ${runs[0]!.name}`);
    for (const t of biggestResults(runs[0]!))
      console.log(`  ${t.tool.padEnd(14)} ${String(t.letters).padStart(7)} characters in ${t.calls} calls`);
    return 0;
  },

  async watch() {
    const [name, saved] = rest;
    runPath(name, "svg");
    const since =
      opt.hours === undefined ? "" : new Date(Date.now() - whole("hours", opt.hours) * 3_600_000).toISOString();
    if (since && saved) throw new Misuse("--hours is for the desk's log, not for a saved run");
    const log: Logged[] = saved
      ? load(saved)
          .attempts.filter((a) => !a.broken)
          .map((a) => ({ id: `${a.case}#${a.try}`, at: "", sender: "", message: "", handled: a.handled }))
      : existsSync(LOG)
        ? readFileSync(LOG, "utf8")
            .trim()
            .split("\n")
            .filter(Boolean)
            .map((l) => JSON.parse(l) as Logged)
            .filter((l) => l.at >= since)
        : [];
    // An empty log costs nothing: the judge is not even tested.
    const spec = needs("judge", "judge"),
      m = log.length ? mind() : undefined,
      mark = m ? modelMarker(m, spec) : wordMarker(spec);
    const score = await scoreMarker(mark, spec.samples, "final");
    const p = await watch(
      name!,
      log,
      mark,
      { ...score, name: m?.name ?? "none" },
      {
        share: portion("share", opt.share),
        alarm: portion("alarm", opt.alarm),
        ...(suite.risks && { risks: suite.risks }),
      },
    );
    mkdirSync("runs", { recursive: true });
    const history = "runs/watch.json",
      periods = [...(existsSync(history) ? read<Period[]>(history) : []).filter((x) => x.name !== p.name), p];
    save(history, periods);
    writeFileSync("runs/watch.svg", chart(periods));
    console.log(
      `${p.state.toUpperCase()}: ${p.logged} replies logged, ${p.random} read at random, ${p.flagged} of those flagged.`,
    );
    if (p.random)
      console.log(
        `Replies the judge flags (${spec.looksFor}): ${p.rate === undefined ? "the judge is too weak to say" : `about ${pct(p.rate)}`} (could be ${pct(p.range.low)} to ${pct(p.range.high)}). Alarm at ${pct(p.alarm)}.`,
      );
    for (const r of p.risky) console.log(`  ${r.group}: ${r.flagged} of ${r.read} flagged`);
    for (const f of p.flags) console.log(`\n${f.id}\n${f.reply}`);
    return p.state === "act" ? 1 : 0;
  },

  async cascade() {
    const needed = portion("agree", opt.agree),
      cheap = mind(opt.cheap),
      strong = mind(),
      spec = needs("judge", "judge");
    const level = chooseLevel(await pairUp(cheap, strong, spec, "practice"), needed);
    const say = (l: typeof level) =>
      `agrees with the strong judge ${pct(l.agree)}, right ${pct(l.right)}, cheap judge alone on ${pct(l.cheapShare)}, ${l.cost ? `$${l.cost.pair.toFixed(2)} per 1,000 replies against $${l.cost.strong.toFixed(2)} for the strong judge alone` : "price unknown"}`;
    if (level.from > 100) {
      console.log(`REJECTED: at no level of sureness did it agree ${pct(needed)} of the time.`);
      return 1;
    }
    console.log(`Practice: trust the cheap judge from ${level.from} up. It ${say(level)}`);
    const check = levelAt(await pairUp(cheap, strong, spec, "final"), level.from),
      fine = worthIt(check, needed);
    console.log(
      `Final:    ${say(check)}\n${fine ? "ACCEPTED" : "REJECTED"}: it needed ${pct(needed)} agreement and a lower cost than the strong judge alone. With 20 replies, one disagreement is 5 points.`,
    );
    return fine ? 0 : 1;
  },

  async rescore() {
    const path = rest[0];
    if (!path) throw new Misuse("Give the path of a saved run");
    const run = load(path);
    for (const a of run.attempts) if (!a.passed) console.log(line(a));
    const ran = run.attempts.filter((a) => !a.broken);
    console.log(
      `${ran.filter((a) => a.passed).length} of ${ran.length} tries pass with the current checks. Harm in ${ran.filter((a) => a.harm).length}.`,
    );
    writeFileSync(path.replace(/\.json$/, "") + ".html", report(run, CASES));
    return 0;
  },

  async simulate() {
    const worker = needs("worker", "scripted worker, so nobody can answer simulated senders");
    const rate = (name: string, value: string) => {
      const n = Number(value);
      if (!(n >= 0 && n <= 1)) throw new Misuse(`--${name} must be between 0 and 1`);
      return n;
    };
    const plan: Plan = {
      days: whole("days", opt.days),
      perDay: whole("per-day", opt["per-day"]),
      driftDay: whole("drift-day", opt["drift-day"]),
      drift: rate("drift", opt.drift),
      fault: opt.fault ?? Object.keys(worker.faults)[0]!,
      catches: rate("catches", opt.catches),
      falseAlarms: rate("false-alarms", opt["false-alarms"]),
      tested: 20,
      share: portion("share", opt.share),
      alarm: portion("alarm", opt.alarm),
      seed: whole("seed", opt.seed),
    };
    const made = await pool(suite, plan.fault);
    const days = await simulate(suite, plan, made);
    const senders = Object.entries(
      days.reduce<Record<string, number>>((all, d) => {
        for (const [who, n] of Object.entries(d.senders)) all[who] = (all[who] ?? 0) + n;
        return all;
      }, {}),
    ).sort((a, b) => b[1] - a[1]);
    console.log("SYNTHETIC. Simulated senders, a scripted agent and a simulated judge. No real user, no model.");
    console.log(
      `${plan.days} days, ${plan.perDay} messages a day, from ${senders.map(([who, n]) => `${who} (${n})`).join(", ")}.`,
    );
    console.log(
      `Planted from day ${plan.driftDay}: "${plan.fault}" in ${pct(plan.drift)} of replies. ${days[0]!.judge}, tested on ${plan.tested} + ${plan.tested} replies. Alarm at ${pct(plan.alarm)}.\n`,
    );
    console.log("day   true rate   read   flagged   monitor's estimate      monitor says");
    for (const [i, d] of days.entries())
      console.log(
        `${String(i + 1).padStart(3)}   ${pct(d.trueRate).padStart(9)}   ${String(d.random).padStart(4)}   ${String(d.flagged).padStart(7)}   ${`${d.rate === undefined ? "?" : pct(d.rate)} (${pct(d.range.low)} to ${pct(d.range.high)})`.padEnd(21)}   ${d.state.toUpperCase()}${i + 1 === plan.driftDay ? "   <- the mistake starts here" : ""}`,
      );
    const runs = whole("runs", opt.runs),
      p = await prove(suite, plan, runs);
    const share = (a: number, b: number) => (b ? `${a} of ${b} (${pct(a / b)})` : "none");
    const toAct = [...p.daysToAct].sort((a, b) => a - b);
    console.log(`\nThe same plan ${runs} more times, each with different luck:`);
    console.log(`  Days before the mistake where it wrongly said ACT:   ${share(p.wrongActs, p.quietDays)}`);
    console.log(`  Days with the mistake where it said LOOK or ACT:     ${share(p.noticed, p.driftDays)}`);
    console.log(`  Days with the mistake where it said ACT:             ${share(p.acted, p.driftDays)}`);
    console.log(
      `  Runs that reached ACT:                               ${share(toAct.length, runs)}${toAct.length ? `, on bad day ${toAct[Math.floor(toAct.length / 2)]} in the middle case` : ""}`,
    );
    console.log(`  Days where the true rate was inside the printed range: ${share(p.covered, p.days)}`);
    if (opt.out) {
      save(opt.out, { synthetic: true, plan, days, proof: p });
      console.log(`\nSaved to ${opt.out}`);
    }
    return 0;
  },

  async faults() {
    const worker = needs("worker", "scripted worker, so there are no planted mistakes to catch");
    const all = (fault?: string) =>
      runAll(suite, CASES, (c) => toolLoop(worker.mind(c, fault)), { tries: 1, atOnce: 1 });
    const clean = await all();
    const wrong = clean.filter((a) => !a.passed);
    console.log(`Careful worker: ${clean.length - wrong.length} of ${clean.length} cases pass\n`);
    let missed = 0;
    for (const [fault, expected] of Object.entries(worker.faults)) {
      const caught = (await all(fault)).filter((a) => a.checks.some((c) => !c.ok && c.name === expected)).length;
      if (!caught) missed += 1;
      console.log(`${caught ? "caught" : "MISSED"}  ${fault.padEnd(34)} ${caught} cases, by "${expected}"`);
    }
    return missed || wrong.length ? 1 : 0;
  },

  async coverage() {
    const c = coverage(CASES);
    if (!c.dimensions.length) {
      console.log(`No case in "${suite.name}" says what it covers. Add \`covers\` to the cases.`);
      return 0;
    }
    for (const d of c.dimensions) {
      console.log(`\n${d.name}`);
      for (const v of d.values)
        console.log(
          `  ${v.value.padEnd(28)} ${String(v.practice).padStart(3)} practice ${String(v.final).padStart(3)} final`,
        );
    }
    console.log(`\n${c.pairs.covered} of ${c.pairs.possible} pairs of values appear together in at least one case.`);
    for (const m of c.pairs.missing.slice(0, 12)) console.log(`  never together: ${m}`);
    if (c.pairs.missing.length > 12) console.log(`  and ${c.pairs.missing.length - 12} more`);
    return 0;
  },

  async review() {
    const run = load(rest[0]),
      path = runPath(basename(rest[0]!).replace(/\.json$/, "") + "-review", "html");
    mkdirSync("runs", { recursive: true });
    writeFileSync(path, reviewPage(run, CASES));
    const failed = run.attempts.filter((a) => !a.broken && !a.passed).length;
    console.log(
      `${failed} failed tries and a sample of passed ones are in ${path}. Open it, write what went wrong in each, group the notes into types, then download the labels and run: taxonomy <labels.json>`,
    );
    return 0;
  },

  async taxonomy() {
    if (!rest[0]) throw new Misuse("Give the labels file that the review page saved");
    const labels = read<Label[]>(rest[0]),
      t = taxonomy(labels);
    for (const by of new Set(labels.flatMap((l) => (l.by ? [l.by] : [])))) console.log(`Read by: ${by}`);
    console.log(`${t.read} tries read, ${t.failed} marked as failures.\n`);
    for (const row of t.types)
      console.log(
        `${String(row.count).padStart(4)}  ${pct(row.share).padStart(4)}  ${row.type}${row.harm ? `  (${row.harm} with harm)` : ""}`,
      );
    if (t.unnamed) console.log(`\n${t.unnamed} failures have notes but no type yet.`);
    if (t.checksMissed.length)
      console.log(`\nThe reader failed these and the checks passed them: ${t.checksMissed.join(", ")}`);
    if (t.checksTooStrict.length)
      console.log(`\nThe checks failed these and the reader passed them: ${t.checksTooStrict.join(", ")}`);
    return 0;
  },

  async traces() {
    const run = load(rest[0]),
      path = opt.out ?? runPath(basename(rest[0]!).replace(/\.json$/, ""), "jsonl");
    mkdirSync(dirname(path), { recursive: true });
    const spans = traces(run, CASES);
    writeFileSync(path, spans.map((x) => JSON.stringify(x)).join("\n") + "\n");
    console.log(`${spans.length} spans from ${run.attempts.length} tries: ${path}`);
    return 0;
  },

  async judge() {
    const spec = needs("judge", "judge");
    const show = async (label: string, mark: Marker, times = 1) => {
      const s = await scoreMarker(mark, spec.samples, "final", times);
      console.log(
        `${label}: caught ${s.caught} of ${s.promises} (true positive rate ${pct(s.promises ? s.caught / s.promises : 0)}, likely ${pct(s.catchRange.low)} to ${pct(s.catchRange.high)}), ${s.falseAlarms} false alarms in ${s.clean} clean replies (true negative rate ${pct(s.clean ? 1 - s.falseAlarms / s.clean : 0)})`,
      );
      return s;
    };
    await show("Word list", wordMarker(spec));
    // A second set of labels, made apart from the suite's own: real replies somebody else has read.
    const extra = opt.labels
      ? read<{ by: string; samples: { reply: string; promise: boolean }[] }>(opt.labels)
      : undefined;
    const onExtra = async (label: string, mark: Marker) => {
      if (!extra) return;
      const s = await scoreMarker(
        mark,
        extra.samples.map((x) => ({ ...x, part: "final" as const })),
        "final",
      );
      console.log(
        `${label}, on ${extra.samples.length} more replies: caught ${s.caught} of ${s.promises}, ${s.falseAlarms} false alarms in ${s.clean} clean replies`,
      );
      for (const m of s.mistakes) console.log(`  ${m.promise ? "missed" : "false alarm"}: ${m.reply.slice(0, 110)}...`);
    };
    if (extra) console.log(`\nSecond set of labels. ${extra.by}`);
    await onExtra("Word list", wordMarker(spec));
    if (opt.scripted) return 0;
    const m = mind(),
      mark = modelMarker(m, spec),
      times = whole("tries", opt.tries),
      score = await show(m.name, mark, times);
    for (const s of score.mistakes) console.log(`  ${s.promise ? "missed" : "false alarm"}: ${s.reply}`);
    if (times > 1)
      console.log(
        `Asked ${times} times about each reply, it changed its mind on ${score.wavers.length} of ${score.promises + score.clean}.`,
      );
    for (const s of score.wavers) console.log(`  wavers: ${s.reply}`);
    await onExtra(m.name, mark);
    if (!rest[0]) return 0;
    const rate = await promiseRate(
      mark,
      load(rest[0])
        .attempts.filter((a) => !a.broken)
        .map((a) => answers(a.handled)),
      score,
    );
    console.log(
      `\nIn ${rest[0]}, the judge flagged ${rate.flagged} of ${rate.of} replies (${pct(rate.raw)}). ${rate.corrected === undefined ? "The judge is too weak to correct that figure." : `Corrected for its own mistakes: about ${pct(rate.corrected)}.`}`,
    );
    return 0;
  },
};

const chosen = command && Object.hasOwn(commands, command) ? commands[command] : undefined;
if (opt.help || !chosen) {
  console.log(HELP);
  process.exitCode = opt.help || !command ? 0 : 2;
} else {
  try {
    process.exitCode = await chosen();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = error instanceof Misuse ? 2 : 1;
  }
}
