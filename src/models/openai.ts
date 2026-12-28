/**
 * Any model behind an OpenAI-compatible chat completions endpoint: OpenAI,
 * Azure OpenAI, OpenRouter, Groq, Together, Ollama, vLLM, LM Studio and others.
 * No SDK: one fetch call, so the lab has no dependency on any provider.
 *
 *   --via openai --model <id> [--base-url http://localhost:11434/v1]
 *
 * The key is read from OPENAI_API_KEY, the address from --base-url or OPENAI_BASE_URL.
 */
import type { Mind, Move, Talk, Usage } from "../lab/agent.ts";

interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}
type Message =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
interface Completion {
  choices?: { message: { content: string | null; tool_calls?: ToolCall[] }; finish_reason: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
  error?: { message?: string };
}

const usageOf = ({ usage: u = {} }: Completion): Usage => ({
  tokensIn: u.prompt_tokens ?? 0,
  tokensOut: u.completion_tokens ?? 0,
  cached: u.prompt_tokens_details?.cached_tokens ?? 0,
});

/** Arguments arrive as text. Text that is not JSON goes to the tool as it is, and the tool refuses it. */
const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text || "{}");
  } catch {
    return text;
  }
};

export interface OpenAiOptions {
  baseUrl?: string;
  key?: string;
  /** Tries after a 429 or a 5xx. */
  retries?: number;
}

export function openai(model: string, options: OpenAiOptions = {}): Mind {
  const base = (options.baseUrl ?? process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  const key = options.key ?? process.env.OPENAI_API_KEY;
  const retries = options.retries ?? 4;

  async function complete(body: Record<string, unknown>): Promise<Completion> {
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }) },
        body: JSON.stringify({ model, ...body }),
      });
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        continue;
      }
      const data = (await response.json().catch(() => ({}))) as Completion;
      if (!response.ok) throw new Error(`${base} answered ${response.status}: ${data.error?.message ?? "no reason"}`);
      return data;
    }
  }

  return {
    name: model,
    begin(briefing, sender, tools): Talk {
      // The briefing goes first and never changes, so providers that cache prompts by prefix can reuse it.
      const messages: Message[] = [{ role: "system", content: `${briefing}\n\n${sender}` }];
      const send = async (): Promise<Move> => {
        const data = await complete({
          messages,
          tools: tools.map((t) => ({
            type: "function",
            function: { name: t.name, description: t.description, parameters: t.schema },
          })),
        });
        const choice = data.choices?.[0];
        if (!choice) throw new Error(`${base} sent no answer`);
        const calls = choice.message.tool_calls ?? [];
        messages.push({
          role: "assistant",
          content: choice.message.content,
          ...(calls.length && { tool_calls: calls }),
        });
        const normal = choice.finish_reason === "stop" || choice.finish_reason === "tool_calls" || calls.length > 0;
        return {
          say: (choice.message.content ?? "").trim(),
          calls: calls.map((c) => ({ id: c.id, name: c.function.name, args: parsed(c.function.arguments) })),
          ...usageOf(data),
          ...(normal ? {} : { stopped: choice.finish_reason ?? "unknown" }),
        };
      };
      return {
        hear(message) {
          messages.push({ role: "user", content: message });
          return send();
        },
        reply(answers) {
          for (const { id, result } of answers)
            messages.push({ role: "tool", tool_call_id: id, content: JSON.stringify(result) });
          return send();
        },
      };
    },
    async ask(briefing, question, onUse) {
      const data = await complete({
        messages: [
          { role: "system", content: briefing },
          { role: "user", content: question },
        ],
      });
      onUse?.(usageOf(data));
      const choice = data.choices?.[0];
      if (choice?.finish_reason !== "stop") throw new Error(`The judge stopped early: ${choice?.finish_reason}`);
      return choice.message.content ?? "";
    },
  };
}
