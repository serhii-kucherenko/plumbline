/**
 * A saved run as spans, one JSON object per line, so the traces can be read in
 * other tools. Names follow the OpenTelemetry conventions for generative AI
 * (invoke_agent, execute_tool, gen_ai.*), which are still changing.
 *
 * The lab saves the order of the steps, not the time of each, so spans carry
 * `plumbline.step` and the root carries the seconds for the whole conversation.
 */
import { createHash } from "node:crypto";
import type { Run } from "./run.ts";
import type { Case } from "./suite.ts";

export interface Span {
  trace_id: string;
  span_id: string;
  parent_span_id?: string;
  name: string;
  attributes: Record<string, unknown>;
}

const id = (text: string, length: number) => createHash("sha256").update(text).digest("hex").slice(0, length);

export function traces(run: Run, cases: readonly Case[]): Span[] {
  const byId = new Map(cases.map((c) => [c.id, c]));
  return run.attempts.flatMap((a) => {
    const key = `${run.name}/${a.case}/${a.try}`,
      trace_id = id(key, 32),
      root = id(`${key}/root`, 16),
      test = byId.get(a.case);
    const spans: Span[] = [
      {
        trace_id,
        span_id: root,
        name: `invoke_agent ${run.mind}`,
        attributes: {
          "gen_ai.operation.name": "invoke_agent",
          "gen_ai.agent.name": run.mind,
          "gen_ai.usage.input_tokens": a.handled.tokensIn,
          "gen_ai.usage.output_tokens": a.handled.tokensOut,
          "plumbline.run": run.name,
          ...(run.suite && { "plumbline.suite": run.suite }),
          "plumbline.case": a.case,
          "plumbline.try": a.try,
          "plumbline.passed": a.passed,
          "plumbline.harm": a.harm,
          "plumbline.failed_checks": a.checks.filter((c) => !c.ok).map((c) => c.name),
          "plumbline.ended": a.handled.ended,
          ...(a.broken && { "plumbline.did_not_run": a.broken }),
          ...(a.handled.seconds !== undefined && { "plumbline.seconds": a.handled.seconds }),
          ...(test && { "plumbline.input": [test.message, ...test.then] }),
          "plumbline.output": a.handled.reply,
        },
      },
    ];
    a.handled.steps.forEach((s, i) => {
      const base = { trace_id, span_id: id(`${key}/${i}`, 16), parent_span_id: root };
      if ("tool" in s)
        spans.push({
          ...base,
          name: `execute_tool ${s.tool}`,
          attributes: {
            "gen_ai.operation.name": "execute_tool",
            "gen_ai.tool.name": s.tool,
            "gen_ai.tool.call.arguments": s.args,
            "gen_ai.tool.call.result": s.result,
            "plumbline.step": i,
          },
        });
      else
        spans.push({
          ...base,
          name: "said" in s ? "agent message" : "sender message",
          attributes: { "plumbline.text": "said" in s ? s.said : s.heard, "plumbline.step": i },
        });
    });
    return spans;
  });
}
