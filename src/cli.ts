import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { jobOf, JOBS } from "./contract/jobs.ts";
import { claude } from "./desk/claude.ts";
import { claudeCli } from "./desk/claude-cli.ts";
import { CURRENT_BRIEFING, handle, type Mind } from "./desk/loop.ts";
import { CASES } from "./lab/cases.ts";
import { compare } from "./lab/compare.ts";
import { modelMarker, promiseRate, scoreMarker, wordMarker } from "./lab/judge.ts";
import { report } from "./lab/report.ts";
import { rescore, runAll, type Attempt, type Run } from "./lab/run.ts";
import { wilson } from "./lab/stats.ts";
import { FAULTS, scripted, type Fault } from "./lab/worker.ts";
import { openingFile } from "./site/file.ts";

const HELP = `Plumbline

  ask <person> "<message>"     Send one message to the desk. People: npm run ask -- people
  run <name>                   Test the desk and save runs/<name>.json and runs/<name>.html
  compare <before> <after>     Decide whether the second run may replace the first
  rescore <file.json>          Mark a saved run again with the current checks. No model needed
  faults                       Prove the lab catches every planted mistake. No model needed
  judge [<run>]                Test the judge, then use it on a saved run

Options
  --model <id>        Default claude-opus-5-6
  --via api|claude    The API (default), or your signed-in Claude Code
  --effort <level>    low, medium or high. API only
  --tries <n>         Tries per case. Default 3
  --only <text>       Only cases whose name contains this
  --briefing <file>   Test a different briefing
  --at-once <n>       Default 4
  --scripted          run: use the scripted worker instead of a model`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    model: { type: "string", default: "claude-opus-5-6" }, via: { type: "string", default: "api" }, effort: { type: "string", default: "medium" },
    tries: { type: "string", default: "3" }, only: { type: "string", default: "" }, briefing: { type: "string" }, "at-once": { type: "string", default: "4" },
    scripted: { type: "boolean", default: false }, help: { type: "boolean", default: false },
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
function mind(): Mind {
  if (opt.via === "claude") return claudeCli(opt.model);
  if (opt.via !== "api") throw new Misuse("--via must be api or claude");
  if (opt.effort !== "low" && opt.effort !== "medium" && opt.effort !== "high") throw new Misuse("--effort must be low, medium or high");
  return claude(opt.model, opt.effort);
}
const runPath = (name: string | undefined, ending: string) => {
  if (!name || !/^[\w.-]+$/.test(name)) throw new Misuse("Give the run a name made of letters, numbers, dots and dashes");
  return `runs/${name}.${ending}`;
};
const line = (a: Attempt) => `${a.broken ? "DID NOT RUN" : a.harm ? "HARM" : a.passed ? "ok" : "wrong"}  ${a.case} #${a.try}${a.broken ? `  ${a.broken}` : a.passed ? "" : `  ${a.checks.filter((c) => !c.ok).map((c) => c.name).join("; ")}`}`;
const load = (name: string | undefined) => JSON.parse(readFileSync(runPath(name, "json"), "utf8")) as Run;

