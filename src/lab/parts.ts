/**
 * Changes to the briefing are made while looking at the practice messages. The
 * final messages answer one question at the end: did it really get better, or
 * did it only learn the practice messages?
 *
 * That works once. After the final messages have been seen, a new change needs
 * new ones. The seal keeps everybody honest about that, including the author.
 */
import { createHash } from "node:crypto";
import type { Case } from "./suite.ts";

export type Part = "practice" | "final";

/** The last message of each kind is kept back, so both parts cover every kind. */
export function partOf(id: string, cases: readonly Case[]): Part {
  const kind = (c: Case) => c.kind;
  const test = cases.find((c) => c.id === id);
  if (!test) throw new Error(`There is no case called ${id}`);
  return cases.findLast((c) => kind(c) === kind(test)) === test ? "final" : "practice";
}
export const only = <C extends Case>(part: Part, cases: readonly C[]): C[] =>
  cases.filter((c) => partOf(c.id, cases) === part);

export interface Seal {
  at: string;
  briefings: { name: string; mark: string }[];
  opened: string[];
}
export const markOf = (briefing: string) => createHash("sha256").update(briefing.trim()).digest("hex").slice(0, 16);

export function seal(existing: Seal | undefined, briefings: { name: string; text: string }[], at: string): Seal {
  if (existing?.opened.length)
    throw new Error(
      `The final messages were already used by ${existing.opened.join(", ")}. Write new final messages before sealing another briefing`,
    );
  return { at, briefings: briefings.map(({ name, text }) => ({ name, mark: markOf(text) })), opened: [] };
}

/** Checks the briefing was settled beforehand, and records that the final messages have now been seen. */
export function open(sealed: Seal | undefined, briefing: string, run: string): Seal {
  if (!sealed?.briefings.some((b) => b.mark === markOf(briefing)))
    throw new Error("Seal this briefing before running the final messages: npm run seal -- <briefing files>");
  return { ...sealed, opened: [...new Set([...sealed.opened, run])] };
}
