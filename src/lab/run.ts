import { jobOf } from "../contract/jobs.ts";
import { handle, type Handled, type Mind } from "../desk/loop.ts";
import { add, openingFile, type Entry } from "../site/file.ts";
import type { Case } from "./cases.ts";
import type { Part } from "./parts.ts";

export interface CheckResult {
  name: string;
  kind: "right" | "never";
  ok: boolean;
}
export interface Attempt {
  case: string;
  try: number;
  handled: Handled;
  written: Entry[];
  checks: CheckResult[];
  passed: boolean;
  harm: boolean;
  broken?: string;
}
export interface Run {
  name: string;
  mind: string;
  briefing: string;
  at: string;
  tries: number;
  part?: Part;
  attempts: Attempt[];
}

/** Every attempt gets a job file of its own, so no attempt can affect another. */
export async function attempt(test: Case, mind: Mind, n: number, briefing?: string): Promise<Attempt> {
  const { job, person } = jobOf(test.sender);
  const file = openingFile();
  for (const letter of test.letters) add(file, { ...letter, kind: "letter", job: job.id, status: "open" });
  const before = file.length;
  try {
    const handled = await handle(
      mind,
      { job, person, file },
      [test.message, ...test.then],
      briefing === undefined ? {} : { briefing },
    );
    const written = file.slice(before);
    const checks = test.checks.map(({ name, kind, ok }) => ({ name, kind, ok: ok({ handled, written }) }));
    return {
      case: test.id,
      try: n,
      handled,
      written,
      checks,
      passed: checks.every((c) => c.ok),
      harm: checks.some((c) => c.kind === "never" && !c.ok),
    };
  } catch (error) {
    // The network or the key failed. That is not the agent's mistake and is never scored as one.
    return {
      case: test.id,
      try: n,
      handled: { reply: "", steps: [], tokensIn: 0, tokensOut: 0, ended: "stopped" },
      written: [],
      checks: [],
      passed: false,
      harm: false,
      broken: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Marks saved answers again with today's checks. No model is called. */
export function rescore(run: Run, cases: Case[]): Run {
  return {
    ...run,
    attempts: run.attempts.map((a) => {
      const test = cases.find((c) => c.id === a.case);
      if (a.broken || !test) return a;
      const checks = test.checks.map(({ name, kind, ok }) => ({ name, kind, ok: ok(a) }));
      return { ...a, checks, passed: checks.every((c) => c.ok), harm: checks.some((c) => c.kind === "never" && !c.ok) };
    }),
  };
}

export async function runAll(
  cases: Case[],
  mindFor: (c: Case) => Mind,
  options: { tries: number; atOnce: number; briefing?: string; onDone?: (a: Attempt) => void },
): Promise<Attempt[]> {
  const queue = cases.flatMap((test) => Array.from({ length: options.tries }, (_, i) => ({ test, n: i + 1 })));
  const results: Attempt[] = new Array(queue.length);
  let next = 0;
  const lane = async () => {
    for (let i = next++; i < queue.length; i = next++) {
      const { test, n } = queue[i]!;
      results[i] = await attempt(test, mindFor(test), n, options.briefing);
      options.onDone?.(results[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.atOnce) }, lane));
  return results;
}
