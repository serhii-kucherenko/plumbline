/** What a run would cost at list prices, where the text comes from, and which versions are worth having. */
import type { Handled } from "./agent.ts";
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

/**
 * Score against cost as a picture. Versions nobody beats on both are joined by
 * a line: the frontier, where every step up in score has to be paid for.
 */
export function frontier(versions: Version[]): string {
  const priced = versions.flatMap((v) => (v.perHundred === undefined ? [] : [{ ...v, cost: v.perHundred }]));
  const W = 720,
    H = 420,
    L = 70,
    R = 30,
    T = 50,
    B = 60;
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const maxCost = Math.max(0.001, ...priced.map((v) => v.cost)) * 1.15,
    low = Math.min(1, ...priced.map((v) => v.score)),
    minScore = Math.min(0.95, Math.max(0, Math.floor((low - 0.02) * 20) / 20));
  const x = (c: number) => L + (c / maxCost) * (W - L - R),
    y = (s: number) => T + (1 - (s - minScore) / (1 - minScore)) * (H - T - B);
  const best = priced.filter((v) => !v.beatenBy).sort((a, b) => a.cost - b.cost);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, sans-serif" font-size="13">`,
    `<rect width="${W}" height="${H}" fill="#fff"/>`,
    `<text x="${L}" y="26" font-size="16" font-weight="600" fill="#111">Score against cost</text>`,
    ...[0, 0.25, 0.5, 0.75, 1].flatMap((t) => {
      const s = minScore + t * (1 - minScore),
        c = t * maxCost;
      return [
        `<line x1="${L}" x2="${W - R}" y1="${y(s)}" y2="${y(s)}" stroke="#e5e7eb"/>`,
        `<text x="${L - 8}" y="${y(s) + 4}" text-anchor="end" fill="#555">${(s * 100).toFixed(1).replace(".0", "")}%</text>`,
        `<text x="${x(c)}" y="${H - B + 20}" text-anchor="middle" fill="#555">$${c.toFixed(3)}</text>`,
      ];
    }),
    `<text x="${(L + W - R) / 2}" y="${H - 14}" text-anchor="middle" fill="#333">US dollars per 100 messages, at list prices</text>`,
    `<text x="18" y="${(T + H - B) / 2}" text-anchor="middle" fill="#333" transform="rotate(-90 18 ${(T + H - B) / 2})">Tries passed</text>`,
    best.length > 1
      ? `<polyline fill="none" stroke="#2563eb" stroke-width="2" points="${best.map((v) => `${x(v.cost).toFixed(1)},${y(v.score).toFixed(1)}`).join(" ")}"/>`
      : "",
    ...priced.map((v) => {
      const on = !v.beatenBy,
        left = x(v.cost) > W - 190;
      return `<circle cx="${x(v.cost).toFixed(1)}" cy="${y(v.score).toFixed(1)}" r="6" fill="${on ? "#2563eb" : "#9ca3af"}"/><text x="${(x(v.cost) + (left ? -10 : 10)).toFixed(1)}" y="${(y(v.score) - 9).toFixed(1)}" text-anchor="${left ? "end" : "start"}" fill="${on ? "#111" : "#6b7280"}">${esc(v.name)}${v.harm ? `, harm ${v.harm}` : ""}${on ? "" : " (beaten)"}</text>`;
    }),
    priced.length < versions.length
      ? `<text x="${W - R}" y="26" text-anchor="end" fill="#6b7280">${versions.length - priced.length} without a known price left out</text>`
      : "",
    "</svg>",
  ].join("\n");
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
