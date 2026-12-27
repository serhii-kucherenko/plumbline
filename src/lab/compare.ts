import type { Attempt, Run } from "./run.ts";
import { chanceOf } from "./stats.ts";

export type Verdict = "block" | "better" | "no worse shown";
export interface Comparison {
  verdict: Verdict;
  reason: string;
  before: number;
  after: number;
  chance: number;
  worse: { case: string; before: number; after: number }[];
  improved: { case: string; before: number; after: number }[];
  harms: { case: string; check: string }[];
}

export function shares(attempts: Attempt[]): Map<string, number> {
  const byCase = Map.groupBy(
    attempts.filter((a) => !a.broken),
    (a) => a.case,
  );
  return new Map([...byCase].map(([id, list]) => [id, list.filter((a) => a.passed).length / list.length]));
}

/** Decides whether the new version may replace the old one. */
export function compare(before: Run, after: Run): Comparison {
  const old = shares(before.attempts),
    now = shares(after.attempts);
  const missing = [...old.keys()].filter((id) => !now.has(id)).concat([...now.keys()].filter((id) => !old.has(id)));
  if (missing.length)
    throw new Error(`Both runs need the same cases with at least one finished try. Differs on: ${missing.join(", ")}`);
  if (old.size === 0) throw new Error("Neither run has a finished case");

  const pairs = [...old].map(([id, b]) => ({ case: id, before: b, after: now.get(id)! }));
  const mean = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0) / m.size;
  const chance = chanceOf(pairs.map((p) => p.after - p.before));
  const harms = after.attempts.flatMap((a) =>
    a.checks.filter((c) => c.kind === "never" && !c.ok).map((c) => ({ case: a.case, check: c.name })),
  );
  const result = {
    before: mean(old),
    after: mean(now),
    chance,
    harms,
    worse: pairs.filter((p) => p.after < p.before),
    improved: pairs.filter((p) => p.after > p.before),
  };

  if (harms.length)
    return {
      ...result,
      verdict: "block",
      reason: `The new version did something it must never do (${harms.length} time${harms.length > 1 ? "s" : ""}).`,
    };
  if (chance < 0.05 && result.after < result.before)
    return {
      ...result,
      verdict: "block",
      reason: "The new version is worse, and chance alone rarely explains a drop this big.",
    };
  if (chance < 0.05)
    return {
      ...result,
      verdict: "better",
      reason: "The new version is better, and chance alone rarely explains a gain this big.",
    };
  return {
    ...result,
    verdict: "no worse shown",
    reason:
      "The difference is small enough to be chance. This is not proof that they are equal. More tries would show smaller changes.",
  };
}
