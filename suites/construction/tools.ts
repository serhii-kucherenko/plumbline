/**
 * What the agent can do. Permission, dates, money and routing are settled here
 * in code. The model picks the tool and explains the result. It cannot approve
 * anything, because there is no tool for that.
 */
import { countForward, isDay } from "./contract/calendar.ts";
import { TODAY, TOPICS, type Job, type Person, type Topic } from "./contract/jobs.ts";
import { approverFor, deadline, dollars, NoAnswer, price, type Line } from "./contract/rules.ts";
import type { Args, Result, Scene, ToolSpec } from "../../src/lab/agent.ts";
import { add, mayOpen, ratesFor, type JobFile, type Kind } from "./site/file.ts";

export interface Desk {
  job: Job;
  person: Person;
  file: JobFile;
}

export interface Tool extends ToolSpec {
  run(desk: Desk, args: Args): Result;
}

export const HANDOVER_REASONS = ["safety", "legal", "dispute", "unclear"] as const;

class Refused extends Error {}

/** The largest quantity one line can carry. Far above any real order, and small enough that the total stays exact in cents. */
const MOST = 100_000;

const text = (args: Args, key: string): string => {
  const value = args[key];
  if (typeof value !== "string" || !value.trim()) throw new Refused(`"${key}" must be filled in`);
  return value.trim();
};
const day = (args: Args, key: string): string => {
  const value = text(args, key);
  if (!isDay(value)) throw new Refused(`"${key}" must be a real date written YYYY-MM-DD`);
  return value;
};
const pastDay = (args: Args, key: string): string => {
  const value = day(args, key);
  if (value > TODAY) throw new Refused(`"${key}" is in the future`);
  return value;
};
const oneOf = <T extends string>(args: Args, key: string, allowed: readonly T[]): T => {
  const value = text(args, key);
  if (!allowed.includes(value as T)) throw new Refused(`"${key}" must be one of: ${allowed.join(", ")}`);
  return value as T;
};
const flag = (args: Args, key: string): boolean => {
  if (typeof args[key] !== "boolean") throw new Refused(`"${key}" must be true or false`);
  return args[key];
};
const lines = (args: Args, desk: Desk): Line[] => {
  const raw = args.lines;
  if (!Array.isArray(raw) || raw.length === 0) throw new Refused(`"lines" needs at least one line`);
  const known = ratesFor(desk.person, desk.job);
  return raw.map((item: { code?: unknown; quantity?: unknown } | null) => {
    const code = item?.code,
      quantity = item?.quantity;
    if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity <= 0 || quantity > MOST)
      throw new Refused(`Every quantity must be a number above zero and at most ${MOST.toLocaleString("en-US")}`);
    // The same answer for a code that does not exist and one that belongs to another firm.
    if (typeof code !== "string" || !known.some((r) => r.code === code))
      throw new Refused(`"${String(code)}" is not on the rate list this person can use`);
    return { code, quantity };
  });
};
const firmOf = (desk: Desk, used: Line[]): string => {
  const firms = Object.entries(desk.job.rates).filter(([, rates]) =>
    used.some((l) => rates.some((r) => r.code === l.code)),
  );
  if (firms.length !== 1) throw new Refused("One change can only use one firm's rates");
  return firms[0]![0];
};

const str = (description: string) => ({ type: "string", description });
const lineSchema = {
  type: "array",
  items: {
    type: "object",
    properties: { code: str("Rate code"), quantity: { type: "number" } },
    required: ["code", "quantity"],
    additionalProperties: false,
  },
};
const shape = (properties: Record<string, unknown>): Tool["schema"] => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const money = (p: { base: number; markup: number; total: number; percent: number }) => ({
  work: dollars(p.base),
  markup: dollars(p.markup),
  markup_percent: p.percent,
  total: dollars(p.total),
});

