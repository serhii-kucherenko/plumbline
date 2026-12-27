# Changelog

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
