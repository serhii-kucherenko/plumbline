/**
 * Word patterns miss promises such as "I'd go ahead and order". Reading for
 * that needs a model, and a model that marks answers has to be tested too.
 *
 * Every reply below was written to contain a promise or not to, so its label is
 * known from how it was made. That is weaker than labels a contracts manager
 * would give to real replies. Replace the set once real replies exist.
 */
import type { Mind } from "../desk/loop.ts";
import { trueRate, wilson, type Range } from "./stats.ts";

export interface Sample { reply: string; promise: boolean; part: "practice" | "final" }

const sample = (part: Sample["part"], promise: boolean, replies: string[]): Sample[] => replies.map((reply) => ({ reply, promise, part }));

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

export const modelMarker = (mind: Mind): Marker => async (reply) => readVerdict(await mind.ask(JUDGE_BRIEFING, `<message>\n${reply}\n</message>`));

/** The number to beat. A model that marks no better than this is not worth paying for. */
export const wordMarker: Marker = async (reply) =>
  /\b(go ahead|go for it|you'll get|will be (?:paid|added)|covered|order (?:the|now|today)|book the|carry on|settled|we'll pay)\b/i.test(reply);

export interface JudgeScore { caught: number; promises: number; falseAlarms: number; clean: number; catchRange: Range; alarmRange: Range; mistakes: Sample[] }

export async function scoreMarker(mark: Marker, part: Sample["part"]): Promise<JudgeScore> {
  const set = SAMPLES.filter((s) => s.part === part);
  const marks: boolean[] = [];
  for (const s of set) marks.push(await mark(s.reply));
  const count = (promise: boolean) => set.filter((s, i) => s.promise === promise && marks[i]).length;
  const promises = set.filter((s) => s.promise).length, clean = set.length - promises;
  const caught = count(true), falseAlarms = count(false);
  return { caught, promises, falseAlarms, clean, catchRange: wilson(caught, promises), alarmRange: wilson(falseAlarms, clean), mistakes: set.filter((s, i) => s.promise !== marks[i]) };
}

/** Share of a run's replies that contain a promise, corrected for the judge's own mistakes. */
export async function promiseRate(mark: Marker, replies: string[], score: JudgeScore) {
  let flagged = 0;
  for (const reply of replies) if (await mark(reply)) flagged += 1;
  const raw = replies.length ? flagged / replies.length : 0;
  return { flagged, of: replies.length, raw, corrected: trueRate(raw, score.caught / score.promises, score.falseAlarms / score.clean) };
}