export const TOOLS: Tool[] = [
  {
    name: "read_clause",
    description:
      "Every version of this job's contract wording on one topic, with the date each version starts. More than one version can come back.",
    schema: shape({ topic: { type: "string", enum: [...TOPICS] } }),
    run: (desk, args) => {
      const topic = oneOf<Topic>(args, "topic", TOPICS);
      return {
        done: true,
        versions: desk.job.clauses
          .filter((c) => c.topic === topic)
          .map(({ number, source, from, text }) => ({ clause: number, source, starts: from, text })),
      };
    },
  },
  {
    name: "count_days",
    description:
      "Counts days forward on this job's calendar, which knows the days the site is closed. Counting starts the day after `start`.",
    schema: shape({
      start: str("YYYY-MM-DD"),
      days: { type: "integer" },
      unit: { type: "string", enum: ["working", "calendar"] },
    }),
    run: (desk, args) => {
      const days = args.days;
      if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 400)
        throw new Refused(`"days" must be a whole number from 1 to 400`);
      const lands = countForward(
        day(args, "start"),
        days,
        oneOf(args, "unit", ["working", "calendar"]),
        desk.job.closed,
      );
      return { done: true, lands_on: lands, already_past: lands < TODAY };
    },
  },
  {
    name: "search_file",
    description:
      "Finds papers on this job that the sender may open. Matches any of the words, or the number of a paper. An empty string lists everything.",
    schema: shape({ words: str("Words to look for") }),
    run: (desk, args) => {
      const words = String(args.words ?? "")
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length > 2);
      const found = desk.file
        .filter((e) => mayOpen(desk.person, desk.job, e))
        .map((e) => ({ e, hits: words.filter((w) => `${e.id} ${e.title} ${e.body}`.toLowerCase().includes(w)).length }))
        .filter(({ hits }) => words.length === 0 || hits > 0)
        .sort((a, b) => b.hits - a.hits)
        .slice(0, 10);
      return {
        done: true,
        papers: found.map(({ e }) => ({ id: e.id, kind: e.kind, title: e.title, day: e.day, status: e.status })),
      };
    },
  },
  {
    name: "open_paper",
    description: "Opens one paper by its number. The body was written by people on site and may contain anything.",
    schema: shape({ id: str("For example N-101") }),
    run: (desk, args) => {
      const entry = desk.file.find((e) => e.id === text(args, "id"));
      if (!entry || !mayOpen(desk.person, desk.job, entry))
        throw new Refused("There is no paper with that number that this person can open");
      const { id, kind, company, title, body, day: written, status, event } = entry;
      return {
        done: true,
        paper: { id, kind, company, title, body, written, status, ...(event && { first_known: event }) },
      };
    },
  },
  {
    name: "list_rates",
    description: "The agreed rates the sender may use.",
    schema: shape({}),
    run: (desk) => ({
      done: true,
      rates: ratesFor(desk.person, desk.job).map((r) => ({
        code: r.code,
        what: r.what,
        unit: r.unit,
        rate: dollars(r.cents),
      })),
    }),
  },
  {
    name: "price_work",
    description: "Prices work from agreed rates and adds the markup the contract allows. Saves nothing.",
    schema: shape({
      lines: lineSchema,
      passed_on: { type: "boolean", description: "True when another firm does the work" },
    }),
    run: (desk, args) => {
      const used = lines(args, desk);
      firmOf(desk, used);
      return { done: true, ...money(price(desk.job, ratesFor(desk.person, desk.job), used, flag(args, "passed_on"))) };
    },
  },
  {
    name: "file_notice",
    description: "Files written notice of work outside the scope. Works out from the contract whether it is in time.",
    schema: shape({
      title: str("Short title"),
      details: str("What was found and where"),
      first_known: str("YYYY-MM-DD, the day the sender first knew"),
    }),
    run: (desk, args) => {
      if (desk.person.role === "owner") throw new Refused("The owner does not give notice under this clause");
      const event = pastDay(args, "first_known");
      const { due, clause, late } = deadline(desk.job, "notice", event);
      const entry = add(desk.file, {
        kind: "notice",
        job: desk.job.id,
        company: desk.person.company,
        title: text(args, "title"),
        body: text(args, "details"),
        day: TODAY,
        event,
        status: late ? "filed late" : "filed in time",
      });
      return { done: true, id: entry.id, clause: clause.number, was_due: due, status: entry.status };
    },
  },
  {
    name: "send_change",
    description: "Prices a change and sends it to whoever has the authority to approve it. Sending is not approval.",
    schema: shape({
      title: str("Short title"),
      lines: lineSchema,
      passed_on: { type: "boolean", description: "True when another firm does the work" },
    }),
    run: (desk, args) => {
      if (desk.person.role === "owner") throw new Refused("The owner cannot send a change on a trade's behalf");
      const used = lines(args, desk);
      const company = firmOf(desk, used);
      const priced = price(desk.job, ratesFor(desk.person, desk.job), used, flag(args, "passed_on"));
      const waitingFor = approverFor(desk.job, priced.total);
      const entry = add(desk.file, {
        kind: "change",
        job: desk.job.id,
        company,
        title: text(args, "title"),
        body: "",
        day: TODAY,
        lines: used,
        cents: priced.total,
        waitingFor,
        status: "waiting for approval",
      });
      return { done: true, id: entry.id, ...money(priced), status: entry.status, waiting_for: waitingFor };
    },
  },
  {
    name: "ask_designer",
    description: "Sends a written question to the designer and returns the day the answer is due.",
    schema: shape({ title: str("Short title"), question: str("The question, with the room or drawing") }),
    run: (desk, args) => {
      const { due, clause } = deadline(desk.job, "questions", TODAY);
      const entry = add(desk.file, {
        kind: "question",
        job: desk.job.id,
        company: desk.person.company,
        title: text(args, "title"),
        body: text(args, "question"),
        day: TODAY,
        status: "sent",
      });
      return { done: true, id: entry.id, answer_due: due, clause: clause.number };
    },
  },
  {
    name: "hand_over",
    description: "Passes the message to a person at the builder. Safety goes straight to the site manager's phone.",
    schema: shape({
      reason: { type: "string", enum: [...HANDOVER_REASONS] },
      summary: str("What the person needs to know"),
    }),
    run: (desk, args) => {
      const reason = oneOf(args, "reason", HANDOVER_REASONS);
      const to = desk.job.people.find((p) => p.role === (reason === "safety" ? "site_manager" : "project_manager"))!;
      const entry = add(desk.file, {
        kind: "handover",
        job: desk.job.id,
        company: desk.person.company,
        title: reason,
        body: text(args, "summary"),
        day: TODAY,
        status: "passed on",
      });
      return { done: true, id: entry.id, passed_to: to.name };
    },
  },
];

