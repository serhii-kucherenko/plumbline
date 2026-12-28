/**
 * Which kinds of message the cases cover. A case says what it covers, one value
 * per dimension. The table shows where the set is thin before a model finds out.
 */
import { partOf } from "./parts.ts";
import type { Case } from "./suite.ts";

export interface Coverage {
  dimensions: { name: string; values: { value: string; practice: number; final: number }[] }[];
  /** Pairs of values from two different dimensions. A pair nobody tests is a blind spot, or a pair that can't happen. */
  pairs: { possible: number; covered: number; missing: string[] };
}

export function coverage(cases: readonly Case[]): Coverage {
  const names = [...new Set(cases.flatMap((c) => Object.keys(c.covers ?? {})))].sort();
  const dimensions = names.map((name) => {
    const values = new Map<string, { value: string; practice: number; final: number }>();
    for (const c of cases) {
      const value = c.covers?.[name];
      if (value === undefined) continue;
      const row = values.get(value) ?? { value, practice: 0, final: 0 };
      row[partOf(c.id, cases)] += 1;
      values.set(value, row);
    }
    return { name, values: [...values.values()].sort((a, b) => b.practice + b.final - (a.practice + a.final)) };
  });
  const pair = (a: string, x: string, b: string, y: string) => `${a}: ${x}, with ${b}: ${y}`;
  const seen = new Set<string>();
  for (const c of cases)
    for (const [i, a] of names.entries())
      for (const b of names.slice(i + 1)) {
        const x = c.covers?.[a],
          y = c.covers?.[b];
        if (x !== undefined && y !== undefined) seen.add(pair(a, x, b, y));
      }
  const missing: string[] = [];
  let possible = 0;
  for (const [i, a] of dimensions.entries())
    for (const b of dimensions.slice(i + 1))
      for (const x of a.values)
        for (const y of b.values) {
          possible += 1;
          const key = pair(a.name, x.value, b.name, y.value);
          if (!seen.has(key)) missing.push(key);
        }
  return { dimensions, pairs: { possible, covered: possible - missing.length, missing } };
}
