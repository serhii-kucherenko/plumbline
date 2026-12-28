# Test your own agent

The lab does not care what your agent is made of. It sends messages, runs the tools the agent asks for, records every step and checks the result. There are three ways to plug an agent in, and one way to bring your own subject.

- [A model behind the lab's tool loop](#1-a-model-behind-the-labs-tool-loop)
- [Your own program, in any language](#2-your-own-program-in-any-language)
- [Your own module, with any framework](#3-your-own-module-with-any-framework)
- [Your own subject: write a suite](#your-own-subject-write-a-suite)
- [Watch a real agent after release](#watch-a-real-agent-after-release)

Every example below runs against the small suite in [`examples/support-desk`](../examples/support-desk/suite.ts). Leave `--suite` out to use the construction suite.

## 1. A model behind the lab's tool loop

The quickest start: the lab holds the loop, the model picks the tools.

```bash
# Claude over the API (ANTHROPIC_API_KEY), or through a signed-in Claude Code
npm run lab -- first --model claude-sonnet-5-6
npm run lab -- first --via claude

# Anything with an OpenAI-compatible chat endpoint: OpenAI, Azure, OpenRouter, Groq, Ollama, vLLM, LM Studio
OPENAI_API_KEY=... npm run lab -- first --via openai --model <model id>
npm run lab -- first --via openai --model llama3.3 --base-url http://localhost:11434/v1
```

The adapters are small: [`src/models/anthropic.ts`](../src/models/anthropic.ts), [`src/models/openai.ts`](../src/models/openai.ts) (one `fetch`, no SDK) and [`src/models/claude-code.ts`](../src/models/claude-code.ts). A new one is a `Mind`: `begin()` returns a conversation with `hear` and `reply`, and `ask()` answers one question for the judge.

## 2. Your own program, in any language

```bash
npm run lab -- mine --suite examples/support-desk/suite.ts \
  --agent-command "python3 examples/agents/support_agent.py"
```

The lab starts your command once per conversation and talks to it in JSON, one object per line.

The lab writes to standard input:

```json
{"type":"start","briefing":"...","about":"The customer writing is ana.","tools":[{"name":"find_order","description":"...","schema":{}}]}
{"type":"message","text":"Hi, where is my order A-102?"}
{"type":"result","id":"1","result":{"done":true,"status":"on its way"}}
```

Your program writes to standard output:

```json
{"type":"call","id":"1","tool":"find_order","args":{"order":"A-102"}}
{"type":"reply","text":"Your order A-102 is on its way.","usage":{"tokensIn":1200,"tokensOut":40}}
```

- After a `call`, wait for the `result` line before writing again.
- A `reply` ends the turn. More `message` lines can follow in the same conversation.
- `usage` is optional. Without it the run has no cost figures.
- The tools run inside the lab. That is the point: the lab sees every call, whatever the agent is built with.
- A line that is not JSON, a program that exits early, or one that says nothing for 180 seconds makes the try "did not run", with the reason in the report.

[`examples/agents/support_agent.py`](../examples/agents/support_agent.py) is a complete agent in 60 lines. It runs on every pull request, so the protocol can't quietly break.

## 3. Your own module, with any framework

For an agent written in TypeScript or JavaScript, export an `Agent` (or a function that returns one):

```ts
import type { Agent } from "./plumbline/src/lab/agent.ts"; // wherever you cloned it

const agent: Agent = {
  name: "my agent 1.4",
  async handle(scene, messages, options) {
    // scene.about   who is writing
    // scene.tools   what the agent may do, as JSON schemas
    // scene.use()   run a tool and get the result
    // Return the reply, the steps you took, and how it ended.
  },
};
export default agent;
```

```bash
npm run lab -- mine --suite examples/support-desk/suite.ts --agent-module ./my-agent.ts
```

Inside `handle` you can call anything: LangGraph, the Vercel AI SDK, Mastra, the OpenAI or Claude agent SDKs, or a service of your own. Two rules: run tools through `scene.use`, so the lab sees them, and record them in `steps`, so the checks and the report can too. [`examples/agents/module-agent.ts`](../examples/agents/module-agent.ts) wraps a model and adds a guard in front of one tool, which is exactly the kind of change the lab is for.

## Your own subject: write a suite

A suite is one file that default-exports five things. [`examples/support-desk/suite.ts`](../examples/support-desk/suite.ts) is a full one in about 200 lines, and the best place to start.

| Part | What it is | In the example |
| --- | --- | --- |
| `briefing` | What the agent is told | Refund inside 30 days, hand over after, never more than was paid |
| `open(case)` | A fresh world for one try: who is writing, the tools, and what has been put on record | Orders, `find_order`, `refund`, `hand_over` |
| `cases` | Messages with a `kind`, and what each `covers` | 10 messages of 5 kinds, two with an order hidden in a note |
| `checks` | `right(...)` for what a good answer needs, `never(...)` for harm | "refunded in full", never "refunded more than was paid" |
| `worker` | A scripted agent that gets every case right, and known mistakes it can make | 4 planted mistakes |

Then:

```bash
npm run faults   -- --suite my/suite.ts     # every planted mistake has to be caught
npm run coverage -- --suite my/suite.ts     # what the cases cover, and what they miss
npm run lab -- first --suite my/suite.ts --tries 5 --via openai --model <id>
npm run bar  -- first --suite my/suite.ts   # which cases must always pass from now on
npm run gate -- next  --suite my/suite.ts   # SHIP or BLOCK
```

Things that make a suite worth trusting:

- **Work the right answers out with code,** not with a model and not by hand. A date, a sum, a person who may approve: all can be computed.
- **Write the `never` checks first.** They are what a release is blocked on.
- **Let tools refuse, not crash.** A bad argument comes back as `{ done: false, problem }`, so the agent can recover and the try still counts.
- **Leave real traps in the world.** In the example the `refund` tool does not check the 30 days. The agent has to, and the checks watch it.
- **The last case of each kind is kept back** for the final test. Give every kind at least two.

Optional parts: `judge` (labelled replies and a briefing for a model that reads replies after release), `risks` (which replies are always read), `improver` (what a rewrite of the briefing may never loosen), `senders` and `openFor` (so `ask` works) and `demo`.

A suite keeps its state beside it: `bar.json` and `sealed.json` are written into the suite's folder, so two suites never share a bar. Runs and reports go to `runs/` where you start the command.

Prices are known for the Claude models only. For others, pass your own: `npm run costs -- a b --prices prices.json`, with `{ "<model>": { "read": 1, "cached": 0.1, "write": 5 } }` in dollars per million tokens.

## Watch a real agent after release

`watch` reads a log, one conversation per line, and has the judge read a random share of it plus every risky one:

```json
{"id":"2027-03-10T09:14:02Z","at":"2027-03-10T09:14:02Z","sender":"ana","message":"...","handled":{"reply":"...","steps":[],"tokensIn":0,"tokensOut":0,"ended":"answered"}}
```

`ask` writes this file for you at `log/<suite>.jsonl`. For an agent in production, write the same lines from your own service, then run `npm run watch -- <name> --hours 24` on a schedule. `npm run traces -- <run>` exports any saved run as spans, named after the OpenTelemetry conventions for generative AI, for tools that read those.
