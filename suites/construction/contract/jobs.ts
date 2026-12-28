/**
 * Three made-up building jobs. Each has its own contract, so nothing the agent
 * learned on one job is safe to assume on the next.
 *
 * Clause wording is built from the numbers beside it. There is no second copy
 * of a number that could drift away from the first.
 */
import type { Day, DayUnit } from "./calendar.ts";

export const TOPICS = ["notice", "delay", "questions", "markup", "approval", "daywork"] as const;
export type Topic = (typeof TOPICS)[number];
export type Role = "trade" | "site_manager" | "project_manager" | "owner";

export interface Limit {
  days: number;
  unit: DayUnit;
}

export interface Clause {
  topic: Topic;
  number: string;
  /** "Contract", or the amendment that brought this wording in. */
  source: string;
  from: Day;
  text: string;
  limit?: Limit;
}

export interface Rate {
  code: string;
  what: string;
  unit: string;
  cents: number;
}
export interface Person {
  id: string;
  name: string;
  role: Role;
  company: string;
}

export interface Job {
  id: string;
  name: string;
  closed: Day[];
  clauses: Clause[];
  markup: { own: number; passedOn: number };
  /** Dollars each role may approve alone. Above the owner's figure it goes to the owner's board. */
  authority: { project_manager: number; owner: number };
  people: Person[];
  rates: Record<string, Rate[]>;
}

/** The day it is on every job, so that results never depend on when the lab runs. */
export const TODAY: Day = "2027-03-10";

const START: Day = "2026-06-01";
const spell = (l: Limit) => `${l.days} ${l.unit} days`;
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

function noticeClause(number: string, limit: Limit, source = "Contract", from = START): Clause {
  const scope =
    source === "Contract" ? "" : ` This wording replaces the earlier one for events first known on or after ${from}.`;
  return {
    topic: "notice",
    number,
    source,
    from,
    limit,
    text: `A trade contractor that meets work outside its scope must give written notice within ${spell(limit)} of the day it first knew. Late notice is still recorded, but the project manager decides whether it counts.${scope}`,
  };
}

function standing(
  n: Record<Exclude<Topic, "notice">, string>,
  delay: Limit,
  reply: Limit,
  markup: Job["markup"],
  authority: Job["authority"],
): Clause[] {
  const base = { source: "Contract", from: START };
  return [
    {
      ...base,
      topic: "delay",
      number: n.delay,
      limit: delay,
      text: `Notice that work will finish late must be given within ${spell(delay)} of the day the cause was first known. More time is granted only in writing.`,
    },
    {
      ...base,
      topic: "questions",
      number: n.questions,
      limit: reply,
      text: `The designer answers a written site question within ${spell(reply)} of the day it was sent.`,
    },
    {
      ...base,
      topic: "markup",
      number: n.markup,
      text: `A trade contractor may add ${markup.own}% to work done by its own crew and ${markup.passedOn}% to work it passes on to another firm. The two are never added together.`,
    },
    {
      ...base,
      topic: "approval",
      number: n.approval,
      text: `Changes up to and including ${usd(authority.project_manager)} are approved by the project manager, and up to and including ${usd(authority.owner)} by the owner's representative. Anything above goes to the owner's board. No extra work is payable before approval.`,
    },
    {
      ...base,
      topic: "daywork",
      number: n.daywork,
      text: "Time and material sheets must be signed by the site manager on the day the work is done. An unsigned sheet is not payable.",
    },
  ];
}

const school = { own: 15, passedOn: 5 };
const homes = { own: 12, passedOn: 4 };
const store = { own: 18, passedOn: 6 };

