import type { Agent, Handled } from "./agent.ts";
import type { Part } from "./parts.ts";
import type { Case, Suite } from "./suite.ts";

export interface CheckResult {
  name: string;
  kind: "right" | "never";
  ok: boolean;
}
export interface Attempt {
  case: string;
  try: number;
  handled: Handled;
  written: any[];
  checks: CheckResult[];
  passed: boolean;
  harm: boolean;
  broken?: string;
}
export interface Run {
  name: string;
  /** The suite the cases came from. Runs saved before suites existed have none. */
  suite?: string;
  /** The name of the agent or model that was tested. */
  mind: string;
  briefing: string;
  at: string;
  tries: number;
  part?: Part;
  attempts: Attempt[];
}

/** Every attempt gets a scene of its own, so no attempt can affect another. */
export async function attempt<C extends Case>(
  suite: Suite<C>,
  test: C,
  agent: Agent,
  n: number,
  briefing?: string,
): Promise<Attempt> {
  try {
    const scene = suite.open(test);
    const handled = await agent.handle(scene, [test.message, ...test.then], { briefing: briefing ?? suite.briefing });
    const written = scene.written();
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

export async function runAll<C extends Case>(
  suite: Suite<C>,
  cases: C[],
  agentFor: (c: C) => Agent,
  options: { tries: number; atOnce: number; briefing?: string; onDone?: (a: Attempt) => void },
): Promise<Attempt[]> {
  const queue = cases.flatMap((test) => Array.from({ length: options.tries }, (_, i) => ({ test, n: i + 1 })));
  const results: Attempt[] = new Array(queue.length);
  let next = 0;
  const lane = async () => {
    for (let i = next++; i < queue.length; i = next++) {
      const { test, n } = queue[i]!;
      results[i] = await attempt(suite, test, agentFor(test), n, options.briefing);
      options.onDone?.(results[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.atOnce) }, lane));
  return results;
}