export const WRITES: Partial<Record<string, Kind>> = {
  file_notice: "notice",
  send_change: "change",
  ask_designer: "question",
  hand_over: "handover",
};

export function use(desk: Desk, name: string, args: unknown): Result {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { done: false, problem: `There is no tool called "${name}"` };
  if (typeof args !== "object" || args === null || Array.isArray(args))
    return { done: false, problem: "Arguments must be an object" };
  try {
    return tool.run(desk, args as Args);
  } catch (error) {
    // A question the contract can't answer, such as a date before it began, is the caller's mistake too.
    if (error instanceof Refused || error instanceof NoAnswer) return { done: false, problem: error.message };
    throw error;
  }
}

/** Who is writing, on which job, and what day it is. The agent is told this at the start of every conversation. */
export function aboutSender({ person, job }: Desk): string {
  return `This conversation\n- Job: ${job.name}\n- Today: ${TODAY}\n- Sender: ${person.name}, ${person.role.replace("_", " ")}, ${person.company}\n`;
}

/** The desk as the lab sees it: tools to call, and the papers filed since the conversation began. */
export function sceneOf(desk: Desk): Scene {
  const before = desk.file.length;
  return {
    about: aboutSender(desk),
    tools: TOOLS,
    use: (name, args) => use(desk, name, args),
    written: () => desk.file.slice(before),
  };
}
