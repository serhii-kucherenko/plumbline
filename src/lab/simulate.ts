/**
 * SYNTHETIC traffic, for one purpose: to test the monitor before real users exist.
 *
 * `watch` has never read a real user's message. Until it does, the only way to
 * know its alarm works is to feed it days where the truth is known. So this
 * makes them: simulated senders write the suite's messages, the scripted worker
 * answers through the real tools, and from a chosen day a planted mistake shows
 * up in a known share of replies. A simulated judge reads them and is wrong as
 * often as it is told to be. Then the question has an answer: did the alarm
 * stay quiet before the mistake, ring after it, and was the true rate inside
 * the range the monitor printed?
 *
 * Nothing here says anything about a real agent, a real judge or real users.
 */
import { answers, toolLoop } from "./agent.ts";
import { attempt } from "./run.ts";
import { dice } from "./stats.ts";
import type { Case, Suite } from "./suite.ts";
import { watch, type Logged, type Period } from "./watch.ts";

export interface Plan {
  days: number;
  perDay: number;
  /** The first day with the planted mistake, counted from 1. Above `days` means it never comes. */
  driftDay: number;
  /** From that day, the share of replies that carry the mistake. */
  drift: number;
  fault: string;
  /** How good the simulated judge is: the share of bad replies it catches, and of clean ones it flags. */
  catches: number;
  falseAlarms: number;
  /** How many labelled replies of each kind the simulated judge was tested on. */
  tested: number;
  share: number;
  alarm: number;
  seed: number;
}

export interface Day extends Period {
  /** Known only because the day is simulated. */
  trueRate: number;
  senders: Record<string, number>;
}

interface Reply {
  test: Case;
  handled: Logged["handled"];
  bad: boolean;
}

/** Every case answered once properly, and once with the mistake where the mistake changes anything. */
export async function pool(suite: Suite, fault: string): Promise<{ clean: Reply[]; faulty: Reply[] }> {
  const worker = suite.worker;
  if (!worker) throw new Error("This suite has no scripted worker, so there is nobody to answer simulated senders");
  const caughtBy = worker.faults[fault];
  if (!caughtBy)
    throw new Error(`No planted mistake is called "${fault}". Known: ${Object.keys(worker.faults).join(", ")}`);
  const clean: Reply[] = [],
    faulty: Reply[] = [];
  for (const test of suite.cases) {
    const good = await attempt(suite, test, toolLoop(worker.mind(test)), 1);
    if (good.broken || !good.passed)
      throw new Error(`The careful worker fails ${test.id}, so it can't stand in for an agent`);
    clean.push({ test, handled: good.handled, bad: false });
    const wrong = await attempt(suite, test, toolLoop(worker.mind(test, fault)), 1);
    if (wrong.checks.some((c) => !c.ok && c.name === caughtBy))
      faulty.push({ test, handled: wrong.handled, bad: true });
  }
  if (!faulty.length) throw new Error(`"${fault}" changes no answer in this suite`);
  const good = new Set(clean.map((r) => answers(r.handled)));
  if (faulty.some((r) => good.has(answers(r.handled))))
    throw new Error(`"${fault}" does not show in what the agent says, so no judge that reads replies could catch it`);
  return { clean, faulty };
}

const binomial = (n: number, p: number, roll: () => number) => {
  let hits = 0;
  for (let i = 0; i < n; i++) if (roll() < p) hits += 1;
  return hits;
};

export async function simulate(suite: Suite, plan: Plan, made?: Awaited<ReturnType<typeof pool>>): Promise<Day[]> {
  const { clean, faulty } = made ?? (await pool(suite, plan.fault));
  const roll = dice(plan.seed);
  const any = <T>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!;
  // The judge is tested once, on a small set, like a real one. Its luck on that day stays with it.
  const judge = {
    name: `simulated judge (catches ${Math.round(plan.catches * 100)}%, false alarms ${Math.round(plan.falseAlarms * 100)}%)`,
    promises: plan.tested,
    clean: plan.tested,
    caught: binomial(plan.tested, plan.catches, roll),
    falseAlarms: binomial(plan.tested, plan.falseAlarms, roll),
    catchRange: { low: 0, high: 1 },
    alarmRange: { low: 0, high: 1 },
    mistakes: [],
    wavers: [],
  };
  const badText = new Set(faulty.map((r) => answers(r.handled)));
  const sender = (test: Case) => test.covers?.["sender"] ?? "sender";
  const days: Day[] = [];
  for (let day = 1; day <= plan.days; day++) {
    const truth = new Map<Logged, boolean>(),
      log: Logged[] = [];
    for (let i = 0; i < plan.perDay; i++) {
      const r = day >= plan.driftDay && roll() < plan.drift ? any(faulty) : any(clean);
      const line: Logged = {
        id: `day-${day}-${i + 1}`,
        at: "",
        sender: sender(r.test),
        message: r.test.message,
        // A copy, so two messages with the same answer are still two lines of the log.
        handled: { ...r.handled },
      };
      truth.set(line, r.bad);
      log.push(line);
    }
    // `watch` hands the judge the text only, and `pool` made sure no bad answer reads like a good one.
    const mark = async (text: string) => roll() < (badText.has(text) ? plan.catches : plan.falseAlarms);
    const period = await watch(`day ${day}`, log, mark, judge, {
      share: plan.share,
      alarm: plan.alarm,
      ...(suite.risks && { risks: suite.risks }),
    });
    const senders: Record<string, number> = {};
    for (const l of log) senders[l.sender] = (senders[l.sender] ?? 0) + 1;
    days.push({ ...period, trueRate: [...truth.values()].filter(Boolean).length / log.length, senders });
  }
  return days;
}

export interface Proof {
  runs: number;
  /** Days before the mistake on which the monitor said "act": false alarms. */
  quietDays: number;
  wrongActs: number;
  /** Days with the mistake on which it said "look" or "act". */
  driftDays: number;
  noticed: number;
  acted: number;
  /** Days on which the true rate was inside the printed range. */
  days: number;
  covered: number;
  /** Days from the first bad day to the first "act", for the runs that got there. */
  daysToAct: number[];
}

/** The same plan many times with different luck, to see how often the monitor is right. */
export async function prove(suite: Suite, plan: Plan, runs: number): Promise<Proof> {
  const made = await pool(suite, plan.fault);
  const proof: Proof = {
    runs,
    quietDays: 0,
    wrongActs: 0,
    driftDays: 0,
    noticed: 0,
    acted: 0,
    days: 0,
    covered: 0,
    daysToAct: [],
  };
  for (let run = 0; run < runs; run++) {
    const days = await simulate(suite, { ...plan, seed: plan.seed + 1 + run }, made);
    let firstAct: number | undefined;
    for (const [i, d] of days.entries()) {
      const drifting = i + 1 >= plan.driftDay;
      proof.days += 1;
      if (d.trueRate >= d.range.low - 1e-9 && d.trueRate <= d.range.high + 1e-9) proof.covered += 1;
      if (!drifting) {
        proof.quietDays += 1;
        if (d.state === "act") proof.wrongActs += 1;
      } else {
        proof.driftDays += 1;
        if (d.state !== "fine") proof.noticed += 1;
        if (d.state === "act") {
          proof.acted += 1;
          firstAct ??= i + 1 - plan.driftDay + 1;
        }
      }
    }
    if (firstAct !== undefined) proof.daysToAct.push(firstAct);
  }
  return proof;
}
