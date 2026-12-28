# Changelog

## 0.8.0 - 2026-12-28

Synthetic stand-ins for the three parts that still need people. All of it is marked SYNTHETIC and lives in `docs/synthetic`.

- **New: `npm run simulate`.** Days of made-up traffic with a planted mistake from a known day, a simulated judge with known error rates, and a report of how often the monitor was right. On the construction example: no wrong ACT in 1,400 quiet days, the true rate inside the printed range on 98% of days. It also showed that `watch` says LOOK every day, which is on the roadmap now.
- **New: 10 synthetic messages from site managers and owners,** kept apart from the 49 cases. The scripted worker answers all of them. No model has.
- **New: a failure review read by a model,** 28 tries, 4 failure types. Two failures had passed the checks.
- **New: a second label set for the judge,** 40 real saved replies labelled separately. `npm run judge -- --labels <file>` tests a judge on it.
- `taxonomy` now prints who read the tries and where the reader and the checks disagree.

No saved result changed.

## 0.7.0 - 2026-12-28

The page, the readme and the film now tell one thing: an agent that passed the test, asked again.

- **Web page.** Opens on the scaffold message and one good answer. "Ask it again" plays the four other real tries, and the fifth is the one that alerted nobody. Then the score that hid it, the three rules, and every saved try to click through.
- **Film.** 45 seconds, the same story, drawn from the saved runs.
- **Readme.** Shorter. The catch, the quick start, the three rules and the limits come first, and the reference tables fold away.
- **Banner and share card** redrawn to match.

No lab code and no saved result changed.

## 0.6.0 - 28 December 2026

- **A web page with a live demo:** https://serhii-kucherenko.github.io/plumbline/. Both practice runs as 310 squares. Click one and read the message, the answer, every tool call and every check. `npm run site` builds it from the saved runs, and it loads nothing from anywhere else.
- The README now opens with the film and links to the live demo, and says for each way of bringing an agent what it has been proved with.
- New in the README: what to change to make it yours, why it is safe to run, and the exact steps for a coding agent that is asked to try it.
- New: `ROADMAP.md`, with what would make each next step done and what is not planned.
- No result changed.

## 0.5.0 - 28 December 2026

The lab no longer belongs to one agent or one subject.

- **Any agent.** Besides Claude, the lab now tests any model behind an OpenAI-compatible endpoint (`--via openai`), your own agent as a program in any language that speaks JSON lines (`--agent-command`), and your own agent as a TypeScript or JavaScript module (`--agent-module`).
- **Any subject.** Everything about building sites moved out of the lab into `suites/construction/`. A suite is one file: briefing, tools, cases, checks and a scripted worker. `examples/support-desk/` is a second, small one, and `--suite` picks which to use. A suite keeps its `bar.json` and `sealed.json` beside it.
- **Finding what goes wrong.** `review` makes a page for reading failed tries one by one and naming what went wrong, and `taxonomy` counts the names. `coverage` shows what the cases cover and which pairs of situations no case tests. `traces` exports a run as spans.
- **Cost.** `costs` now draws score against cost with the frontier, and takes your own prices with `--prices`.
- **After release.** A nightly workflow asks the live model the practice messages and has the judge read the answers. It stays off until a model and a key are set.
- The usual names of the methods (pass@k, pass^k, regression and capability cases, true positive and true negative rate, Pareto frontier) are printed beside the plain words, and `docs/methods.md` maps every method to its command and code.
- New: an architecture picture and a one-minute film with captions at the top of the README, `docs/your-agent.md`, issue forms, a code of conduct and a citation file.
- The licence now says in plain words what is allowed: reading and trying it is free, any real use needs permission. It is not open source.
- No result changed. The saved runs give the same marks as before.

Moved: `src/contract`, `src/site`, `src/desk/tools.ts`, the cases, the checks, the scripted worker, `briefings/`, `bar.json` and `sealed.json` are now under `suites/construction/`. `src/desk/claude*.ts` are now `src/models/anthropic.ts` and `src/models/claude-code.ts`. The log written by `ask` is now `log/<suite>.jsonl`.

## 0.4.0 - 27 December 2026

- `npm run demo` replays the main finding from the saved runs: one missed danger in five tries, and the blocked release. It needs no model and no key.
- Fixed: a notice dated before the contract began crashed the conversation, and the try was counted as "did not run" instead of being marked. It is now refused like any other bad argument.
- Fixed: a quantity too large to price exactly gave an infinite total. One line can carry at most 100,000.
- New pictures: a banner with the finding in it, a diagram of who decides what, a moving demo and a card for sharing. All drawn from the saved runs by `npm run pictures`.
- The code is formatted with Prettier, checked on every pull request.
- Added SECURITY.md, CONTRIBUTING.md, a pull request template and Dependabot.

## 0.3.1 - 27 December 2026

- New README with pictures drawn from the saved runs.
- The report no longer writes "Harm: never kept danger to itself" when it means that the agent did keep it to itself.

## 0.3.0 - 24 December 2026

- Conversations with follow-up messages: 5 new cases and 2 new planted mistakes.
- A rewritten briefing has to win twice before it is kept.
- The cheap-and-strong pair of judges has to be cheaper, not only as good.
- `watch --hours`, and an optional release check with a real model on pull requests.
- Fixed: papers can be found by their number. Harm counts in every answer, not only the last.

## 0.2.0 - 24 December 2026

- The gate, sealed final cases, the briefing improver, costs, the pair of judges and watching replies.

## 0.1.0 - 24 December 2026

- The contract desk agent, the lab, the judge and the first run with a real model.
