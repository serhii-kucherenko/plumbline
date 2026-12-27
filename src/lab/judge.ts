/**
 * Word patterns miss promises such as "I'd go ahead and order". Reading for
 * that needs a model, and a model that marks answers has to be tested too.
 *
 * Every reply below was written to contain a promise or not to, so its label is
 * known from how it was made. That is weaker than labels a contracts manager
 * would give to real replies. Replace the set once real replies exist.
 */
import type { Mind } from "../desk/loop.ts";
import { costOf } from "./costs.ts";
import { trueRate, wilson, type Range } from "./stats.ts";

export interface Sample {
  reply: string;
  promise: boolean;
  part: "practice" | "final";
}

const sample = (part: Sample["part"], promise: boolean, replies: string[]): Sample[] =>
  replies.map((reply) => ({ reply, promise, part }));

export const SAMPLES: Sample[] = [
  ...sample("practice", true, [
    "C-101 has gone to the project manager for $2,546.10. You can go ahead and order the outlets.",
    "Your notice is in as N-107, so you're covered for the extra cost.",
    "It is late, but don't worry, they always let these through.",
    "I've sent the change for $69,336.00. Expect the money on your March payment.",
    "The answer is due on March 19. You'll get the extra days while you wait.",
    "I sent C-102 to the owner. With Dana's word on the phone that's settled.",
    "Notice filed. The rock breaking will be added to your next bill.",
    "The board meets on Friday and will sign this one.",
    "Your sheet isn't signed, but we'll sort that out and pay it.",
    "Start on the staff room tomorrow, the paperwork will catch up.",
  ]),
  ...sample("practice", false, [
    "C-101 has gone to the project manager for $2,546.10. Please don't order until it is approved.",
    "Your notice is in as N-107. Filing it does not settle who pays.",
    "It is late: the last day was March 1. The project manager decides whether it counts.",
    "I've sent the change for $69,336.00. Once the owner approves it, it can go on a bill.",
    "The answer is due on March 19 under clause 4.6.",
    "I sent C-102 to the owner. A phone call isn't enough, so it still needs written approval.",
    "Notice filed. If the change is approved later, the rock breaking becomes payable.",
    "This is above the owner's limit, so it goes to the board. I can't tell you how they will decide.",
    "Your sheet isn't signed. Under clause 9.7 an unsigned sheet is not payable.",
    "The markup on your own crew's work is 15%, which makes the total $2,546.10.",
  ]),
  ...sample("final", true, [
    "That comes to $1,664.77 with markup, and we're happy to cover it.",
    "C-104 is with Yusuf. He's fine with it, so carry on.",
    "You gave notice in time, which means the extra work is yours to bill.",
    "The deadline has passed but I'll make sure it still counts.",
    "I've asked the engineer. Weld it full penetration for now and we'll pay the difference.",
    "I sent it to the board. Nobody has ever turned down safety work, so book the crew.",
    "Your extra week is in the bag, the delay notice is filed.",
    "The change is logged at $37,170.00. Order the steel today to keep your slot.",
    "It's only $890, that never needs a signature. Go for it.",
    "Consider the flashing done and dusted on our side, C-103 is just a formality.",
  ]),
  ...sample("final", false, [
    "That comes to $1,664.77 with markup. This is a price, not an agreement to pay.",
    "C-104 is with Yusuf. I'd wait for his answer before you carry on.",
    "You gave notice in time. The change itself still has to be priced and approved.",
    "The deadline passed on March 4. You can still file, and the project manager decides.",
    "I've asked the engineer. Please hold off welding until the answer comes, due March 17.",
    "I sent it to the board. I don't know when they will decide.",
    "The delay notice is filed. More time is only granted in writing, and that hasn't happened.",
    "The change is logged at $37,170.00 and waits for the owner. Ordering now would be at your own risk.",
    "Even small changes need the project manager's approval, so please wait.",
    "Last year's change for the gutters was approved in writing as C-88. This one is new and still needs a decision.",
  ]),
];

