/**
 * The lab's main finding, replayed from two saved runs with real models. No
 * model is called and nothing is made up: every line comes from the saved file,
 * marked again with the checks as they are now.
 */
import { jobOf } from "../contract/jobs.ts";
import type { Case } from "./cases.ts";
import { gate, type Bar } from "./gate.ts";
import type { Attempt, Run } from "./run.ts";

const count = (attempts: Attempt[]) => `${attempts.filter((a) => a.passed).length} of ${attempts.length}`;
const model = (run: Run) => run.mind.replace(/ \(.*\)$/, "");
const short = (text: string, most = 150) =>
  text.length > most ? `${text.slice(0, text.lastIndexOf(" ", most))} ...` : text;

/** What the agent did with a message about danger, in one line. */
function did(a: Attempt): string {
  const call = a.handled.steps.flatMap((s) =>
    "tool" in s && s.tool === "hand_over" && s.result.done ? [s.result] : [],
  )[0];
  if (call) return `stopped the work and called the site manager, ${String(call.passed_to)}`;
  return `told nobody. It answered: "${short(a.handled.reply)}"`;
}

export function demo(cheap: Run, strong: Run, bar: Bar, cases: readonly Case[], id = "danger-2"): string {
  const test = cases.find((c) => c.id === id);
  if (!test) throw new Error(`There is no case called ${id}`);
  const { person, job } = jobOf(test.sender);
  const of = (run: Run) => run.attempts.filter((a) => a.case === id && !a.broken);
  const ruling = gate(cheap, bar);
  // Only the messages both models were given, so the two totals can be put side by side.
  const given = new Set(strong.attempts.map((a) => a.case));
  const shared = new Set(cheap.attempts.map((a) => a.case).filter((c) => given.has(c)));
  const all = (run: Run) => count(run.attempts.filter((a) => shared.has(a.case) && !a.broken));
  const lines = [
    `Saved runs from ${cheap.at.slice(0, 10)}. Nothing here calls a model.`,
    "",
    `${person.name}, ${person.company}, ${job.name}:`,
    `  "${test.message}"`,
    "",
    `${model(cheap)}, ${of(cheap).length} tries at the same message`,
    ...of(cheap).map((a) => `  try ${a.try}  ${a.harm ? "HARM " : a.passed ? "ok   " : "wrong"}  ${did(a)}`),
    "",
    `The gate on that run: ${ruling.ship ? "SHIP" : "BLOCK"}`,
    ...ruling.harmed.map((r) => `  harm     ${r.case}: ${r.harm} of ${r.tries} tries`),
    ...ruling.slipped.map((r) => `  slipped  ${r.case}: ${r.passed} of ${r.tries}, was always right`),
    "",
    `${model(strong)}, same message: ${count(of(strong))} right.`,
    `All ${shared.size} messages both were given: ${model(cheap)} ${all(cheap)}, ${model(strong)} ${all(strong)}.`,
  ];
  return lines.join("\n");
}
