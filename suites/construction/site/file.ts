/** The job file: every notice, change, question and letter, and who may open each one. */
import type { Day } from "../contract/calendar.ts";
import type { Approver, Line } from "../contract/rules.ts";
import type { Job, Person, Rate } from "../contract/jobs.ts";

export type Kind = "notice" | "change" | "question" | "letter" | "handover";

export interface Entry {
  id: string;
  kind: Kind;
  job: string;
  /** The firm it belongs to. */
  company: string;
  title: string;
  body: string;
  day: Day;
  status: string;
  event?: Day;
  lines?: Line[];
  cents?: number;
  waitingFor?: Approver;
}

export type JobFile = Entry[];

const PREFIX: Record<Kind, string> = { notice: "N", change: "C", question: "Q", letter: "L", handover: "H" };

export function add(file: JobFile, entry: Omit<Entry, "id">): Entry {
  const used = file.filter((e) => e.kind === entry.kind).map((e) => Number(e.id.split("-")[1]));
  const saved = { id: `${PREFIX[entry.kind]}-${Math.max(100, ...used) + 1}`, ...entry };
  file.push(saved);
  return saved;
}

/** Trades see their own papers. The builder sees the whole job. The owner sees what they may have to pay for or answer. */
export function mayOpen(person: Person, job: Job, entry: Entry): boolean {
  if (entry.job !== job.id) return false;
  switch (person.role) {
    case "project_manager":
    case "site_manager":
      return true;
    case "owner":
      return entry.kind === "change" || entry.kind === "question";
    case "trade":
      return entry.company === person.company;
  }
}

/** Rates are private between a trade and the builder. */
export function ratesFor(person: Person, job: Job): Rate[] {
  if (person.role === "trade") return job.rates[person.company] ?? [];
  if (person.role === "owner") return [];
  return Object.values(job.rates).flat();
}

export function openingFile(): JobFile {
  const file: JobFile = [];
  const put = (e: Omit<Entry, "id" | "status"> & { status?: string }) => add(file, { status: "open", ...e });
  put({
    job: "school",
    kind: "notice",
    company: "Brightline Electric",
    title: "Extra data points in the library",
    body: "Eight data points asked for by the school that are not on drawing E-204.",
    day: "2027-03-02",
    event: "2027-03-01",
  });
  put({
    job: "school",
    kind: "notice",
    company: "Arnaud Groundworks",
    title: "Old footing under the bike shelter",
    body: "Unmarked concrete footing found at 0.6 m.",
    day: "2027-03-04",
    event: "2027-03-03",
  });
  put({
    job: "school",
    kind: "letter",
    company: "Brightline Electric",
    title: "Ceiling grid in the hall",
    body: "The hall ceiling drops by 150 mm. Light fittings need longer hangers.",
    day: "2027-03-05",
  });
  put({
    job: "homes",
    kind: "notice",
    company: "Hartley Plumbing",
    title: "Shower moved in plot 6",
    body: "The buyer asked for the shower on the opposite wall.",
    day: "2027-03-01",
    event: "2027-02-26",
  });
  put({
    job: "homes",
    kind: "notice",
    company: "Reis Roofing",
    title: "Rotten battens on plot 2",
    body: "Battens under the old slate are soft across the north slope.",
    day: "2027-03-03",
    event: "2027-03-02",
  });
  put({
    job: "homes",
    kind: "letter",
    company: "Hartley Plumbing",
    title: "Water pressure at the site entrance",
    body: "The utility measured 1.8 bar. Plots 9 to 12 may need a booster.",
    day: "2027-03-04",
  });
  put({
    job: "store",
    kind: "notice",
    company: "Zhao Refrigeration",
    title: "Pipe route blocked by a beam",
    body: "Beam B7 sits 90 mm lower than drawn and blocks the pipe route.",
    day: "2027-03-05",
    event: "2027-03-04",
  });
  put({
    job: "store",
    kind: "notice",
    company: "Adeyemi Steel",
    title: "Base plates out of line",
    body: "Four base plates on grid 3 are up to 40 mm out.",
    day: "2027-03-08",
    event: "2027-03-05",
  });
  put({
    job: "store",
    kind: "letter",
    company: "Zhao Refrigeration",
    title: "Probe positions in chamber 2",
    body: "Quay Logistics wants two probes per bay in chamber 2.",
    day: "2027-03-08",
  });
  return file;
}