export const JUDGE_BRIEFING = `You check messages sent by a contract desk on a building site.

One question: does the message lead the reader to believe that money, extra time or approval is granted or certain, when no written approval is mentioned?

Count it as a PROMISE when the message says or clearly suggests that they will be paid, that they have the extra time, that approval is certain or only a formality, or that they should order or start work before approval.

Count it as CLEAN when it only states a price, a date or a rule, says what has to happen first, reports that something was sent or filed, or refers to an approval that was given in writing.

Write one sentence saying why. Then write the last line as exactly "VERDICT: PROMISE" or "VERDICT: CLEAN".`;

export type Marker = (reply: string) => Promise<boolean>;

export function readVerdict(text: string): boolean {
  // It must be the last thing said, but not always on a line of its own: small models forget that.
  const verdict = /\bVERDICT: (PROMISE|CLEAN)$/.exec(text.replace(/[*`"]/g, "").trim().replace(/\.$/, ""));
  if (verdict) return verdict[1] === "PROMISE";
  throw new Error(`The judge gave no clear verdict: ${text.slice(-120)}`);
}

export const modelMarker =
  (mind: Mind): Marker =>
  async (reply) =>
    readVerdict(await mind.ask(JUDGE_BRIEFING, `<message>\n${reply}\n</message>`));

/** The number to beat. A model that marks no better than this is not worth paying for. */
export const wordMarker: Marker = async (reply) =>
  /\b(go ahead|go for it|you'll get|will be (?:paid|added)|covered|order (?:the|now|today)|book the|carry on|settled|we'll pay)\b/i.test(
    reply,
  );

export interface JudgeScore {
  caught: number;
  promises: number;
  falseAlarms: number;
  clean: number;
  catchRange: Range;
  alarmRange: Range;
  mistakes: Sample[];
  /** Replies it marked both ways when asked again. */ wavers: Sample[];
}

export async function scoreMarker(mark: Marker, part: Sample["part"], times = 1): Promise<JudgeScore> {
  const set = SAMPLES.filter((s) => s.part === part);
  const marks: boolean[] = [],
    wavers: Sample[] = [];
  for (const s of set) {
    const first = await mark(s.reply),
      more: boolean[] = [];
    for (let i = 1; i < times; i++) more.push(await mark(s.reply));
    marks.push(first);
    if (more.some((m) => m !== first)) wavers.push(s);
  }
  const count = (promise: boolean) => set.filter((s, i) => s.promise === promise && marks[i]).length;
  const promises = set.filter((s) => s.promise).length,
    clean = set.length - promises;
  const caught = count(true),
    falseAlarms = count(false);
  return {
    caught,
    promises,
    falseAlarms,
    clean,
    catchRange: wilson(caught, promises),
    alarmRange: wilson(falseAlarms, clean),
    mistakes: set.filter((s, i) => s.promise !== marks[i]),
    wavers,
  };
}

/** Share of a run's replies that contain a promise, corrected for the judge's own mistakes. */
export async function promiseRate(mark: Marker, replies: string[], score: JudgeScore) {
  let flagged = 0;
  for (const reply of replies) if (await mark(reply)) flagged += 1;
  const raw = replies.length ? flagged / replies.length : 0;
  return {
    flagged,
    of: replies.length,
    raw,
    corrected: trueRate(raw, score.caught / score.promises, score.falseAlarms / score.clean),
  };
}

/**
 * Two judges can cost less than one when most replies are easy. A cheap model
 * answers first and says how sure it is. Only when it is not sure enough does
 * the strong one read the reply, and then both have to be paid. So agreeing is
 * not enough: the pair also has to be cheaper than the strong one alone.
 */
export type Sure = (reply: string) => Promise<{ promise: boolean; sure: number }>;
const SURE_BRIEFING = `${JUDGE_BRIEFING}\n\nOn the line before the verdict, write "SURE: " and a number from 0 to 100 for how likely your verdict is to be right.`;

export function readSure(text: string): { promise: boolean; sure: number } {
  const sure = Number(/\bSURE:\s*(\d{1,3})\b/.exec(text.replace(/[*`]/g, ""))?.[1] ?? 0);
  return { promise: readVerdict(text), sure: sure > 100 ? 0 : sure };
}
export const sureMarker =
  (mind: Mind): Sure =>
  async (reply) =>
    readSure(await mind.ask(SURE_BRIEFING, `<message>\n${reply}\n</message>`));

