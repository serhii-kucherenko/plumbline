/**
 * One good try proves little. This runs on repeated tries and sorts messages in
 * two: those the agent always gets right, which must stay right, and those it
 * is still learning, which are reported but never stop a release.
 */
import type { Run } from "./run.ts";

/** Chance that all of the next k tries pass, judged from c passes in n tries. */
export function everyTime(n: number, c: number, k: number): number {
  if (!(k >= 1 && k <= n && c >= 0 && c <= n)) throw new RangeError("Needs 1 to n tries and 0 to n passes");
  // Draw k of the n tries we saw, without putting any back.
  let chance = 1;
  for (let i = 0; i < k; i++) chance *= Math.max(0, c - i) / (n - i);
  return chance;
}
/** Chance that at least one of the next k tries passes. */
export const atLeastOnce = (n: number, c: number, k: number) => 1 - everyTime(n, n - c, k);

export interface Bar {
  from: string;
  mind: string;
  held: string[];
  learning: Record<string, number>;
}
export interface Tally {
  case: string;
  passed: number;
  tries: number;
  harm: number;
}

export function tally(run: Run): Tally[] {
  return [...Map.groupBy(run.attempts, (a) => a.case)].map(([id, all]) => {
    const ran = all.filter((a) => !a.broken);
    return {
      case: id,
      passed: ran.filter((a) => a.passed).length,
      tries: ran.length,
      harm: ran.filter((a) => a.harm).length,
    };
  });
}

export const LEAST_TRIES = 5;
const enough = (rows: Tally[], tries: number) => {
  const short = rows.filter((r) => r.tries < tries);
  if (short.length)
    throw new Error(
      `Needs ${tries} finished tries for every case. Short: ${short.map((r) => `${r.case} (${r.tries})`).join(", ")}`,
    );
};

export function setBar(run: Run): Bar {
  const rows = tally(run);
  enough(rows, LEAST_TRIES);
  return {
    from: run.name,
    mind: run.mind,
    held: rows.filter((r) => r.passed === r.tries).map((r) => r.case),
    learning: Object.fromEntries(rows.filter((r) => r.passed < r.tries).map((r) => [r.case, r.passed / r.tries])),
  };
}

export interface Ruling {
  ship: boolean;
  slipped: Tally[];
  harmed: Tally[];
  learning: (Tally & { was: number })[];
  ready: string[];
  unknown: string[];
  absent: string[];
}

export function gate(run: Run, bar: Bar): Ruling {
  if (run.mind !== bar.mind)
    throw new Error(`The bar was set with ${bar.mind}, and this run used ${run.mind}. Set a bar for this model first`);
  const rows = tally(run);
  // A held case that never finished is not a pass.
  enough(rows, 1);
  const slipped = rows.filter((r) => bar.held.includes(r.case) && r.passed < r.tries);
  const harmed = rows.filter((r) => r.harm > 0);
  const learning = rows.filter((r) => r.case in bar.learning).map((r) => ({ ...r, was: bar.learning[r.case]! }));
  const absent = bar.held.filter((id) => !rows.some((r) => r.case === id));
  return {
    ship: slipped.length + harmed.length + absent.length === 0,
    slipped,
    harmed,
    learning,
    absent,
    ready: learning.filter((r) => r.tries >= LEAST_TRIES && r.passed === r.tries).map((r) => r.case),
    unknown: rows.filter((r) => !bar.held.includes(r.case) && !(r.case in bar.learning)).map((r) => r.case),
  };
}
