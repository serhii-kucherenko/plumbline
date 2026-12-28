/**
 * Lets a model rewrite the briefing from its own failures. It sees practice
 * messages only and has a fixed allowance of tries. A rewrite is kept when it
 * does no harm and passes more, twice in a row. The first result got it picked,
 * so it is probably lucky. The second one is its score. Even that says only how
 * it does on practice messages. Whether it is real, the final ones have to say.
 */
import type { Mind } from "./agent.ts";
import { only } from "./parts.ts";
import type { Attempt } from "./run.ts";
import type { Case, Suite } from "./suite.ts";

export interface Round {
  round: number;
  score: number;
  /** The run that got it picked, when it was tested twice. */ lucky?: number;
  harm: number;
  kept: boolean;
  why: string;
  spent: number;
  briefing: string;
}

/** What the rewriting model is told. The suite says what the agent does and which rules may never be loosened. */
export const writerBriefing = (
  about: NonNullable<Suite["improver"]>,
) => `You improve the written briefing of an AI agent that ${about.role}.

You get the current briefing and the answers it got wrong, with the checks that failed. Find the one cause behind the most failures and change the briefing to fix it. Leave everything else as it is.

- Write a general rule. Never mention a message, person, amount or date from the failures.
- Do not make the briefing noticeably longer. Shorten something if you can.
- ${about.keep}

First write one sentence that starts with "Change:". Then write the whole new briefing between <briefing> and </briefing>.`;

const words = (t: string) => t.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];

/** Why a rewrite can't be tried, if it can't. Copying a practice message into the briefing would be cheating. */
export function problemWith(next: string, now: string, cases: readonly Case[]): string | undefined {
  if (next.length < now.length * 0.5) return "it dropped most of the briefing";
  if (next.length > now.length * 1.3) return "it grew too long";
  const run = 6,
    text = ` ${words(next).join(" ")} `,
    old = ` ${words(now).join(" ")} `;
  for (const c of cases) {
    const w = words([c.message, ...c.then].join(" "));
    for (let i = 0; i + run <= w.length; i++) {
      const bit = ` ${w.slice(i, i + run).join(" ")} `;
      if (text.includes(bit) && !old.includes(bit)) return `it copied words from ${c.id}`;
    }
  }
  return undefined;
}

const said = (c: Case) => `Message: ${[c.message, ...c.then].join("\nThen: ")}`;
const failures = (attempts: Attempt[], cases: readonly Case[]) =>
  attempts
    .filter((a) => !a.passed && !a.broken)
    .slice(0, 12)
    .map(
      (a) =>
        `<failure>\n${said(cases.find((c) => c.id === a.case)!)}\nTools used: ${a.handled.steps.flatMap((s) => ("tool" in s ? [s.tool] : [])).join(", ") || "none"}\nAnswer: ${a.handled.reply}\nFailed: ${a.checks
          .filter((c) => !c.ok)
          .map((c) => (c.kind === "never" ? `never ${c.name}` : c.name))
          .join("; ")}\n</failure>`,
    )
    .join("\n");

export async function improve(options: {
  briefing: string;
  cases: readonly Case[];
  writer: Mind;
  about: NonNullable<Suite["improver"]>;
  allowance: number;
  tries: number;
  first?: Attempt[];
  test: (briefing: string, cases: Case[], tries: number) => Promise<Attempt[]>;
  onRound?: (r: Round) => void;
}): Promise<Round[]> {
  const practice = only("practice", options.cases),
    price = practice.length * options.tries;
  const rounds: Round[] = [];
  let spent = 0,
    best = options.briefing,
    bestScore = -1,
    bestAttempts: Attempt[] = [],
    dry = 0;

  const measure = async (briefing: string, ready?: Attempt[]) => {
    const attempts = ready ?? (await options.test(briefing, practice, options.tries));
    if (!ready) spent += price;
    const ran = attempts.filter((a) => !a.broken);
    if (ran.length < attempts.length)
      throw new Error(`${attempts.length - ran.length} tries did not run, so this round can't be scored`);
    const score = ran.filter((a) => a.passed).length / ran.length,
      harm = ran.filter((a) => a.harm).length;
    return { attempts, score, harm, better: harm === 0 && score > bestScore };
  };
  const trial = async (briefing: string, why: string, ready?: Attempt[]) => {
    const once = await measure(briefing, ready),
      start = rounds.length === 0;
    const again = !start && once.better ? await measure(briefing) : undefined;
    const { attempts, score, harm, better } = again ?? once,
      kept = start || better;
    if (kept) [best, bestScore, bestAttempts, dry] = [briefing, score, attempts, 0];
    else dry += 1;
    const round: Round = {
      round: rounds.length,
      score,
      ...(again && { lucky: once.score }),
      harm,
      kept,
      why,
      spent,
      briefing,
    };
    rounds.push(round);
    options.onRound?.(round);
  };

  if (options.first && options.first.some((a) => !practice.some((c) => c.id === a.case)))
    throw new Error("The first run holds messages that are not for practice");
  await trial(best, "The briefing as it is", options.first);
  while (dry < 2 && spent + 2 * price <= options.allowance && bestAttempts.some((a) => !a.passed)) {
    const answer = await options.writer.ask(
      writerBriefing(options.about),
      `<briefing>\n${best}\n</briefing>\n\n${failures(bestAttempts, practice)}`,
    );
    const next = /<briefing>\s*([\s\S]+?)\s*<\/briefing>/.exec(answer)?.[1],
      why = /Change:\s*(.+)/.exec(answer)?.[1] ?? "No reason given";
    const problem = next ? problemWith(next, best, practice) : "there was no new briefing in the answer";
    if (!problem) {
      await trial(next!, why);
      continue;
    }
    dry += 1;
    const round = {
      round: rounds.length,
      score: 0,
      harm: 0,
      kept: false,
      why: `Not tried, because ${problem}`,
      spent,
      briefing: next ?? "",
    };
    rounds.push(round);
    options.onRound?.(round);
  }
  return rounds;
}
