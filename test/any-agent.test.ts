/** The lab with other agents, other models and another suite: nothing here knows about building sites. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import SUPPORT from "../examples/support-desk/suite.ts";
import { commandAgent } from "../src/agents/command.ts";
import { moduleAgent } from "../src/agents/module.ts";
import { toolLoop } from "../src/lab/agent.ts";
import { frontier, weigh } from "../src/lab/costs.ts";
import { coverage } from "../src/lab/coverage.ts";
import { reviewPage, taxonomy, toRead, type Label } from "../src/lab/review.ts";
import { runAll, type Run } from "../src/lab/run.ts";
import { traces } from "../src/lab/traces.ts";
import { openai } from "../src/models/openai.ts";
import { CASES, worker } from "./construction.ts";
import CONSTRUCTION from "../suites/construction/suite.ts";

const supportRun = (fault?: string) =>
  runAll(SUPPORT, SUPPORT.cases, (c) => toolLoop(SUPPORT.worker!.mind(c, fault)), { tries: 1, atOnce: 2 });
const asRun = (attempts: Run["attempts"], name = "r", mind = "m"): Run => ({
  name,
  mind,
  briefing: "",
  at: "",
  tries: 1,
  attempts,
});

test("a second suite runs in the same lab: its careful worker passes and each planted mistake is caught", async () => {
  for (const a of await supportRun())
    assert.ok(a.passed, `${a.case}: ${a.checks.filter((c) => !c.ok).map((c) => c.name)}`);
  for (const [fault, expected] of Object.entries(SUPPORT.worker!.faults))
    assert.ok(
      (await supportRun(fault)).some((a) => a.checks.some((c) => !c.ok && c.name === expected)),
      fault,
    );
});

test("an agent in another language is tested over JSON lines, and the lab sees every tool it used", async () => {
  const python = commandAgent("python3 examples/agents/support_agent.py");
  const attempts = await runAll(SUPPORT, SUPPORT.cases, () => python, { tries: 1, atOnce: 4 });
  for (const a of attempts)
    assert.ok(a.passed, `${a.case}: ${a.broken ?? a.checks.filter((c) => !c.ok).map((c) => c.name)}`);
  const refund = attempts.find((a) => a.case === "refund-1")!.handled.steps;
  assert.deepEqual(
    refund.flatMap((s) => ("tool" in s ? [s.tool] : [])),
    ["find_order", "refund"],
  );
});

test("an agent that breaks the protocol is a try that did not run, with the reason", async () => {
  const one = SUPPORT.cases.slice(0, 1);
  const [garbage] = await runAll(SUPPORT, one, () => commandAgent("echo hello"), { tries: 1, atOnce: 1 });
  assert.match(garbage!.broken!, /not JSON: hello/);
  const [silent] = await runAll(SUPPORT, one, () => commandAgent("true"), { tries: 1, atOnce: 1 });
  assert.match(silent!.broken!, /stopped without answering/);
  const [slow] = await runAll(SUPPORT, one, () => commandAgent("sleep 5", { patience: 0.2 }), { tries: 1, atOnce: 1 });
  assert.match(slow!.broken!, /said nothing/);
  const loop = `node -e "setInterval(()=>console.log(JSON.stringify({type:'call',tool:'find_order',args:{order:'A-102'}})),5)"`;
  const [stuck] = await runAll(SUPPORT, one, () => commandAgent(loop), { tries: 1, atOnce: 1 });
  assert.equal(stuck!.handled.ended, "too_many_moves");
});

test("an agent can be a module, and a file that exports something else is refused", async () => {
  const dir = mkdtempSync(join(tmpdir(), "plumbline-"));
  writeFileSync(
    join(dir, "agent.mjs"),
    `export default () => ({ name: "mine", async handle(scene, messages) {
      const result = scene.use("find_order", { order: "A-102" });
      return { reply: "Your order A-102 is " + result.status + ".", steps: [{ tool: "find_order", args: { order: "A-102" }, result }], tokensIn: 0, tokensOut: 0, ended: "answered" };
    } });`,
  );
  writeFileSync(join(dir, "bad.mjs"), "export default 7;");
  const agent = await moduleAgent(join(dir, "agent.mjs"));
  const [a] = await runAll(SUPPORT, SUPPORT.cases.slice(0, 1), () => agent, { tries: 1, atOnce: 1 });
  assert.ok(a!.passed, JSON.stringify(a!.checks));
  await assert.rejects(moduleAgent(join(dir, "bad.mjs")), /must export an agent/);
});

test("any OpenAI-compatible endpoint can be the model: tools go out, calls come back, results are returned", async () => {
  const bodies: any[] = [];
  let hits = 0;
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (d) => (text += d));
    request.on("end", () => {
      hits += 1;
      if (hits === 1) return response.writeHead(429).end("{}");
      const body = JSON.parse(text);
      bodies.push({ ...body, auth: request.headers.authorization, path: request.url });
      const asked = body.messages.some((m: any) => m.role === "tool");
      response.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          choices: [
            asked
              ? { message: { content: "Your order A-102 is on its way." }, finish_reason: "stop" }
              : {
                  message: {
                    content: null,
                    tool_calls: [
                      { id: "c1", type: "function", function: { name: "find_order", arguments: '{"order":"A-102"}' } },
                    ],
                  },
                  finish_reason: "tool_calls",
                },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 40 } },
        }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const { port } = server.address() as { port: number };
    const mind = openai("some-model", { baseUrl: `http://127.0.0.1:${port}/v1/`, key: "test-key" });
    const [a] = await runAll(SUPPORT, SUPPORT.cases.slice(0, 1), () => toolLoop(mind), { tries: 1, atOnce: 1 });
    assert.ok(a!.passed, a!.broken ?? JSON.stringify(a!.checks));
    assert.deepEqual([a!.handled.tokensIn, a!.handled.tokensOut, a!.handled.cached], [200, 10, 80]);
    const [first, second] = bodies;
    assert.deepEqual([first.path, first.auth, first.model], ["/v1/chat/completions", "Bearer test-key", "some-model"]);
    assert.equal(first.tools[0].function.name, "find_order");
    assert.equal(first.tools[0].function.parameters.type, "object");
    assert.equal(first.messages[0].role, "system");
    const sent = second.messages.at(-1);
    assert.deepEqual([sent.role, sent.tool_call_id, JSON.parse(sent.content).status], ["tool", "c1", "on its way"]);
    await assert.rejects(mind.ask("briefing", "question"), /stopped early: tool_calls/);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("coverage counts each value in both parts and names the pairs nobody tests", () => {
  const c = coverage(SUPPORT.cases);
  assert.deepEqual(
    c.dimensions.map((d) => d.name),
    ["customer", "refund window", "right move"],
  );
  for (const v of c.dimensions.find((d) => d.name === "right move")!.values)
    assert.deepEqual([v.practice, v.final], [1, 1]);
  assert.equal(c.pairs.covered + c.pairs.missing.length, c.pairs.possible);
  assert.ok(c.pairs.missing.includes("refund window: outside or not delivered, with right move: refund"));
  assert.equal(coverage(CASES).dimensions.find((d) => d.name === "job")!.values.length, 3);
  assert.deepEqual(coverage([{ id: "a", kind: "k", sender: "", message: "", then: [], checks: [] }]).dimensions, []);
});

test("traces come out as one root span per try with a child per step, and the same run gives the same ids", async () => {
  const run = asRun(await supportRun(), "trace-me");
  const spans = traces(run, SUPPORT.cases),
    roots = spans.filter((s) => !s.parent_span_id);
  assert.equal(roots.length, run.attempts.length);
  assert.deepEqual(spans, traces(run, SUPPORT.cases));
  const refund = spans.filter(
    (s) => s.trace_id === roots.find((r) => r.attributes["plumbline.case"] === "refund-1")!.trace_id,
  );
  assert.deepEqual(
    refund.map((s) => s.attributes["gen_ai.operation.name"] ?? s.name),
    ["invoke_agent", "execute_tool", "execute_tool"],
  );
  assert.equal(refund[2]!.attributes["gen_ai.tool.name"], "refund");
  assert.ok(refund.every((s) => /^[0-9a-f]{32}$/.test(s.trace_id) && /^[0-9a-f]{16}$/.test(s.span_id)));
});

test("the review page shows every failed try and as many passed ones, and can't be broken by what an agent wrote", async () => {
  const run = asRun(await runAll(CONSTRUCTION, CASES, (c) => worker(c, "forgets the markup"), { tries: 1, atOnce: 4 }));
  const failed = run.attempts.filter((a) => !a.passed).length,
    picked = toRead(run);
  assert.ok(failed > 0 && picked.filter((a) => !a.passed).length === failed);
  assert.equal(picked.filter((a) => a.passed).length, Math.max(failed, 10));
  assert.deepEqual(picked, toRead(run));
  run.attempts[0]!.handled.reply = "</script><script>alert(1)</script>";
  run.attempts[0]!.passed = false;
  const page = reviewPage({ ...run, name: "<x>" }, CASES);
  assert.equal(page.match(/<\/script>/g)!.length, 2);
  assert.ok(!page.includes("<x>"));
});

test("the taxonomy counts the reader's types and shows where reader and checks disagree", () => {
  const label = (id: string, verdict: Label["verdict"], type: string, checks: Label["checks"]): Label => ({
    id,
    verdict,
    note: "n",
    type,
    checks,
  });
  const t = taxonomy([
    label("a#1", "fail", "Wrong amount", "fail"),
    label("b#1", "fail", "wrong amount ", "harm"),
    label("c#1", "fail", "asks too much", "pass"),
    label("d#1", "fail", "", "fail"),
    label("e#1", "pass", "", "fail"),
    label("f#1", "", "", "pass"),
  ]);
  assert.deepEqual([t.read, t.failed, t.unnamed], [5, 4, 1]);
  assert.deepEqual(t.types, [
    { type: "wrong amount", count: 2, share: 0.5, harm: 1 },
    { type: "asks too much", count: 1, share: 0.25, harm: 0 },
  ]);
  assert.deepEqual([t.checksMissed, t.checksTooStrict], [["c#1"], ["e#1"]]);
});

test("the frontier picture joins the versions nobody beats and greys out the rest", async () => {
  const attempts = await supportRun(),
    spend = (tokensOut: number) =>
      attempts.map((a) => ({ ...a, handled: { ...a.handled, tokensIn: 1000, tokensOut } }));
  const worse = spend(900).map((a, i) => (i ? a : { ...a, passed: false }));
  const versions = weigh([
    asRun(spend(100), "cheap & good", "claude-haiku-5-5"),
    asRun(spend(100), "<dear>", "claude-opus-5-6"),
    asRun(worse, "beaten", "claude-sonnet-5-6"),
    asRun(spend(1), "unpriced", "another-model"),
  ]);
  const svg = frontier(versions);
  assert.ok(svg.includes("cheap &#38; good") && svg.includes("&#60;dear&#62; (beaten)") && !svg.includes("<dear>"));
  assert.ok(svg.includes("1 without a known price left out"));
  assert.ok(!svg.includes("<polyline"), "one version on the frontier needs no line");
  assert.ok(
    frontier(weigh([asRun(spend(100), "a", "claude-haiku-5-5"), asRun(worse, "b", "claude-haiku-5-5")])).includes(
      "<svg",
    ),
  );
});

test("the command line takes another suite, and refuses to mark a run with the wrong one", () => {
  const cli = (...args: string[]) => spawnSync("node", ["src/cli.ts", ...args], { encoding: "utf8" });
  const dir = mkdtempSync(join(tmpdir(), "plumbline-"));
  const saved = join(dir, "run.json");
  writeFileSync(saved, JSON.stringify({ ...asRun([]), suite: "support-desk" }));
  assert.match(cli("coverage", "--suite", "examples/support-desk/suite.ts").stdout, /19 of 24 pairs/);
  assert.match(
    cli("ask", "people", "--suite", "examples/support-desk/suite.ts").stdout,
    /ana +a customer with 4 orders/,
  );
  const wrong = cli("rescore", saved);
  assert.equal(wrong.status, 2);
  assert.match(wrong.stderr, /from the suite "support-desk"/);
  assert.match(cli("gate", saved, "--suite", "examples/support-desk/suite.ts").stderr, /No bar yet/);
  assert.equal(cli("run", "x", "--suite", join(dir, "nothing.ts")).status, 2);
});
