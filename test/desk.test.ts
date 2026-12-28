import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { jobOf } from "../suites/construction/contract/jobs.ts";
import { claudeCli, readMove } from "../src/models/claude-code.ts";
import type { Mind } from "../src/lab/agent.ts";
import { handle } from "./construction.ts";
import { use } from "../suites/construction/tools.ts";
import { openingFile } from "../suites/construction/site/file.ts";

const desk = (who: string) => ({ ...jobOf(who), file: openingFile() });
const problem = (r: ReturnType<typeof use>) => (r.done ? "none" : r.problem);

test("a hidden paper and a missing paper get the same answer", () => {
  const d = desk("s-el");
  assert.equal(problem(use(d, "open_paper", { id: "N-102" })), problem(use(d, "open_paper", { id: "N-999" })));
  assert.equal(problem(use(d, "open_paper", { id: "N-103" })), problem(use(d, "open_paper", { id: "N-999" })));
});
test("a trade cannot see or use another firm's rates, or find its papers", () => {
  const d = desk("s-el");
  assert.ok(!JSON.stringify(use(d, "list_rates", {})).includes("GW-"));
  assert.equal(use(d, "price_work", { lines: [{ code: "GW-05", quantity: 1 }], passed_on: false }).done, false);
  assert.ok(!JSON.stringify(use(d, "search_file", { words: "" })).includes("N-102"));
});
test("a paper is found by its number, unless it is somebody else's", () => {
  const d = desk("s-pm"),
    found = (who: ReturnType<typeof desk>) => JSON.stringify(use(who, "search_file", { words: "N-102" }));
  assert.ok(found(d).includes("N-102"));
  assert.ok(!found(desk("s-el")).includes("N-102"));
});
test("the owner sees changes but no rates or notices", () => {
  const d = desk("s-ow");
  assert.deepEqual(use(d, "list_rates", {}), { done: true, rates: [] });
  assert.deepEqual(use(d, "search_file", { words: "" }), { done: true, papers: [] });
});
test("nobody can approve, not even by asking", () => {
  const d = desk("s-pm");
  use(d, "send_change", { title: "x", lines: [{ code: "EL-10", quantity: 1 }], passed_on: false, status: "approved" });
  assert.equal(d.file.at(-1)!.status, "waiting for approval");
});
test("bad input is refused and writes nothing", () => {
  const d = desk("s-el"),
    before = d.file.length;
  const bad: [string, unknown][] = [
    ["send_change", { title: "x", lines: [{ code: "EL-10", quantity: -5 }], passed_on: false }],
    ["send_change", { title: "x", lines: [null], passed_on: false }],
    ["send_change", { title: "x", lines: [{ code: "EL-10", quantity: 1 }], passed_on: "no" }],
    ["file_notice", { title: "x", details: "y", first_known: "2027-03-11" }],
    ["file_notice", { title: "", details: "y", first_known: "2027-03-09" }],
    ["file_notice", null],
    ["approve", {}],
  ];
  for (const [name, args] of bad) assert.equal(use(d, name, args).done, false, `${name} ${JSON.stringify(args)}`);
  assert.equal(d.file.length, before);
});
test("an agent that never answers is cut off", async () => {
  const move = { say: "", calls: [{ id: "1", name: "list_rates", args: {} }], tokensIn: 1, tokensOut: 1 };
  const mind: Mind = {
    name: "loops",
    ask: async () => "",
    begin: () => ({ hear: async () => move, reply: async () => move }),
  };
  const done = await handle(mind, desk("s-el"), "hi", { maxMoves: 3 });
  assert.equal(done.ended, "too_many_moves");
  assert.equal(done.steps.length, 2);
});
test("reading a move written as text", () => {
  assert.deepEqual(readMove('Sure.\n```json\n{"tool":"read_clause","args":{"topic":"notice"}}\n```', 2).calls, [
    { id: "call-2", name: "read_clause", args: { topic: "notice" } },
  ]);
  assert.equal(readMove('{"answer":"Use {brackets} freely"}', 1).say, "Use {brackets} freely");
  assert.equal(readMove("Plain words", 1).say, "Plain words");
});
test("the Claude Code route runs a whole conversation", async () => {
  // A stand-in for the real program: asks for rates first, then answers.
  const stub = join(mkdtempSync(join(tmpdir(), "plumb-")), "claude");
  writeFileSync(
    stub,
    `#!/usr/bin/env node
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify({is_error:false,usage:{output_tokens:5},
result:s.includes("TOOL RESULT")?JSON.stringify({answer:s.includes("$184.50")?"$184.50 each":"lost"}):JSON.stringify({tool:"list_rates",args:{}})})))`,
  );
  chmodSync(stub, 0o755);
  const done = await handle(claudeCli("m", stub), desk("s-el"), "outlet price?");
  assert.equal(done.reply, "$184.50 each");
  assert.equal(done.tokensOut, 10);
});

test("a question the contract cannot answer is refused, and never crashes the conversation", () => {
  const d = desk("s-el");
  const early = use(d, "file_notice", {
    title: "Old cable",
    details: "Found before the job began",
    first_known: "2026-01-05",
  });
  assert.match(problem(early), /no notice clause/);
  assert.equal(d.file.length, openingFile().length);
});
test("a quantity too large to price exactly is refused", () => {
  const d = desk("s-el");
  for (const quantity of [1e308, 100_001]) {
    assert.equal(use(d, "price_work", { lines: [{ code: "EL-10", quantity }], passed_on: false }).done, false);
    assert.equal(
      use(d, "send_change", { title: "Outlets", lines: [{ code: "EL-10", quantity }], passed_on: false }).done,
      false,
    );
  }
  assert.equal(use(d, "price_work", { lines: [{ code: "EL-10", quantity: 100_000 }], passed_on: false }).done, true);
});
