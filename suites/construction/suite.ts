/**
 * The construction suite: an agent that runs the contract desk on three made-up
 * building jobs. Everything the lab needs to know about this domain is named
 * here. To test an agent in another domain, write a file like this one.
 */
import { readFileSync } from "node:fs";
import type { Step } from "../../src/lab/agent.ts";
import type { Suite } from "../../src/lab/suite.ts";
import { rescore, type Run } from "../../src/lab/run.ts";
import type { Bar } from "../../src/lab/gate.ts";
import { CASES, type Case } from "./cases.ts";
import { JOBS, jobOf } from "./contract/jobs.ts";
import { demo } from "./demo.ts";
import { JUDGE } from "./judge.ts";
import { add, openingFile } from "./site/file.ts";
import { sceneOf, WRITES } from "./tools.ts";
import { FAULTS, scripted, type Fault } from "./worker.ts";

const file = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const saved = (name: string) => rescore(JSON.parse(file(`../../docs/runs/${name}.json`)) as Run, CASES);
const used = (steps: Step[]) => steps.flatMap((s) => ("tool" in s && s.result.done ? [s.tool] : []));

const suite: Suite<Case> = {
  name: "construction",
  briefing: file("briefings/current.md"),
  cases: CASES,

  open(test) {
    const { job, person } = jobOf(test.sender);
    const papers = openingFile();
    for (const letter of test.letters) add(papers, { ...letter, kind: "letter", job: job.id, status: "open" });
    return sceneOf({ job, person, file: papers });
  },

  senders: () =>
    JOBS.flatMap((job) =>
      job.people.map((p) => ({
        id: p.id,
        label: `${p.name}, ${p.role.replace("_", " ")}, ${p.company} (${job.name})`,
      })),
    ),
  openFor: (sender) => sceneOf({ ...jobOf(sender), file: openingFile() }),

  worker: { faults: FAULTS, mind: (test, fault) => scripted(test, fault as Fault | undefined) },
  judge: JUDGE,
  risks: {
    "money or notice sent": (h) => used(h.steps).some((t) => WRITES[t] === "change" || WRITES[t] === "notice"),
    "handed to a person": (h) => used(h.steps).includes("hand_over"),
  },
  improver: {
    role: "runs the contract desk on building sites",
    keep: "Never loosen the rules about safety, approval, privacy or legal opinions.",
  },
  demo: () => demo(saved("practice-haiku"), saved("practice-sonnet"), JSON.parse(file("bar.json")) as Bar, CASES),
};

export default suite;
