/**
 * Tests an agent written in any language or framework. The lab starts your
 * program once per conversation and talks to it in JSON, one object per line.
 *
 * The lab writes to the program's standard input:
 *   {"type":"start","briefing":"...","about":"...","tools":[{"name","description","schema"}]}
 *   {"type":"message","text":"..."}            the sender wrote
 *   {"type":"result","id":"1","result":{...}}  the answer to a tool call
 *
 * The program writes to its standard output:
 *   {"type":"call","id":"1","tool":"<name>","args":{...}}   use a tool, then wait for the result
 *   {"type":"reply","text":"...","usage":{"tokensIn":0,"tokensOut":0}}   answer the sender. usage is optional
 *
 * Anything it prints to standard error is shown when it fails. The tools run
 * inside the lab, so the lab sees every call whatever the agent is made of.
 * See examples/agents/ for a complete agent in 60 lines of Python.
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { Agent, Handled, Step } from "../lab/agent.ts";

type Said =
  | { type: "call"; id?: string; tool: string; args?: unknown }
  | { type: "reply"; text: string; usage?: { tokensIn?: number; tokensOut?: number; cached?: number } };

export interface CommandOptions {
  name?: string;
  /** Seconds to wait for each line before giving up. */
  patience?: number;
}

export function commandAgent(command: string, options: CommandOptions = {}): Agent {
  return {
    name: options.name ?? `command: ${command}`,
    async handle(scene, messages, { briefing, maxMoves = 12, onReply }) {
      // Its own process group, so the shell and everything it started can be stopped together.
      const child = spawn(command, { shell: true, stdio: ["pipe", "pipe", "pipe"], detached: true });
      let errors = "",
        failed: Error | undefined;
      child.stderr.on("data", (d) => (errors = (errors + d).slice(-2000)));
      child.on("error", (e) => (failed = e));
      child.stdin.on("error", () => {});
      const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
      const tell = (line: unknown) => child.stdin.write(`${JSON.stringify(line)}\n`);
      const patience = (options.patience ?? 180) * 1000;

      async function next(): Promise<Said> {
        let timer: NodeJS.Timeout | undefined;
        const late = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`The agent said nothing for ${patience / 1000} seconds`)),
            patience,
          );
        });
        try {
          for (;;) {
            const { value, done } = await Promise.race([lines.next(), late]);
            if (done) throw failed ?? new Error(`The agent stopped without answering. ${errors.trim()}`.trim());
            const text = String(value).trim();
            if (!text) continue;
            let said: Said;
            try {
              said = JSON.parse(text) as Said;
            } catch {
              throw new Error(`The agent wrote a line that is not JSON: ${text.slice(0, 120)}`);
            }
            if (said?.type === "call" && typeof said.tool === "string") return said;
            if (said?.type === "reply" && typeof said.text === "string") return said;
            throw new Error(`The agent wrote a line the lab does not know: ${text.slice(0, 120)}`);
          }
        } finally {
          clearTimeout(timer);
        }
      }

      const steps: Step[] = [],
        spent = { tokensIn: 0, tokensOut: 0, cached: 0 },
        began = performance.now();
      let reply = "",
        first = true;
      const end = (ended: Handled["ended"], why?: string): Handled => ({
        reply,
        steps,
        ...spent,
        seconds: Math.round(performance.now() - began) / 1000,
        ended,
        ...(why && { why }),
      });
      try {
        tell({ type: "start", briefing: briefing.trim(), about: scene.about, tools: scene.tools });
        const all = typeof messages === "string" ? [messages] : messages;
        for await (const message of all) {
          if (!first) steps.push({ said: reply }, { heard: message });
          first = false;
          tell({ type: "message", text: message });
          for (let moves = 1; ; moves++) {
            const said = await next();
            if (said.type === "reply") {
              reply = said.text.trim();
              spent.tokensIn += said.usage?.tokensIn ?? 0;
              spent.tokensOut += said.usage?.tokensOut ?? 0;
              spent.cached += said.usage?.cached ?? 0;
              onReply?.(reply);
              break;
            }
            if (moves >= maxMoves) return end("too_many_moves");
            const result = scene.use(said.tool, said.args ?? {});
            steps.push({ tool: said.tool, args: said.args ?? {}, result });
            tell({ type: "result", id: said.id ?? String(moves), result });
          }
        }
        return end("answered");
      } finally {
        child.stdin.end();
        try {
          process.kill(-child.pid!, "SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
        child.stdout.destroy();
        child.stderr.destroy();
      }
    },
  };
}
