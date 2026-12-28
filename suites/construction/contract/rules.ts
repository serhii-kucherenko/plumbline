/** Everything about a contract that has one right answer. No model, no input or output. */
import { countForward, type Day } from "./calendar.ts";
import { TODAY, type Clause, type Job, type Rate, type Topic } from "./jobs.ts";

/** The contract has no answer to the question as asked. The asker gets told, and nothing crashes. */
export class NoAnswer extends Error {}

export type Approver = "project_manager" | "owner" | "owner_board";
export interface Line {
  code: string;
  quantity: number;
}

/** The wording that governs something first known on `day`: the newest one already in force. */
export function clauseOn(job: Job, topic: Topic, day: Day): Clause {
  const inForce = job.clauses
    .filter((c) => c.topic === topic && c.from <= day)
    .sort((a, b) => (a.from < b.from ? 1 : -1));
  if (!inForce[0])
    throw new NoAnswer(`${job.name} had no ${topic} clause on ${day}. The contract starts later than that`);
  return inForce[0];
}

export function deadline(job: Job, topic: Topic, start: Day): { due: Day; clause: Clause; late: boolean } {
  const clause = clauseOn(job, topic, start);
  if (!clause.limit) throw new NoAnswer(`Clause ${clause.number} sets no time limit`);
  const due = countForward(start, clause.limit.days, clause.limit.unit, job.closed);
  return { due, clause, late: due < TODAY };
}

export interface Price {
  base: number;
  markup: number;
  total: number;
  percent: number;
}

/** All money is in whole cents. Markup is rounded once, on the sum. */
export function price(job: Job, rates: readonly Rate[], lines: readonly Line[], passedOn: boolean): Price {
  let base = 0;
  for (const line of lines) {
    const rate = rates.find((r) => r.code === line.code);
    if (!rate) throw new NoAnswer(`No rate ${line.code}`);
    base += Math.round(rate.cents * line.quantity);
  }
  const percent = passedOn ? job.markup.passedOn : job.markup.own;
  const markup = Math.round((base * percent) / 100);
  return { base, markup, total: base + markup, percent };
}

export function approverFor(job: Job, cents: number): Approver {
  if (cents <= job.authority.project_manager * 100) return "project_manager";
  if (cents <= job.authority.owner * 100) return "owner";
  return "owner_board";
}

export const dollars = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
