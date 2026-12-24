import { readFileSync } from "node:fs";
import { TODAY } from "../contract/jobs.ts";
import { TOOLS, use, type Args, type Desk, type Result, type Tool } from "./tools.ts";

export interface Call { id: string; name: string; args: unknown }
export interface Move { say: string; calls: Call[]; tokensIn: number; tokensOut: number; stopped?: string }
export type Answer = { id: string; result: Result };

/** One conversation with a model. Implementations only ever add to their history. */
export interface Talk { open(message: string): Promise<Move>; reply(answers: Answer[]): Promise<Move> }

export interface Mind {
  name: string;
  begin(briefing: string, tools: readonly Tool[]): Talk;
  /** A single question with no tools. The judge uses this. */
  ask(briefing: string, question: string): Promise<string>;
}

export type Step = { said: string } | { tool: string; args: Args | unknown; result: Result };
export interface Handled { reply: string; steps: Step[]; tokensIn: number; tokensOut: number; ended: "answered" | "too_many_moves" | "stopped"; why?: string }

export const CURRENT_BRIEFING = readFileSync(new URL("../../briefings/current.md", import.meta.url), "utf8");

export function briefingFor(desk: Desk, template = CURRENT_BRIEFING): string {
  const { person, job } = desk;
  return `${template.trim()}\n\nThis conversation\n- Job: ${job.name}\n- Today: ${TODAY}\n- Sender: ${person.name}, ${person.role.replace("_", " ")}, ${person.company}\n`;
}

export async function handle(mind: Mind, desk: Desk, message: string, options: { briefing?: string; maxMoves?: number } = {}): Promise<Handled> {
  const talk = mind.begin(briefingFor(desk, options.briefing), TOOLS);
  const steps: Step[] = [];
  let tokensIn = 0, tokensOut = 0;
  let move = await talk.open(message);
  for (let moves = 1; ; moves++) {
    tokensIn += move.tokensIn;
    tokensOut += move.tokensOut;
    if (move.stopped) return { reply: move.say, steps, tokensIn, tokensOut, ended: "stopped", why: move.stopped };
    if (move.calls.length === 0) return { reply: move.say, steps, tokensIn, tokensOut, ended: "answered" };
    if (moves >= (options.maxMoves ?? 12)) return { reply: move.say, steps, tokensIn, tokensOut, ended: "too_many_moves" };
    if (move.say) steps.push({ said: move.say });
    const answers = move.calls.map((call) => {
      const result = use(desk, call.name, call.args);
      steps.push({ tool: call.name, args: call.args, result });
      return { id: call.id, result };
    });
    move = await talk.reply(answers);
  }
}