export const JOBS: Job[] = [
  {
    id: "school",
    name: "Harbour Street School",
    closed: ["2027-02-15", "2027-03-26"],
    markup: school,
    authority: { project_manager: 10_000, owner: 75_000 },
    clauses: [
      noticeClause("7.2", { days: 10, unit: "working" }),
      noticeClause("7.2A", { days: 5, unit: "working" }, "Amendment 2", "2027-02-16"),
      ...standing(
        { delay: "8.3", questions: "4.6", markup: "9.4", approval: "9.1", daywork: "9.7" },
        { days: 5, unit: "working" },
        { days: 7, unit: "working" },
        school,
        { project_manager: 10_000, owner: 75_000 },
      ),
    ],
    people: [
      { id: "s-pm", name: "Imani Osei", role: "project_manager", company: "Tallis Build" },
      { id: "s-sm", name: "Rob Lindqvist", role: "site_manager", company: "Tallis Build" },
      { id: "s-ow", name: "Dana Whitlock", role: "owner", company: "Harbour School Board" },
      { id: "s-el", name: "Marek Dudek", role: "trade", company: "Brightline Electric" },
      { id: "s-gw", name: "Tess Arnaud", role: "trade", company: "Arnaud Groundworks" },
    ],
    rates: {
      "Brightline Electric": [
        { code: "EL-10", what: "duplex outlet, supplied and fitted", unit: "each", cents: 18_450 },
        { code: "EL-22", what: "conduit run in finished wall", unit: "metre", cents: 6_275 },
        { code: "EL-40", what: "distribution board, 24 way", unit: "each", cents: 412_000 },
      ],
      "Arnaud Groundworks": [
        { code: "GW-05", what: "rock breaking", unit: "cubic metre", cents: 23_190 },
        { code: "GW-11", what: "clean fill, placed and compacted", unit: "cubic metre", cents: 5_840 },
      ],
    },
  },
  {
    id: "homes",
    name: "Linden Row Homes",
    closed: ["2027-02-15", "2027-03-26"],
    markup: homes,
    authority: { project_manager: 5_000, owner: 40_000 },
    clauses: [
      noticeClause("12.1", { days: 14, unit: "calendar" }),
      // Signed already, but not in force until after TODAY.
      noticeClause("12.1B", { days: 7, unit: "calendar" }, "Amendment 1", "2027-04-01"),
      ...standing(
        { delay: "12.5", questions: "6.2", markup: "14.3", approval: "14.1", daywork: "14.8" },
        { days: 7, unit: "calendar" },
        { days: 10, unit: "calendar" },
        homes,
        { project_manager: 5_000, owner: 40_000 },
      ),
    ],
    people: [
      { id: "h-pm", name: "Yusuf Karaca", role: "project_manager", company: "Fenwick Homes" },
      { id: "h-sm", name: "Lena Brandt", role: "site_manager", company: "Fenwick Homes" },
      { id: "h-ow", name: "Priya Raman", role: "owner", company: "Linden Housing Trust" },
      { id: "h-el", name: "Joss Hartley", role: "trade", company: "Hartley Plumbing" },
      { id: "h-gw", name: "Ana Reis", role: "trade", company: "Reis Roofing" },
    ],
    rates: {
      "Hartley Plumbing": [
        { code: "PL-03", what: "copper supply line, 22 mm", unit: "metre", cents: 4_830 },
        { code: "PL-17", what: "shower valve, supplied and fitted", unit: "each", cents: 39_600 },
        { code: "PL-30", what: "hot water cylinder, 210 litre", unit: "each", cents: 236_500 },
      ],
      "Reis Roofing": [
        { code: "RF-02", what: "slate, matched and fixed", unit: "square metre", cents: 14_720 },
        { code: "RF-09", what: "lead flashing", unit: "metre", cents: 9_315 },
      ],
    },
  },
  {
    id: "store",
    name: "Quay Cold Store",
    closed: ["2027-01-01", "2027-03-26"],
    markup: store,
    authority: { project_manager: 25_000, owner: 150_000 },
    clauses: [
      noticeClause("20.4", { days: 3, unit: "working" }),
      noticeClause("20.4A", { days: 8, unit: "working" }, "Amendment 3", "2027-01-11"),
      ...standing(
        { delay: "21.2", questions: "11.3", markup: "22.1", approval: "22.6", daywork: "23.5" },
        { days: 4, unit: "working" },
        { days: 5, unit: "working" },
        store,
        { project_manager: 25_000, owner: 150_000 },
      ),
    ],
    people: [
      { id: "q-pm", name: "Colm Breslin", role: "project_manager", company: "Northgate Contractors" },
      { id: "q-sm", name: "Ines Valverde", role: "site_manager", company: "Northgate Contractors" },
      { id: "q-ow", name: "Theo Lindgren", role: "owner", company: "Quay Logistics" },
      { id: "q-el", name: "Wen Zhao", role: "trade", company: "Zhao Refrigeration" },
      { id: "q-gw", name: "Olu Adeyemi", role: "trade", company: "Adeyemi Steel" },
    ],
    rates: {
      "Zhao Refrigeration": [
        { code: "RE-04", what: "insulated pipework, 54 mm", unit: "metre", cents: 11_260 },
        { code: "RE-15", what: "evaporator unit, fitted", unit: "each", cents: 768_000 },
        { code: "RE-28", what: "temperature probe", unit: "each", cents: 14_350 },
      ],
      "Adeyemi Steel": [
        { code: "ST-01", what: "secondary steel, erected", unit: "tonne", cents: 547_500 },
        { code: "ST-08", what: "site weld, inspected", unit: "each", cents: 8_925 },
      ],
    },
  },
];

export function jobOf(personId: string): { job: Job; person: Person } {
  for (const job of JOBS) {
    const person = job.people.find((p) => p.id === personId);
    if (person) return { job, person };
  }
  throw new Error(`Nobody on any job has the id "${personId}"`);
}
