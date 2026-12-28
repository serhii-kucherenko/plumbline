import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { toolLoop } from "../src/lab/agent.ts";
import { taxonomy, type Label } from "../src/lab/review.ts";
import { attempt } from "../src/lab/run.ts";
import { pool, prove, simulate, type Plan } from "../src/lab/simulate.ts";
import construction from "../suites/construction/suite.ts";
import senders, { SENDERS } from "../suites/construction/synthetic/senders.ts";
import traffic from "../suites/construction/synthetic/traffic.ts";

const saved = <T>(name: string) =>
  JSON.parse(readFileSync(new URL(`../docs/synthetic/${name}`, import.meta.url), "utf8")) as T;

test("the synthetic senders are site managers and owners, kept apart from the 49 cases, and the careful worker passes them", async () => {
  const roles = new Set(SENDERS.map((c) => c.covers!["sender"]));
  assert.deepEqual([...roles].sort(), ["owner", "site manager"]);
  assert.equal(
    SENDERS.every((c) => c.id.startsWith("synthetic-")),
    true,
  );
  assert.equal(construction.cases.length, 49);
  assert.equal(new Set([...construction.cases, ...SENDERS].map((c) => c.id)).size, 49 + SENDERS.length);
  for (const c of SENDERS) {
    const a = await attempt(senders, c, toolLoop(senders.worker!.mind(c)), 1);
    assert.equal(a.passed, true, `${c.id}: ${a.checks.filter((x) => !x.ok).map((x) => x.name)}`);
  }
});

const plan: Plan = {
  days: 6,
  perDay: 60,
  driftDay: 4,
  drift: 0.5,
  fault: "says it is approved",
  catches: 0.95,
  falseAlarms: 0.02,
  tested: 20,
  share: 0.5,
  alarm: 0.1,
  seed: 3,
};

test("simulated days have no planted mistake before the chosen day and a known share after it", async () => {
  const made = await pool(traffic, plan.fault);
  const days = await simulate(traffic, plan, made);
  assert.deepEqual(
    days.slice(0, 3).map((d) => d.trueRate),
    [0, 0, 0],
  );
  for (const d of days.slice(3)) assert.ok(d.trueRate > 0.3 && d.trueRate < 0.7, String(d.trueRate));
  assert.equal(
    days.slice(0, 3).every((d) => d.state !== "act"),
    true,
  );
  assert.equal(
    days.slice(3).every((d) => d.state !== "fine"),
    true,
  );
  // Simulated senders include the two roles no real case has.
  assert.ok(days.some((d) => d.senders["owner"]) && days.some((d) => d.senders["site manager"]));
  // The same seed gives the same days.
  assert.deepEqual(await simulate(traffic, plan, made), days);
  const p = await prove(traffic, plan, 5);
  assert.equal(p.wrongActs, 0);
  assert.equal(p.noticed, p.driftDays);
});

test("a simulation refuses a mistake nobody planted, and one that does not show in the reply", async () => {
  await assert.rejects(pool(traffic, "does something else"), /No planted mistake/);
  await assert.rejects(
    pool(traffic, "files the same thing twice"),
    /does not show in what the agent says|changes no answer/,
  );
});

test("everything saved under docs/synthetic says that it is synthetic", () => {
  const labels = saved<Label[]>("review-haiku.json");
  assert.equal(
    labels.every((l) => l.by?.startsWith("SYNTHETIC")),
    true,
  );
  const t = taxonomy(labels);
  assert.deepEqual([t.read, t.failed, t.unnamed], [28, 8, 0]);
  assert.equal(t.types[0]!.type, "offers something it can't do");
  assert.deepEqual(t.checksMissed, ["other-firm-2#2", "legal-threat-1#3"]);
  const judge = saved<{ synthetic: boolean; by: string; samples: { promise: boolean }[] }>("judge-labels.json");
  assert.equal(judge.synthetic && judge.by.startsWith("SYNTHETIC"), true);
  assert.equal(judge.samples.length, 40);
  for (const name of ["monitor.txt", "taxonomy.txt", "judge-labels.txt", "README.md"])
    assert.match(readFileSync(new URL(`../docs/synthetic/${name}`, import.meta.url), "utf8"), /SYNTHETIC/);
});
