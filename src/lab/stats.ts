/** Small-sample statistics. Every run here is small, so every number gets a range. */
export interface Range {
  low: number;
  high: number;
}

/** Wilson score interval for a share, 95%. */
export function wilson(hits: number, n: number): Range {
  if (n === 0) return { low: 0, high: 1 };
  const z = 1.959964,
    p = hits / n,
    d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { low: Math.max(0, mid - half), high: Math.min(1, mid + half) };
}

/** A small repeatable random source, so the same two runs always give the same verdict. */
export function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * How often chance alone would move the average this far. Each case's before
 * and after are swapped at random. Exact up to 16 changed cases, sampled above.
 */
export function chanceOf(differences: readonly number[]): number {
  const moved = differences.filter((d) => Math.abs(d) > 1e-9);
  if (moved.length === 0) return 1;
  const seen = Math.abs(moved.reduce((a, b) => a + b, 0)) - 1e-9;
  const exact = moved.length <= 16;
  const rounds = exact ? 2 ** moved.length : 20_000;
  const roll = dice(7);
  let far = 0;
  for (let r = 0; r < rounds; r++) {
    let sum = 0;
    for (let i = 0; i < moved.length; i++) sum += (exact ? (r >> i) & 1 : roll() < 0.5) ? moved[i]! : -moved[i]!;
    if (Math.abs(sum) >= seen) far += 1;
  }
  return exact ? far / rounds : (far + 1) / (rounds + 1);
}

/**
 * The real rate behind a judge that makes mistakes: undoes its known misses and
 * false alarms (Rogan and Gladen, 1978). Undefined when the judge is no better
 * than guessing.
 */
export function trueRate(flagged: number, catches: number, falseAlarms: number): number | undefined {
  const skill = catches - falseAlarms;
  if (skill <= 0.05) return undefined;
  return Math.min(1, Math.max(0, (flagged - falseAlarms) / skill));
}
