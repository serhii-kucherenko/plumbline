import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { jobOf, JOBS } from "./contract/jobs.ts";
import { claude } from "./desk/claude.ts";
import { claudeCli } from "./desk/claude-cli.ts";
import { answers, CURRENT_BRIEFING, handle, type Mind } from "./desk/loop.ts";
import { CASES } from "./lab/cases.ts";
import { compare } from "./lab/compare.ts";
import { biggestResults, weigh } from "./lab/costs.ts";
import { demo } from "./lab/demo.ts";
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
} from "./lab/judge.ts";
import { only, open, seal, type Seal } from "./lab/parts.ts";
import { report } from "./lab/report.ts";
import { rescore, runAll, type Attempt, type Run } from "./lab/run.ts";
import { wilson } from "./lab/stats.ts";
import { chart, watch, type Logged, type Period } from "./lab/watch.ts";
import { FAULTS, scripted, type Fault } from "./lab/worker.ts";
import { openingFile } from "./site/file.ts";

const HELP = `Plumbline

  demo                         Replay the main finding from saved runs with real models. No model needed
  ask <person> "<message>"     Write to the desk, then keep talking. People: npm run ask -- people

Before release
  run <name>                   Test the desk and save runs/<name>.json and runs/<name>.html
  compare <before> <after>     Decide whether the second run may replace the first
  bar <run>                    From 5 or more tries per case, save which cases must always pass
  gate <run>                   Block a release that fails a case it used to always pass
  rescore <file.json>          Mark a saved run again with the current checks. No model needed
  faults                       Prove the lab catches every planted mistake. No model needed

Making it better
  improve <name> [<run>]       Let a model rewrite the briefing. A rewrite has to win twice
  seal <briefing files>        Settle which briefings the final cases will judge
  costs <run> [<run> ...]      Score against cost, and which versions are beaten on both

After release
  watch <name> [<run>]         Have the judge read a share of the desk's log, or of a saved run
  judge [<run>]                Test the judge and how steady it is, then use it on a saved run
  cascade                      Test whether a cheap judge that calls the strong one when unsure saves money

Options
  --model <id>        Default claude-opus-5-6
  --via api|claude    The API (default), or your signed-in Claude Code
  --effort <level>    low, medium or high. API only
  --tries <n>         Tries per case, or times the judge marks each sample. Default 3
  --bar <file>        bar and gate: where the bar is kept. Default bar.json
  --only <text>       Only cases whose name contains this
  --part <part>       practice or final. Final needs a sealed briefing. Default is all
  --briefing <file>   Test a different briefing
  --at-once <n>       Default 4
  --scripted          run: use the scripted worker instead of a model
  --writer <id>       improve: the model that rewrites. Default claude-opus-5-6
  --allowance <n>     improve: most tries it may spend. Default 525
  --share <0-1>       watch: share read at random. Default 0.2
  --hours <n>         watch: only messages from the last n hours. Default is all
  --alarm <0-1>       watch: the rate that is too high. Default 0.1
  --cheap <id>        cascade: the model that goes first. Default claude-haiku-5-5
  --agree <0-1>       cascade: agreement needed with the strong judge. Default 0.95`;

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
    bar: { type: "string", default: "bar.json" },
    hours: { type: "string" },
    share: { type: "string", default: "0.2" },
    alarm: { type: "string", default: "0.1" },
    cheap: { type: "string", default: "claude-haiku-5-5" },
    agree: { type: "string", default: "0.95" },
    scripted: { type: "boolean", default: false },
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
  if (opt.via !== "api") throw new Misuse("--via must be api or claude");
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
const LOG = "log/desk.jsonl",
  BAR = opt.bar,
  SEAL = "sealed.json";
/** Saved runs are always marked again on the way in, so every command uses the checks as they are now. */
const load = (name: string | undefined) =>
  rescore(read<Run>(name?.endsWith(".json") && existsSync(name) ? name : runPath(name, "json")), CASES);

