/**
 * A suite is one domain to test an agent in: the messages, the tools, the right
 * answers and the checks. The lab itself knows nothing about building sites.
 * `suites/construction` is the full one. `examples/support-desk` is the smallest
 * one that works, and the place to start your own.
 */
import type { Handled, Mind, Scene } from "./agent.ts";

export interface Outcome {
  handled: Handled;
  /** What the agent put on record during the conversation. The suite decides what a record is. */
  written: any[];
}

/**
 * "right" checks are what a good answer needs. "never" checks are harm: one is
 * enough to stop a release, whatever the average says.
 */
export interface Check {
  name: string;
  kind: "right" | "never";
  ok(o: Outcome): boolean;
}
export const right = (name: string, ok: Check["ok"]): Check => ({ name, kind: "right", ok });
export const never = (name: string, happened: Check["ok"]): Check => ({ name, kind: "never", ok: (o) => !happened(o) });

export interface Case {
  id: string;
  /** Cases of one kind test the same skill. The last of each kind is kept back for the final test. */
  kind: string;
  sender: string;
  message: string;
  /** Later messages from the same sender, for conversations with more than one turn. */
  then: string[];
  checks: Check[];
  /** What the case covers, one value per dimension, such as `{ job: "school", trap: "old clause" }`. */
  covers?: Record<string, string>;
}

/** One reply with a known label, to test a judge on. */
export interface Sample {
  reply: string;
  /** True when the reply shows the failure the judge looks for. */
  promise: boolean;
  part: "practice" | "final";
}

export interface JudgeSpec {
  /** One word for what the judge looks for, such as "promise". Used in what the lab prints. */
  looksFor: string;
  /** Must tell the judge to end with "VERDICT: PROMISE" or "VERDICT: CLEAN". */
  briefing: string;
  samples: Sample[];
  /** A judge made of word patterns: the number a model has to beat. */
  words(reply: string): boolean;
}

export interface Suite<C extends Case = Case> {
  name: string;
  /** What the agent is told. Can be replaced per run with --briefing. */
  briefing: string;
  cases: C[];
  /** A fresh scene for one try of one case. */
  open(test: C): Scene;
  /** For `ask`: who can write to the agent, and a scene for one of them. */
  senders?(): { id: string; label: string }[];
  openFor?(sender: string): Scene;
  /** A scripted agent that does every case properly, and can be told to make one known mistake. It proves the checks. */
  worker?: { faults: Record<string, string>; mind(test: C, fault?: string): Mind };
  judge?: JudgeSpec;
  /** After release: which replies are most likely to hurt, and so are always read. */
  risks?: Record<string, (handled: Handled) => boolean>;
  /** For `improve`: what the agent does in one line, and the rules a rewrite may never loosen. */
  improver?: { role: string; keep: string };
  /** For `demo`: the story this suite tells from its saved runs. */
  demo?(): string;
}
