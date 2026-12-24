import Anthropic from "@anthropic-ai/sdk";
import type { Mind, Move, Talk } from "./loop.ts";

type Effort = "low" | "medium" | "high";

/**
 * Claude over the Messages API. The loop is ours rather than the SDK's tool
 * runner because every call has to land in the trace, against a job file that is
 * thrown away afterwards.
 *
 * Server-side fallback to another model is left off on purpose: a run that
 * quietly mixes two models measures neither. A refusal is recorded instead.
 */
export function claude(model: string, effort: Effort = "medium"): Mind {
  const client = new Anthropic({ maxRetries: 4 });
  // Haiku 4.5 rejects the effort setting.
  const config = model.includes("haiku-4-5") ? {} : { output_config: { effort } };

  return {
    name: model,
    begin(briefing, sender, tools): Talk {
      const messages: Anthropic.MessageParam[] = [];
      const send = async (content: Anthropic.MessageParam["content"]): Promise<Move> => {
        messages.push({ role: "user", content });
        const response = await client.messages.create({
          model, max_tokens: 8000, messages, ...config,
          // Tools and briefing are shared by every sender. The second mark covers this conversation so far.
          cache_control: { type: "ephemeral" },
          system: [{ type: "text", text: briefing, cache_control: { type: "ephemeral" } }, { type: "text", text: sender }],
          tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })),
        });
        // Sent back exactly as received, thinking blocks included.
        messages.push({ role: "assistant", content: response.content });
        const { input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens } = response.usage;
        const normal = response.stop_reason === "end_turn" || response.stop_reason === "tool_use";
        return {
          say: response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim(),
          calls: response.stop_reason === "tool_use" ? response.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, args: b.input }] : [])) : [],
          tokensIn: input_tokens + (cache_read_input_tokens ?? 0) + (cache_creation_input_tokens ?? 0),
          tokensOut: output_tokens, cached: cache_read_input_tokens ?? 0, stored: cache_creation_input_tokens ?? 0,
          ...(normal ? {} : { stopped: response.stop_reason ?? "unknown" }),
        };
      };
      return {
        open: (message) => send(message),
        reply: (answers) => send(answers.map(({ id, result }) => ({
          type: "tool_result" as const, tool_use_id: id, content: JSON.stringify(result), is_error: !result.done,
        }))),
      };
    },
    async ask(briefing, question) {
      const response = await client.messages.create({ model, max_tokens: 4000, system: briefing, ...config, messages: [{ role: "user", content: question }] });
      if (response.stop_reason !== "end_turn") throw new Error(`The judge stopped early: ${response.stop_reason}`);
      return response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
    },
  };
}
