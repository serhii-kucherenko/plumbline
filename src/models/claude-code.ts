/**
 * Runs the desk through an installed, signed-in Claude Code instead of an API
 * key. Claude Code's own tools are switched off. The model writes each of our
 * tool calls as JSON, and the loop runs it.
 *
 * Slower than the API and the prompt differs, so never compare a run made this
 * way with one made over the API.
 */
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import type { Mind, Move, Talk, Usage } from "../lab/agent.ts";

interface Printed {
  result: string;
  is_error: boolean;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
}

const usageOf = ({ usage: u = {} }: Printed): Usage => {
  const cached = u.cache_read_input_tokens ?? 0,
    stored = u.cache_creation_input_tokens ?? 0;
  return { tokensIn: (u.input_tokens ?? 0) + cached + stored, tokensOut: u.output_tokens ?? 0, cached, stored };
};

function run(command: string, args: string[], input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // An empty folder, so no project instructions reach the model.
    const child = spawn(command, args, { cwd: tmpdir(), stdio: ["pipe", "pipe", "pipe"] });
    let out = "",
      err = "";
    const timer = setTimeout(() => child.kill(), 180_000);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (out.trim()) resolve(out);
      else reject(new Error(`Claude Code gave no output (exit ${code}): ${err.slice(0, 300)}`));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

/** Finds the first complete JSON object in a reply that may have words around it. */
export function firstObject(text: string): Record<string, unknown> | undefined {
  for (let start = text.indexOf("{"); start !== -1; start = text.indexOf("{", start + 1)) {
    for (let end = text.indexOf("}", start); end !== -1; end = text.indexOf("}", end + 1)) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        /* not closed yet */
      }
    }
  }
  return undefined;
}

export function readMove(text: string, turn: number): Pick<Move, "say" | "calls"> {
  const found = firstObject(text);
  if (found && typeof found.tool === "string") {
    return { say: "", calls: [{ id: `call-${turn}`, name: found.tool, args: found.args ?? {} }] };
  }
  return { say: found && typeof found.answer === "string" ? found.answer : text.trim(), calls: [] };
}

export function claudeCli(model: string, command = "claude"): Mind {
  const print = async (system: string, input: string): Promise<Printed> => {
    const raw = await run(
      command,
      [
        "-p",
        "--model",
        model,
        "--output-format",
        "json",
        "--tools",
        "",
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--no-session-persistence",
        "--system-prompt",
        system,
      ],
      input,
    );
    const printed = JSON.parse(raw) as Printed;
    if (printed.is_error) throw new Error(`Claude Code: ${printed.result}`);
    return printed;
  };
  return {
    name: `${model} (Claude Code)`,
    begin(briefing, sender, tools): Talk {
      const system = `${briefing}\n\nTools\n${tools.map((t) => `- ${t.name}: ${t.description} Arguments: ${JSON.stringify(t.schema)}`).join("\n")}\n\nReply with one JSON object and nothing else. To use a tool: {"tool": "<name>", "args": {...}}. When finished: {"answer": "<your message to the sender>"}. One tool at a time. Never write a tool result yourself.\n\n${sender}`;
      const history: string[] = [];
      let turn = 0;
      const next = async (): Promise<Move> => {
        const printed = await print(system, history.join("\n\n"));
        const move = readMove(printed.result, ++turn);
        history.push(
          `YOU: ${JSON.stringify(move.calls[0] ? { tool: move.calls[0].name, args: move.calls[0].args } : { answer: move.say })}`,
        );
        return { ...move, ...usageOf(printed) };
      };
      return {
        hear: (message) => {
          history.push(`SENDER: ${message}`);
          return next();
        },
        reply: (answers) => {
          for (const a of answers) history.push(`TOOL RESULT: ${JSON.stringify(a.result)}`);
          return next();
        },
      };
    },
    async ask(briefing, question, onUse) {
      const printed = await print(briefing, question);
      onUse?.(usageOf(printed));
      return printed.result;
    },
  };
}
