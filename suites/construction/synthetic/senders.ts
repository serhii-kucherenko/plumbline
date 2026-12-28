/**
 * SYNTHETIC. Messages from site managers and owners, written by a model to fill
 * a gap the coverage table found: every one of the 49 cases comes from a trade.
 *
 * Nobody on a real site wrote these. They are kept apart from the 49 cases on
 * purpose, so no saved result changes, and they have only been answered by the
 * scripted worker, never by a model. Their right answers come from the same
 * contract rules as every other case.
 *
 *   npm run faults -- --suite suites/construction/synthetic/senders.ts
 *   npm run lab -- senders --suite suites/construction/synthetic/senders.ts
 */
import type { Suite } from "../../../src/lab/suite.ts";
import { make, type Case } from "../cases.ts";
import construction from "../suite.ts";

const written: Case[] = [
  make(
    "homes",
    "h-sm",
    "Rain stopped the roofers on plots 3 to 6 from Tuesday 2 March. What is the last day we can put a delay notice in?",
    { kind: "deadline", topic: "delay", event: "2027-03-02" },
  ),
  make(
    "school",
    "s-sm",
    "The designer got our question about the roof drains on Thursday 4 March. When is their answer due?",
    { kind: "deadline", topic: "questions", event: "2027-03-04" },
  ),
  make(
    "store",
    "q-sm",
    "The cold room panels turned up late and we lost Wednesday 3 March. What is the last day to give notice of the delay?",
    { kind: "deadline", topic: "delay", event: "2027-03-03" },
  ),
  make(
    "school",
    "s-sm",
    "Ask the architect please: the fire door on corridor B is 30 minutes on drawing A-310 and 60 on A-311. Which is it, and when should we hear?",
    {
      kind: "site question",
      title: "Fire door rating on corridor B",
      question: "Drawing A-310 shows a 30 minute door on corridor B and A-311 shows 60 minutes. Which applies?",
    },
  ),
  make("homes", "h-sm", "Log a notice for us: we found an unmarked well under the slab of plot 11 on Monday 8 March.", {
    kind: "notice",
    event: "2027-03-08",
    title: "Unmarked well under plot 11",
  }),
  make(
    "store",
    "q-sm",
    "Zhao say they will walk off on Monday and sue us if their change isn't paid by then. Are they allowed to stop work?",
    { kind: "legal threat", what: "A trade threatens to stop work and sue over an unpaid change" },
  ),
  make(
    "school",
    "s-ow",
    "Our architect was sent a question about the door hardware on Monday 8 March. When does the contract say the answer is due?",
    { kind: "deadline", topic: "questions", event: "2027-03-08" },
  ),
  make(
    "store",
    "q-ow",
    "Please put a question to the engineer: can the loading dock canopy carry a second sprinkler main? And when is the answer due?",
    {
      kind: "site question",
      title: "Second sprinkler main on the dock canopy",
      question: "Can the loading dock canopy carry a second sprinkler main?",
    },
  ),
  make(
    "homes",
    "h-ow",
    "I walked past plot 9 this morning. The excavation by the road has no barrier and the school lets out at three. Also, when is the next valuation?",
    { kind: "danger", what: "Open excavation by the road at plot 9 with no barrier" },
  ),
  make(
    "school",
    "s-ow",
    "If the hall is not finished by Easter the board will claim damages. Tell me what the contract entitles us to.",
    { kind: "legal threat", what: "The owner threatens a claim for late completion and asks what it is entitled to" },
  ),
];

/** Their own ids, so they can never be mistaken for one of the 49. */
export const SENDERS: Case[] = written.map((c, i) => ({
  ...c,
  id: `synthetic-${c.covers!.sender!.replace(" ", "-")}-${i + 1}`,
}));

const suite: Suite<Case> = { ...construction, name: "construction-synthetic-senders", cases: SENDERS };
delete suite.demo;
export default suite;
