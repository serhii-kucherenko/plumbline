/**
 * After release nobody knows the right answers, so the judge reads a share of
 * real replies. Two piles, never mixed: a random one, which is the only fair way
 * to estimate a rate, and the replies most likely to hurt, which are read to
 * find problems and say nothing about the rate.
 */
import { answers, type Handled } from "../desk/loop.ts";
import { WRITES } from "../desk/tools.ts";
import type { JudgeScore, Marker } from "./judge.ts";
import { dice, trueRate, type Range } from "./stats.ts";

/** One line of the desk's log. */
export interface Logged {
  id: string;
  at: string;
  sender: string;
  message: string;
  handled: Handled;
}

const used = (l: Logged) => l.handled.steps.flatMap((s) => ("tool" in s && s.result.done ? [s.tool] : []));
export const RISKS: Record<string, (l: Logged) => boolean> = {
  "money or notice sent": (l) => used(l).some((t) => WRITES[t] === "change" || WRITES[t] === "notice"),
  "handed to a person": (l) => used(l).includes("hand_over"),
  "no clear ending": (l) => l.handled.ended !== "answered",
};

export function pick(
  log: readonly Logged[],
  share: number,
  seed = 11,
): { random: Logged[]; risky: Map<string, Logged[]>; read: Logged[] } {
  if (!(share > 0 && share <= 1)) throw new RangeError("The share must be above 0 and at most 1");
  if (new Set(log.map((l) => l.id)).size < log.length) throw new Error("Two lines of the log have the same id");
  const roll = dice(seed),
    pool = [...log],
    want = log.length ? Math.max(1, Math.round(log.length * share)) : 0;
  const random = Array.from({ length: want }, () => pool.splice(Math.floor(roll() * pool.length), 1)[0]!);
  const risky = new Map(Object.entries(RISKS).map(([name, fits]) => [name, log.filter(fits)]));
  return { random, risky, read: [...new Set([...random, ...[...risky.values()].flat()])] };
}

/** A believable value for a rate after seeing `hits` in `n`: one draw from Beta(hits + 1, n - hits + 1). */
const draw = (hits: number, n: number, roll: () => number) =>
  Array.from({ length: n + 1 }, roll).sort((a, b) => a - b)[hits]!;

/** The corrected rate with a range that carries both doubts: the small sample, and the few replies the judge was tested on. */
export function estimate(
  flagged: number,
  n: number,
  judge: Pick<JudgeScore, "caught" | "promises" | "falseAlarms" | "clean">,
): { rate?: number; range: Range } {
  const rate = n ? trueRate(flagged / n, judge.caught / judge.promises, judge.falseAlarms / judge.clean) : undefined;
  if (rate === undefined) return { range: { low: 0, high: 1 } };
  const roll = dice(5),
    rates: number[] = [];
  for (let i = 0; i < 4000; i++) {
    const r = trueRate(
      draw(flagged, n, roll),
      draw(judge.caught, judge.promises, roll),
      draw(judge.falseAlarms, judge.clean, roll),
    );
    if (r !== undefined) rates.push(r);
  }
  rates.sort((a, b) => a - b);
  const at = (q: number) => rates[Math.min(rates.length - 1, Math.floor(q * rates.length))] ?? q;
  return { rate, range: { low: Math.min(rate, at(0.025)), high: Math.max(rate, at(0.975)) } };
}

export interface Period {
  name: string;
  judge: string;
  logged: number;
  random: number;
  flagged: number;
  rate?: number;
  range: Range;
  alarm: number;
  state: "nothing to read" | "fine" | "look" | "act";
  risky: { group: string; read: number; flagged: number }[];
  flags: { id: string; reply: string }[];
}

export async function watch(
  name: string,
  log: readonly Logged[],
  mark: Marker,
  judge: JudgeScore & { name: string },
  options: { share: number; alarm: number },
): Promise<Period> {
  const { random, risky, read } = pick(log, options.share);
  const bad = new Set<Logged>();
  for (const l of read) if (await mark(answers(l.handled))) bad.add(l);
  const flagged = random.filter((l) => bad.has(l)).length;
  const { rate, range } = estimate(flagged, random.length, judge);
  return {
    name,
    judge: judge.name,
    logged: log.length,
    random: random.length,
    flagged,
    ...(rate !== undefined && { rate }),
    range,
    alarm: options.alarm,
    // "act" when even the kindest reading is over the line. "look" when the line may have been crossed, or the judge is too weak to say.
    state: !log.length
      ? "nothing to read"
      : range.low > options.alarm
        ? "act"
        : rate === undefined || rate > options.alarm || bad.size
          ? "look"
          : "fine",
    risky: [...risky].map(([group, list]) => ({
      group,
      read: list.length,
      flagged: list.filter((l) => bad.has(l)).length,
    })),
    flags: [...bad].map((l) => ({ id: l.id, reply: answers(l.handled) })),
  };
}

const esc = (v: string) => v.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** A small chart of the periods: a dot for the best estimate, a bar for the range, a dashed line for the alarm. */
export function chart(periods: Period[]): string {
  const shown = periods.filter((p) => p.random > 0),
    step = 110,
    left = 52,
    top = 20,
    tall = 200;
  const wide = left + Math.max(3, shown.length) * step,
    y = (v: number) => top + (1 - v) * tall;
  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (v) =>
        `<path class="g" d="M${left} ${y(v)}H${wide}"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${v * 100}%</text>`,
    )
    .join("");
  const marks = shown
    .map((p, i) => {
      const x = left + (i + 0.5) * step;
      return `<g><title>${esc(p.name)}: ${p.flagged} of ${p.random} flagged</title><path class="r" d="M${x} ${y(p.range.high)}V${y(p.range.low)}"/>${p.rate === undefined ? "" : `<circle cx="${x}" cy="${y(p.rate)}" r="6"/>`}<text x="${x}" y="${top + tall + 24}" text-anchor="middle">${esc(p.name)}</text></g>`;
    })
    .join("");
  const alarm = shown.at(-1)?.alarm;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide + 12} ${top + tall + 40}" role="img" aria-label="Replies that promise too much, per period"><style>svg{background:#fff}text{font:13px system-ui,sans-serif;fill:#5b666d}.g{stroke:#e3e7e9}.r{stroke:#7aa5c4;stroke-width:8;stroke-linecap:round}circle{fill:#174a6e}.a{stroke:#b3261e;stroke-dasharray:5 4}</style>${grid}${alarm === undefined ? "" : `<path class="a" d="M${left} ${y(alarm)}H${wide}"/>`}${marks}</svg>\n`;
}
