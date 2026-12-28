# Contributing

Thanks for reading the code. A few things to know first.

**Licence.** Plumbline is public to read and to try, and it is not open source. Using it for real needs written permission: see [LICENSE.md](LICENSE.md). Because of that, pull requests are only taken by agreement. Open an issue first. If a pull request is agreed and merged, you keep the copyright in what you wrote and give the author the right to use and license it as part of Plumbline.

**Issues are welcome,** most of all these:

- A check that marks a good answer wrong, or lets a bad one through. Include the answer.
- An agent or a model the lab could not run. Include the command and what it printed.
- A construction contract detail that is wrong or too simple to be useful.
- A result you could not reproduce.

Please keep to the [code of conduct](CODE_OF_CONDUCT.md). Security problems go through [SECURITY.md](SECURITY.md), not through an issue.

## Working on it

Needs Node 22.18 or newer. There is no build step.

```bash
npm install
npm run check          # types
npm run format:check   # Prettier
npm test               # 87 tests
npm run faults         # the lab must catch all 18 planted mistakes
```

Where things are:

- `src/lab/` is the lab. It must never import from a suite: it knows messages, tool calls and answers, and nothing about any subject.
- `src/models/` and `src/agents/` are the ways to plug an agent in.
- `suites/construction/` is the full example. `examples/support-desk/` is the smallest suite that works.

Rules the project keeps:

- **Right answers come from code, never from a model.** A new construction case gets its expected date or amount from `suites/construction/contract/rules.ts`.
- **A new check needs a planted mistake** in the suite's scripted worker that only it catches, so the lab stays tested.
- **A change to an agent** (briefing, tools, rules) is judged by a run with a real model against the run before it, not by reading it.
- **Final cases are used once.** Never tune anything while looking at them.
- **Results are never edited by hand.** `docs/results.md` quotes the saved runs in `docs/runs/`, and the pictures are drawn from them.
- **Plain words in what the lab prints,** with the usual name of a method beside it where there is one. [docs/methods.md](docs/methods.md) is the map.
