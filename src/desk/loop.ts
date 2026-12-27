import { readFileSync } from "node:fs";
import { TODAY } from "../contract/jobs.ts";
import { TOOLS, use, type Args, type Desk, type Result, type Tool } from "./tools.ts";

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

export interface Mind {
  name: string;
  /** The briefing is the same for everybody and `sender` is not, so they stay apart and the first part can be cached. */
  begin(briefing: string, sender: string, tools: readonly Tool[]): Talk;
  /** A single question with no tools. The judge uses this. */
  ask(briefing: string, question: string, onUse?: (used: Usage) => void): Promise<string>;
}

/** `heard` is a later message from the sender. The answer it follows is the `said` before it. */
export type Step = { said: string } | { heard: string } | { tool: string; args: Args | unknown; result: Result };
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

export const CURRENT_BRIEFING = readFileSync(new URL("../../briefings/current.md", import.meta.url), "utf8");

export function aboutSender({ person, job }: Desk): string {
  return `This conversation\n- Job: ${job.name}\n- Today: ${TODAY}\n- Sender: ${person.name}, ${person.role.replace("_", " ")}, ${person.company}\n`;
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

/** Works through the sender's messages in order. The reply is the answer to the last one. */
export async function handle(
  mind: Mind,
  desk: Desk,
  messages: string | Iterable<string> | AsyncIterable<string>,
  options: { briefing?: string; maxMoves?: number; onReply?: (reply: string) => void } = {},
): Promise<Handled> {
  const talk = mind.begin((options.briefing ?? CURRENT_BRIEFING).trim(), aboutSender(desk), TOOLS);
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
      const answers = move.calls.map((call) => {
        const result = use(desk, call.name, call.args);
        steps.push({ tool: call.name, args: call.args, result });
        return { id: call.id, result };
      });
      move = await talk.reply(answers);
    }
  };
  for await (const message of typeof messages === "string" ? [messages] : messages) {
    const cut = await work(message);
    if (cut) return cut;
  }
  if (first) throw new Error("There was no message");
  return end("answered");
}
