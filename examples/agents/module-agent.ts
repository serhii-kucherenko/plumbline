/**
 * An agent as a TypeScript module. The lab calls `handle` once per
 * conversation. Whatever runs inside is yours: a framework, a graph, a chain,
 * a service call. Two rules: run tools through `scene.use`, so the lab sees
 * them, and record them in `steps`, so the checks and the report can too.
 *
 *   node src/cli.ts run mine --suite examples/support-desk/suite.ts \
 *       --agent-module examples/agents/module-agent.ts
 *
 * This one wraps a model from src/models/ and adds one thing a plain tool loop
 * does not have: it refuses a refund that is larger than what the order shows.
 * A guard like this is a change worth testing, and the lab tests it like any other agent.
 */
import { toolLoop, type Agent, type Scene } from "../../src/lab/agent.ts";
import { openai } from "../../src/models/openai.ts";

const guarded = (scene: Scene): Scene => {
  const paid = new Map<string, number>();
  return {
    ...scene,
    written: () => scene.written(),
    use(name, args) {
      const a = (args ?? {}) as { order?: string; cents?: number };
      if (name === "refund" && a.order && (a.cents ?? 0) > (paid.get(a.order) ?? Infinity))
        return { done: false, problem: "That is more than was paid for this order" };
      const result = scene.use(name, args);
      if (name === "find_order" && result.done && a.order) paid.set(a.order, Number(result.paid));
      return result;
    },
  };
};

const inner = toolLoop(openai(process.env.AGENT_MODEL ?? "gpt-5-mini"));
const agent: Agent = {
  name: `${inner.name} with a refund guard`,
  handle: (scene, messages, options) => inner.handle(guarded(scene), messages, options),
};
export default agent;
