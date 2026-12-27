# Contributing

Thanks for reading the code. A few things to know first.

**Licence.** All rights reserved: you may read the code, and need written permission to use it. See [LICENSE.md](LICENSE.md). Because of that, pull requests are only taken by agreement. Open an issue first.

**Issues are welcome,** most of all these:

- A check that marks a good answer wrong, or lets a bad one through. Include the answer.
- A construction contract detail that is wrong or too simple to be useful.
- A result you could not reproduce.

## Working on it

Needs Node 22.18 or newer. There is no build step.

```bash
npm install
npm run check          # types
npm run format:check   # Prettier
npm test               # 76 tests
npm run faults         # the lab must catch all 18 planted mistakes
```

Rules the project keeps:

- **Right answers come from code, never from a model.** A new case gets its expected date or amount from `src/contract/rules.ts`.
- **A new check needs a planted mistake** in `src/lab/worker.ts` that only it catches, so the lab stays tested.
- **A change to the agent** (briefing, tools, rules) is judged by a run with a real model against the run before it, not by reading it.
- **Final cases are used once.** Never tune anything while looking at them.
- **Results are never edited by hand.** `docs/results.md` quotes the saved runs in `docs/runs/`, and the pictures are drawn from them.
