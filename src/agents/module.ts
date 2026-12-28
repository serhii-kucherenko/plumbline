/**
 * Tests an agent written in TypeScript or JavaScript: a file whose default
 * export is an `Agent`, or a function that returns one. Use this to wrap an
 * agent built with any framework (LangGraph, the Vercel AI SDK, Mastra, the
 * OpenAI or Claude agent SDKs): call it inside `handle`, run its tool calls
 * through `scene.use`, and return what it said.
 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Agent } from "../lab/agent.ts";

export async function moduleAgent(path: string): Promise<Agent> {
  const loaded = ((await import(pathToFileURL(resolve(path)).href)) as { default?: unknown }).default;
  const agent = typeof loaded === "function" ? await (loaded as () => unknown)() : loaded;
  if (!agent || typeof (agent as Agent).handle !== "function" || typeof (agent as Agent).name !== "string")
    throw new Error(`${path} must export an agent by default: { name, handle(scene, messages, options) }`);
  return agent as Agent;
}
