/** What a run would cost at list prices, where the text comes from, and which versions are worth having. */
import type { Handled } from "../desk/loop.ts";
import type { Run } from "./run.ts";

/** US dollars per million tokens, checked on 24 December 2026. Storing in the cache costs 1.25 times reading fresh. */
export const PRICES: Record<string, { read: number; cached: number; write: number }> = {
  "claude-haiku-5-5": { read: 0.1, cached: 0.01, write: 0.5 },
  "claude-sonnet-5-6": { read: 2, cached: 0.1, write: 10 },
  "claude-opus-5-6": { read: 4, cached: 0.2, write: 20 },
};

export function costOf(
  mind: string,
  h: Pick<Handled, "tokensIn" | "tokensOut" | "cached" | "stored">,
): number | undefined {
  const p = PRICES[mind.split(" ")[0]!];
  if (!p) return undefined;
  const cached = h.cached ?? 0,
    stored = h.stored ?? 0,
    fresh = h.tokensIn - cached - stored;
  return (fresh * p.read + cached * p.cached + stored * p.read * 1.25 + h.tokensOut * p.write) / 1e6;
}

export interface Version {
  name: string;
  mind: string;
  score: number;
  tries: number;
  harm: number;
  perHundred?: number;
  seconds?: number;
  cachedShare: number;
  beatenBy?: string;
}

const middle = (xs: number[]) => {
  const s = xs.toSorted((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export function versionOf(run: Run): Version {
  const ran = run.attempts.filter((a) => !a.broken);
  if (!ran.length) throw new Error(`${run.name} has no finished tries`);
  const costs = ran.map((a) => costOf(run.mind, a.handled)),
    seconds = ran.flatMap((a) => a.handled.seconds ?? []);
  const sum = (pick: (h: Handled) => number) => ran.reduce((t, a) => t + pick(a.handled), 0);
  return {
    name: run.name,
    mind: run.mind,
    tries: ran.length,
    score: ran.filter((a) => a.passed).length / ran.length,
    harm: ran.filter((a) => a.harm).length,
    ...(costs.every((c) => c !== undefined) && { perHundred: (costs.reduce((a, b) => a + b, 0) / ran.length) * 100 }),
    ...(seconds.length === ran.length && { seconds: middle(seconds) }),
    cachedShare:
      sum((h) => h.cached ?? 0) /
      Math.max(
        1,
        sum((h) => h.tokensIn),
      ),
  };
}

/** A version is beaten when another one is at least as good and at least as cheap, and better at one of the two. */
export function weigh(runs: Run[]): Version[] {
  const sets = runs.map((r) => [...new Set(r.attempts.map((a) => a.case))].sort().join());
  if (new Set(sets).size > 1) throw new Error("These runs used different cases, so their scores can't be compared");
  const all = runs.map(versionOf);
  return all.map((v) => {
    const by =
      v.perHundred === undefined
        ? undefined
        : all.find(
            (o) =>
              o !== v &&
              o.perHundred !== undefined &&
              o.score >= v.score &&
              o.perHundred <= v.perHundred! &&
              (o.score > v.score || o.perHundred < v.perHundred!),
          );
    return by ? { ...v, beatenBy: by.name } : v;
  });
}

/** Which tools send the most text back to the model. It is read again on every later move, so it is the first place to cut. */
export function biggestResults(run: Run): { tool: string; calls: number; letters: number }[] {
  const steps = run.attempts.flatMap((a) => a.handled.steps.flatMap((s) => ("tool" in s ? [s] : [])));
  return [...Map.groupBy(steps, (s) => s.tool)]
    .map(([tool, list]) => ({
      tool,
      calls: list.length,
      letters: list.reduce((n, s) => n + JSON.stringify(s.result).length, 0),
    }))
    .sort((a, b) => b.letters - a.letters);
}