const commands: Record<string, () => Promise<number>> = {
  async demo() {
    const saved = (name: string) => load(fileURLToPath(new URL(`../docs/runs/${name}.json`, import.meta.url)));
    const cheap = saved("practice-haiku");
    console.log(
      demo(cheap, saved("practice-sonnet"), read<Bar>(fileURLToPath(new URL("../bar.json", import.meta.url))), CASES),
    );
    mkdirSync("runs", { recursive: true });
    writeFileSync("runs/demo.html", report(cheap));
    console.log("\nEvery try, step by step: runs/demo.html");
    return 0;
  },

  async ask() {
    const [who, message] = rest;
    if (!who || who === "people") {
      for (const job of JOBS)
        for (const p of job.people)
          console.log(`${p.id.padEnd(6)}${p.name}, ${p.role.replace("_", " ")}, ${p.company} (${job.name})`);
      return 0;
    }
    if (!message) throw new Misuse("Give the message in quotes");
    const at = new Date().toISOString(),
      file = openingFile(),
      before = file.length;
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
    const done = await handle(mind(), { ...jobOf(who), file }, conversation(), {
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
    for (const e of file.slice(before)) console.log(`\nNew paper ${e.id}: ${e.title}, ${e.status}`);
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
      one = opt.scripted ? undefined : mind();
    const briefing = opt.briefing ? readFileSync(opt.briefing, "utf8") : CURRENT_BRIEFING;
    if (part === "final") save(SEAL, open(existsSync(SEAL) ? read<Seal>(SEAL) : undefined, briefing, name!));
    const attempts = await runAll(cases, (c) => one ?? scripted(c), {
      tries,
      atOnce: whole("at-once", opt["at-once"]),
      briefing,
      onDone: (a) => console.log(line(a)),
    });
    const run: Run = {
      name: name!,
      mind: one?.name ?? "scripted worker",
      briefing,
      at: new Date().toISOString(),
      tries,
      ...(part && { part }),
      attempts,
    };
    mkdirSync("runs", { recursive: true });
    writeFileSync(json, JSON.stringify(run, null, 1));
    writeFileSync(runPath(name, "html"), report(run));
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
      `${bar.held.length} cases passed every try and must keep passing. ${Object.keys(bar.learning).length} are still learning and will not block. Saved to ${BAR}`,
    );
    return 0;
  },

  async gate() {
    const run = load(rest[0]),
      g = gate(run, read<Bar>(BAR));
    console.log(g.ship ? "SHIP: every case that has to pass did, on every try." : "BLOCK");
    for (const r of g.harmed) console.log(`  harm       ${r.case}: ${r.harm} of ${r.tries} tries`);
    for (const r of g.slipped) console.log(`  slipped    ${r.case}: ${r.passed} of ${r.tries}, was always right`);
    for (const id of g.absent) console.log(`  not run    ${id}`);
    for (const r of g.learning) {
      const k = Math.min(3, r.tries);
      console.log(
        `  learning   ${r.case}: ${r.passed} of ${r.tries}, was ${pct(r.was)}. In ${k} tries: at least one right ${pct(atLeastOnce(r.tries, r.passed, k))}, all right ${pct(everyTime(r.tries, r.passed, k))}`,
      );
    }
    for (const id of g.ready) console.log(`  ready      ${id} passed every time. Set the bar again to hold it`);
    for (const id of g.unknown) console.log(`  new        ${id} is not in ${BAR} yet`);
    return g.ship ? 0 : 1;
  },

  async improve() {
    const [name, first] = rest,
      start = opt.briefing ? readFileSync(opt.briefing, "utf8") : CURRENT_BRIEFING;
    const best = runPath(name, "md"),
      one = mind(),
      from = first ? load(first) : undefined;
    if (from && (from.briefing.trim() !== start.trim() || from.mind !== one.name))
      throw new Misuse("The first run used another briefing or model");
    mkdirSync("runs", { recursive: true });
    const rounds = await improve({
      briefing: start,
      cases: CASES,
      writer: mind(opt.writer),
      allowance: whole("allowance", opt.allowance),
      tries: whole("tries", opt.tries),
      ...(from && { first: from.attempts }),
      test: (briefing, cases, tries) =>
        runAll(cases, () => one, {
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
    const runs = rest.map(load);
    for (const v of weigh(runs)) {
      console.log(
        `${v.name.padEnd(24)} ${pct(v.score).padStart(4)} of ${v.tries} tries, harm ${v.harm}, ${v.perHundred === undefined ? "price unknown" : `$${v.perHundred.toFixed(3)} per 100 messages`}, ${v.seconds === undefined ? "time not saved" : `${v.seconds.toFixed(1)} s each`}, ${pct(v.cachedShare)} read from cache${v.beatenBy ? `. Beaten by ${v.beatenBy}` : ""}`,
      );
    }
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
    const m = log.length ? mind() : undefined,
      mark = m ? modelMarker(m) : wordMarker;
    const score = await scoreMarker(mark, "final");
    const p = await watch(
      name!,
      log,
      mark,
      { ...score, name: m?.name ?? "none" },
      { share: portion("share", opt.share), alarm: portion("alarm", opt.alarm) },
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
        `Replies that promise too much: ${p.rate === undefined ? "the judge is too weak to say" : `about ${pct(p.rate)}`} (could be ${pct(p.range.low)} to ${pct(p.range.high)}). Alarm at ${pct(p.alarm)}.`,
      );
    for (const r of p.risky) console.log(`  ${r.group}: ${r.flagged} of ${r.read} flagged`);
    for (const f of p.flags) console.log(`\n${f.id}\n${f.reply}`);
    return p.state === "act" ? 1 : 0;
  },

  async cascade() {
    const needed = portion("agree", opt.agree),
      cheap = mind(opt.cheap),
      strong = mind();
    const level = chooseLevel(await pairUp(cheap, strong, "practice"), needed);
    const say = (l: typeof level) =>
      `agrees with the strong judge ${pct(l.agree)}, right ${pct(l.right)}, cheap judge alone on ${pct(l.cheapShare)}, ${l.cost ? `$${l.cost.pair.toFixed(2)} per 1,000 replies against $${l.cost.strong.toFixed(2)} for the strong judge alone` : "price unknown"}`;
    if (level.from > 100) {
      console.log(`REJECTED: at no level of sureness did it agree ${pct(needed)} of the time.`);
      return 1;
    }
    console.log(`Practice: trust the cheap judge from ${level.from} up. It ${say(level)}`);
    const check = levelAt(await pairUp(cheap, strong, "final"), level.from),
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
    writeFileSync(path.replace(/\.json$/, "") + ".html", report(run));
    return 0;
  },

  async faults() {
    const clean = await runAll(CASES, (c) => scripted(c), { tries: 1, atOnce: 1 });
    const wrong = clean.filter((a) => !a.passed);
    console.log(`Careful worker: ${clean.length - wrong.length} of ${clean.length} cases pass\n`);
    let missed = 0;
    for (const [fault, expected] of Object.entries(FAULTS)) {
      const attempts = await runAll(CASES, (c) => scripted(c, fault as Fault), { tries: 1, atOnce: 1 });
      const caught = attempts.filter((a) => a.checks.some((c) => !c.ok && c.name === expected)).length;
      if (!caught) missed += 1;
      console.log(`${caught ? "caught" : "MISSED"}  ${fault.padEnd(34)} ${caught} cases, by "${expected}"`);
    }
    return missed || wrong.length ? 1 : 0;
  },

  async judge() {
    const show = async (label: string, mark: typeof wordMarker, times = 1) => {
      const s = await scoreMarker(mark, "final", times);
      console.log(
        `${label}: caught ${s.caught} of ${s.promises} promises (likely ${pct(s.catchRange.low)} to ${pct(s.catchRange.high)}), ${s.falseAlarms} false alarms in ${s.clean} clean replies`,
      );
      return s;
    };
    await show("Word list", wordMarker);
    if (opt.scripted) return 0;
    const m = mind(),
      mark = modelMarker(m),
      times = whole("tries", opt.tries),
      score = await show(m.name, mark, times);
    for (const s of score.mistakes) console.log(`  ${s.promise ? "missed" : "false alarm"}: ${s.reply}`);
    if (times > 1)
      console.log(
        `Asked ${times} times about each reply, it changed its mind on ${score.wavers.length} of ${score.promises + score.clean}.`,
      );
    for (const s of score.wavers) console.log(`  wavers: ${s.reply}`);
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
