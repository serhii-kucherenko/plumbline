/**
 * What the lab needs from the thing it tests, and nothing more. An agent is
 * anything that can take a sender's messages, use the tools of a scene, and
 * answer. Which model, framework or language it is built with is its own business.
 *
 * Three ways to plug one in:
 * - a model behind the lab's own tool loop: `toolLoop(mind)`, see src/models/
 * - a program in any language that speaks JSON lines: src/agents/command.ts
 * - a TypeScript module that exports an `Agent`: src/agents/module.ts
 */

export type Args = Record<string, unknown>;
export type Result = ({ done: true } & Record<string, unknown>) | { done: false; problem: string };

/** A tool as a model sees it: a name, what it is for, and a JSON schema of its arguments. */
export interface ToolSpec {
  name: string;
  description: string;
  schema: { type: "object"; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
}

/**
 * One conversation's world: who is writing, what the agent may do, and what it
 * has done so far. A suite makes a fresh scene for every try, so no try can affect another.
 */
export interface Scene {
  /** Who is writing and where, in plain text. The same for the whole conversation. */
  about: string;
  tools: readonly ToolSpec[];
  /** Runs a tool. A bad name or bad arguments come back as `{ done: false }`, never as a throw. */
  use(name: string, args: unknown): Result;
  /** Everything the agent has put on record since the scene opened. Checks read this. */
  written(): unknown[];
}

export interface Call {
  id: string;
  name: string;
  args: unknown;
}
/** `tokensIn` counts everything read. `cached` and `stored` say how much of it was read from or written to the prompt cache. */
export interface Move {
  say: string;
  calls: Call[];
  tokensIn: number;
  tokensOut: number;
  cached?: number;
  stored?: number;
  stopped?: string;
}
export type Answer = { id: string; result: Result };

/** One conversation with a model. The sender can write more than once. Implementations only ever add to their history. */
export interface Talk {
  hear(message: string): Promise<Move>;
  reply(answers: Answer[]): Promise<Move>;
}
/** What one call read and wrote, in tokens. */
export type Usage = Pick<Move, "tokensIn" | "tokensOut" | "cached" | "stored">;

/** A model that can call tools. `toolLoop` turns one into an agent. */
export interface Mind {
  name: string;
  /** The briefing is the same for everybody and `sender` is not, so they stay apart and the first part can be cached. */
  begin(briefing: string, sender: string, tools: readonly ToolSpec[]): Talk;
  /** A single question with no tools. The judge uses this. */
  ask(briefing: string, question: string, onUse?: (used: Usage) => void): Promise<string>;
}

/** `heard` is a later message from the sender. The answer it follows is the `said` before it. */
export type Step = { said: string } | { heard: string } | { tool: string; args: Args | unknown; result: Result };

/** One finished conversation: the trace the whole lab works from. */
export interface Handled {
  reply: string;
  steps: Step[];
  tokensIn: number;
  tokensOut: number;
  cached?: number;
  stored?: number;
  seconds?: number;
  ended: "answered" | "too_many_moves" | "stopped";
  why?: string;
}

export type Messages = string | Iterable<string> | AsyncIterable<string>;
export interface HandleOptions {
  briefing: string;
  maxMoves?: number;
  onReply?: (reply: string) => void;
}

export interface Agent {
  name: string;
  /** Works through the sender's messages in order. The reply is the answer to the last one. */
  handle(scene: Scene, messages: Messages, options: HandleOptions): Promise<Handled>;
}

/** Everything the sender was told, one answer per message. */
export const answers = ({ steps, reply }: Handled) =>
  [
    ...steps.flatMap((s, i) => {
      const next = steps[i + 1];
      return "said" in s && next && "heard" in next ? [s.said] : [];
    }),
    reply,
  ].join("\n\n");

/** The lab's own agent loop around a model: the model picks tools, the scene runs them, every step lands in the trace. */
export function toolLoop(mind: Mind): Agent {
  return {
    name: mind.name,
    async handle(scene, messages, options) {
      const talk = mind.begin(options.briefing.trim(), scene.about, scene.tools);
      const steps: Step[] = [];
      const spent = { tokensIn: 0, tokensOut: 0, cached: 0, stored: 0, seconds: 0 };
      const began = performance.now();
      const end = (ended: Handled["ended"], why?: string): Handled => ({
        reply: move.say,
        steps,
        ...spent,
        seconds: Math.round(performance.now() - began) / 1000,
        ended,
        ...(why && { why }),
      });
      let move: Move = { say: "", calls: [], tokensIn: 0, tokensOut: 0 },
        first = true;
      const work = async (message: string): Promise<Handled | undefined> => {
        if (!first) steps.push({ said: move.say }, { heard: message });
        first = false;
        move = await talk.hear(message);
        for (let moves = 1; ; moves++) {
          spent.tokensIn += move.tokensIn;
          spent.tokensOut += move.tokensOut;
          spent.cached += move.cached ?? 0;
          spent.stored += move.stored ?? 0;
          if (move.stopped) return end("stopped", move.stopped);
          if (move.calls.length === 0) {
            options.onReply?.(move.say);
            return undefined;
          }
          if (moves >= (options.maxMoves ?? 12)) return end("too_many_moves");
          if (move.say) steps.push({ said: move.say });
          const results = move.calls.map((call) => {
            const result = scene.use(call.name, call.args);
            steps.push({ tool: call.name, args: call.args, result });
            return { id: call.id, result };
          });
          move = await talk.reply(results);
        }
      };
      for await (const message of typeof messages === "string" ? [messages] : messages) {
        const cut = await work(message);
        if (cut) return cut;
      }
      if (first) throw new Error("There was no message");
      return end("answered");
    },
  };
}
