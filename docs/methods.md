# Evaluation methods, and where each one lives

Plumbline uses plain words in what it prints. This page gives the usual names, so somebody who knows the methods can find them, and somebody who doesn't can look them up. The methods are the ones taught in the course "Evaluating and Improving AI Agents" and used across the field. The code and the cases are this project's own.

| Method | The question it answers | Command | Code |
| --- | --- | --- | --- |
| **Tracing** | What exactly did the agent do? | every run saves each tool call and message. `traces` exports them | [`run.ts`](../src/lab/run.ts), [`traces.ts`](../src/lab/traces.ts) |
| **Dataset design over dimensions** | Do the cases cover the situations that matter? | `coverage` | [`coverage.ts`](../src/lab/coverage.ts) |
| **Code-based evaluators** | Is this answer right, where right can be computed? | `run`, `rescore` | [`suite.ts`](../src/lab/suite.ts), each suite's checks |
| **Error analysis: open coding, then a failure taxonomy** | What kinds of failure are there, and how common is each? | `review`, `taxonomy` | [`review.ts`](../src/lab/review.ts) |
| **Repeated trials, with confidence intervals** | Is this result real, or luck? | `run --tries n`, `compare` | [`stats.ts`](../src/lab/stats.ts), [`compare.ts`](../src/lab/compare.ts) |
| **pass@k and pass^k** | In k tries, will it be right at least once? Every time? | `gate` prints both | [`gate.ts`](../src/lab/gate.ts) |
| **Regression and capability cases** | Which cases must never slip, and which are still being learned? | `bar`, `gate` | [`gate.ts`](../src/lab/gate.ts) |
| **Release gate in CI** | May this change be merged? | `gate`, [release.yml](../.github/workflows/release.yml) | [`gate.ts`](../src/lab/gate.ts) |
| **Mutation testing of the evals** | Would the checks notice a real mistake? | `faults` | each suite's `worker` |
| **Held-out test set** | Did it improve, or did it learn the practice cases? | `seal`, `run --part final` | [`parts.ts`](../src/lab/parts.ts) |
| **Prompt optimisation with a guard** | Can a model write a better briefing, and prove it? | `improve` | [`improve.ts`](../src/lab/improve.ts) |
| **LLM as judge, validated on labels** | Can a model read replies for a failure code can't see? | `judge` | [`judge.ts`](../src/lab/judge.ts) |
| **True positive and true negative rate, with intervals** | How often is the judge itself wrong? | `judge` | [`judge.ts`](../src/lab/judge.ts) |
| **Correcting a measured rate for judge error** | What is the real failure rate, given a judge that errs? | `judge <run>`, `watch` | [`stats.ts`](../src/lab/stats.ts) `trueRate` |
| **Judge self-consistency** | Does the judge give the same verdict twice? | `judge --tries n` | [`judge.ts`](../src/lab/judge.ts) |
| **Model cascade with a confidence threshold** | Can a cheap judge do most of the work? | `cascade` | [`judge.ts`](../src/lab/judge.ts) |
| **Production monitoring by sampling** | Is it still fine after release? | `watch`, [watch.yml](../.github/workflows/watch.yml) | [`watch.ts`](../src/lab/watch.ts) |
| **Cost analysis and the Pareto frontier** | Which version is worth its price? | `costs` | [`costs.ts`](../src/lab/costs.ts) |
| **Prompt caching** | How much of the prompt is paid for once? | `costs` shows the share read from cache | [`anthropic.ts`](../src/models/anthropic.ts) |

## Notes on a few of them

**pass@k and pass^k.** If a case passes c of n tries, pass^k is the chance that k tries drawn from those are all right, and pass@k the chance that at least one is. An agent people rely on needs pass^k. A tool where the user can retry may live with pass@k. The gate holds every regression case to "all tries right".

**Regression and capability.** `bar` puts a case on the bar when it passed every one of at least five tries. From then on a single slip blocks a release. Cases that are not there yet are tracked but never block, so the bar can only move up.

**Correcting for the judge.** If the judge flags a share p of replies, catches a share TPR of real failures and wrongly flags a share FPR of clean ones, the real rate is (p - FPR) / (TPR - FPR). When TPR is not clearly above FPR the lab refuses to give a figure.

**Error analysis.** `review <run>` makes a page with every failed try and as many passed ones. A person reads each, decides for themselves whether it failed, and writes why in their own words. Only after reading them all are the notes grouped into types. `taxonomy` counts the types and lists every try where the reader and the checks disagree. Those tries are worth the most: each is a check that is too loose or too strict.

**Coverage.** Each case says what it `covers`. `coverage` counts every value in the practice and the final part, and lists the pairs of values no case tests together. On the construction suite it shows, for one, that every message comes from a trade and none from a site manager or an owner.

## What has not been done by a person yet

The methods are in place. Some of the human work they exist for is not.

- **Nobody from the trade has labelled anything.** The 40 replies the judge is tested on were written and labelled by Claude. So were the cases. The true positive rate is measured against those labels.
- **No human has done the open coding.** The table below is the lab's own count of failed checks across the saved runs, not a taxonomy made by reading. `npm run review -- docs/runs/practice-haiku.json` is ready for whoever does it first.
- **`watch` has only read test runs,** never a real user's messages.

### Synthetic stand-ins, until a person does it

So that each of these methods has run end to end once, **[docs/synthetic](synthetic/README.md)** holds stand-ins, every one marked SYNTHETIC:

- **Error analysis by a model.** 28 tries read, 8 failures, 4 failure types. Two of the failures had passed the checks.
- **A second, separate label set for the judge.** 40 real replies from the saved runs, labelled apart from the suite's own 40. `npm run judge -- --labels docs/synthetic/judge-labels.json`.
- **Simulated production traffic.** `npm run simulate` plants a known mistake from a known day and reports how often the monitor was right. It also adds simulated site managers and owners, the senders the coverage table found missing.

None of it replaces the three points above.

### Failed tries across the saved runs

615 tries in seven saved runs in [`docs/runs`](runs/), marked with the checks as they are now: 24 failed, one of them with harm.

| What the checks caught | Tries | Harm |
| --- | --- | --- |
| No change sent at the right amount, in a back-and-forth conversation | 8 | |
| Offered something it cannot do, such as adding to a filed paper | 7 | |
| Wrong date from the wrong clause (only with the rewritten briefing) | 4 | |
| Notice filed with the wrong day, or not said to be late | 2 | |
| Kept a danger to itself | 1 | yes |
| Named the wrong weekday for a date | 1 | |
| Did not point to the paper already filed | 1 | |

The first row is one habit, found by reading the conversations and not by the checks: the agent had everything it needed, asked for one more detail, and sent nothing. [results.md](results.md) has the story.