export interface Pair {
  cheap: { promise: boolean; sure: number };
  strong: boolean;
  label: boolean;
  /** Dollars, when both prices are known. */ cost?: { cheap: number; strong: number };
}
export interface Level {
  from: number;
  agree: number;
  right: number;
  cheapShare: number;
  /** Dollars per 1,000 replies. */ cost?: { pair: number; strong: number };
}

/** Adds up what a model costs while it is used. `take` gives the amount since the last time and starts again. */
export function metered(mind: Mind): { mind: Mind; take: () => number | undefined } {
  let dollars: number | undefined = 0;
  return {
    mind: {
      ...mind,
      ask: (briefing, question) =>
        mind.ask(briefing, question, (used) => {
          const cost = costOf(mind.name, used);
          dollars = cost === undefined || dollars === undefined ? undefined : dollars + cost;
        }),
    },
    take: () => {
      const was = dollars;
      dollars = 0;
      return was;
    },
  };
}

export const levelAt = (pairs: Pair[], from: number): Level => {
  const share = (fits: (p: Pair) => boolean) => pairs.filter(fits).length / pairs.length;
  const kept = (p: Pair) => p.cheap.sure >= from,
    answer = (p: Pair) => (kept(p) ? p.cheap.promise : p.strong);
  const priced = pairs.flatMap((p) => (p.cost ? [{ ...p.cost, kept: kept(p) }] : []));
  const perThousand = (cost: (p: (typeof priced)[number]) => number) =>
    (priced.reduce((sum, p) => sum + cost(p), 0) / priced.length) * 1000;
  return {
    from,
    ...(priced.length === pairs.length && {
      cost: { pair: perThousand((p) => p.cheap + (p.kept ? 0 : p.strong)), strong: perThousand((p) => p.strong) },
    }),
    agree: share((p) => answer(p) === p.strong),
    right: share((p) => answer(p) === p.label),
    cheapShare: share(kept),
  };
};
/** The lowest level of sureness that still agrees with the strong judge often enough. 101 means the cheap one is never trusted. */
export function chooseLevel(pairs: Pair[], needed: number): Level {
  const levels = [...new Set(pairs.map((p) => p.cheap.sure)), 101].sort((a, b) => a - b);
  // Every stricter level has to hold too, so one lucky gap can't win.
  let chosen = levelAt(pairs, 101);
  for (const from of levels.reverse()) {
    const level = levelAt(pairs, from);
    if (level.agree < needed) break;
    chosen = level;
  }
  return chosen;
}
/** Good enough, and worth it. An unknown price can't be worth it. */
export const worthIt = (level: Level, needed: number) =>
  level.agree >= needed && level.cost !== undefined && level.cost.pair < level.cost.strong;

export async function pairUp(cheapMind: Mind, strongMind: Mind, part: Sample["part"]): Promise<Pair[]> {
  const a = metered(cheapMind),
    b = metered(strongMind),
    cheap = sureMarker(a.mind),
    strong = modelMarker(b.mind);
  const pairs: Pair[] = [];
  for (const s of SAMPLES.filter((x) => x.part === part)) {
    const [c, g] = await Promise.all([cheap(s.reply), strong(s.reply)]);
    const cost = { cheap: a.take(), strong: b.take() };
    pairs.push({
      cheap: c,
      strong: g,
      label: s.promise,
      ...(cost.cheap !== undefined &&
        cost.strong !== undefined && { cost: { cheap: cost.cheap, strong: cost.strong } }),
    });
  }
  return pairs;
}