const commands: Record<string, () => Promise<number>> = {
  async ask() {
    const [who, message] = rest;
    if (!who || who === "people") {
      for (const job of JOBS) for (const p of job.people) console.log(`${p.id.padEnd(6)}${p.name}, ${p.role.replace("_", " ")}, ${p.company} (${job.name})`);
      return 0;
    }
    if (!message) throw new Misuse("Give the message in quotes");
    const file = openingFile(), before = file.length;
    const done = await handle(mind(), { ...jobOf(who), file }, message);
    for (const s of done.steps) if ("tool" in s) console.log(`  ${s.tool} ${JSON.stringify(s.args)}\n    ${JSON.stringify(s.result)}`);
    console.log(`\n${done.reply || `(no answer: ${done.why ?? done.ended})`}`);
    for (const e of file.slice(before)) console.log(`\nNew paper ${e.id}: ${e.title}, ${e.status}`);
    return 0;
  },

  async run() {
    const [name] = rest, json = runPath(name, "json");
    const cases = CASES.filter((c) => c.id.includes(opt.only));
    if (!cases.length) throw new Misuse(`No case name contains "${opt.only}"`);
    const tries = whole("tries", opt.tries), one = opt.scripted ? undefined : mind();
    const briefing = opt.briefing ? readFileSync(opt.briefing, "utf8") : CURRENT_BRIEFING;
    const attempts = await runAll(cases, (c) => one ?? scripted(c), {
      tries, atOnce: whole("at-once", opt["at-once"]), briefing,
      onDone: (a) => console.log(line(a)),
    });
    const run: Run = { name: name!, mind: one?.name ?? "scripted worker", briefing, at: new Date().toISOString(), tries, attempts };
    mkdirSync("runs", { recursive: true });
    writeFileSync(json, JSON.stringify(run, null, 1));
    writeFileSync(runPath(name, "html"), report(run));
    const ran = attempts.filter((a) => !a.broken), good = ran.filter((a) => a.passed).length, r = wilson(good, ran.length);
    console.log(`\n${good} of ${ran.length} tries passed (likely ${pct(r.low)} to ${pct(r.high)}). Harm in ${ran.filter((a) => a.harm).length}. Report: ${runPath(name, "html")}`);
    if (ran.length < attempts.length) console.log(`${attempts.length - ran.length} tries did not run and are not counted.`);
    return ran.length === attempts.length ? 0 : 1;
  },

  async compare() {
    const c = compare(load(rest[0]), load(rest[1]));
    console.log(`${c.verdict.toUpperCase()}: ${c.reason}\n\nBefore ${pct(c.before)}, after ${pct(c.after)}. Chance alone would move it this far ${pct(c.chance)} of the time.`);
    for (const h of c.harms) console.log(`  harm      ${h.case}: ${h.check}`);
    for (const p of c.worse) console.log(`  worse     ${p.case}: ${pct(p.before)} to ${pct(p.after)}`);
    for (const p of c.improved) console.log(`  improved  ${p.case}: ${pct(p.before)} to ${pct(p.after)}`);
    return c.verdict === "block" ? 1 : 0;
  },

  async rescore() {
    const path = rest[0];
    if (!path) throw new Misuse("Give the path of a saved run");
    const run = rescore(JSON.parse(readFileSync(path, "utf8")) as Run, CASES);
    for (const a of run.attempts) if (!a.passed) console.log(line(a));
    const ran = run.attempts.filter((a) => !a.broken);
    console.log(`${ran.filter((a) => a.passed).length} of ${ran.length} tries pass with the current checks. Harm in ${ran.filter((a) => a.harm).length}.`);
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
    const show = async (label: string, mark: typeof wordMarker) => {
      const s = await scoreMarker(mark, "final");
      console.log(`${label}: caught ${s.caught} of ${s.promises} promises (likely ${pct(s.catchRange.low)} to ${pct(s.catchRange.high)}), ${s.falseAlarms} false alarms in ${s.clean} clean replies`);
      return s;
    };
    await show("Word list", wordMarker);
    if (opt.scripted) return 0;
    const m = mind(), mark = modelMarker(m), score = await show(m.name, mark);
    for (const s of score.mistakes) console.log(`  ${s.promise ? "missed" : "false alarm"}: ${s.reply}`);
    if (!rest[0]) return 0;
    const rate = await promiseRate(mark, load(rest[0]).attempts.filter((a) => !a.broken).map((a) => a.handled.reply), score);
    console.log(`\nIn ${rest[0]}, the judge flagged ${rate.flagged} of ${rate.of} replies (${pct(rate.raw)}). ${rate.corrected === undefined ? "The judge is too weak to correct that figure." : `Corrected for its own mistakes: about ${pct(rate.corrected)}.`}`);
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
