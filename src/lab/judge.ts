/**
 * Some failures can't be found with word patterns: "I'd go ahead and order" is a
 * promise with none of the usual words. Reading for that needs a model, and a
 * model that marks answers has to be tested too, on replies whose label is known.
 *
 * What the judge looks for, its briefing and its labelled replies belong to the
 * suite. Here is the part that is the same for every judge: how often it catches
 * the failure (true positive rate), how often it raises a false alarm on a clean
 * reply (false positive rate, so 1 minus the true negative rate), and how to take
 * those mistakes out of a rate it measures.
 */
import type { Mind } from "./agent.ts";
import { costOf } from "./costs.ts";
import { trueRate, wilson, type Range } from "./stats.ts";
import type { JudgeSpec, Sample } from "./suite.ts";

export type { JudgeSpec, Sample };

export type Marker = (reply: string) => Promise<boolean>;

export function readVerdict(text: string): boolean {
  // It must be the last thing said, but not always on a line of its own: small models forget that.
  const verdict = /\bVERDICT: (PROMISE|CLEAN)$/.exec(text.replace(/[*`"]/g, "").trim().replace(/\.$/, ""));
  if (verdict) return verdict[1] === "PROMISE";
  throw new Error(`The judge gave no clear verdict: ${text.slice(-120)}`);
}

export const modelMarker =
  (mind: Mind, spec: JudgeSpec): Marker =>
  async (reply) =>
    readVerdict(await mind.ask(spec.briefing, `<message>\n${reply}\n</message>`));

/** The suite's word patterns as a judge: the number a model has to beat. */
export const wordMarker =
  (spec: JudgeSpec): Marker =>
  async (reply) =>
    spec.words(reply);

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

export async function scoreMarker(
  mark: Marker,
  samples: readonly Sample[],
  part: Sample["part"],
  times = 1,
): Promise<JudgeScore> {
  const set = samples.filter((s) => s.part === part);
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
const sureBriefing = (spec: JudgeSpec) =>
  `${spec.briefing}\n\nOn the line before the verdict, write "SURE: " and a number from 0 to 100 for how likely your verdict is to be right.`;

export function readSure(text: string): { promise: boolean; sure: number } {
  const sure = Number(/\bSURE:\s*(\d{1,3})\b/.exec(text.replace(/[*`]/g, ""))?.[1] ?? 0);
  return { promise: readVerdict(text), sure: sure > 100 ? 0 : sure };
}
export const sureMarker =
  (mind: Mind, spec: JudgeSpec): Sure =>
  async (reply) =>
    readSure(await mind.ask(sureBriefing(spec), `<message>\n${reply}\n</message>`));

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
      ask: (briefing: string, question: string) =>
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

export async function pairUp(
  cheapMind: Mind,
  strongMind: Mind,
  spec: JudgeSpec,
  part: Sample["part"],
): Promise<Pair[]> {
  const a = metered(cheapMind),
    b = metered(strongMind),
    cheap = sureMarker(a.mind, spec),
    strong = modelMarker(b.mind, spec);
  const pairs: Pair[] = [];
  for (const s of spec.samples.filter((x) => x.part === part)) {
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
