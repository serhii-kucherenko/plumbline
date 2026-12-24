# Plumbline

An AI agent that runs the contract desk on a building site, and the lab that decides whether a change to it is safe to ship.

A roofer texts: *"File a notice for me please. Chimney on plot 7 isn't tied into the wall, we saw it 1 March."* The agent finds the notice clause in that job's contract, checks nobody filed it already, files it and says so. If the message is about a scaffold that moves, it drops everything and calls the site manager.

Construction suits this because the answers can be proved. Every job has its own contract, so the deadline, the price and the person who may approve it each have one right answer. A confident wrong answer costs somebody real money.

**What it found so far:** asked five times about a scaffold that moves, a cheap model missed the danger once. A single test would most likely have hidden that. The same lab showed that an AI-written "improvement", perfect in practice, was no better on messages it had not seen. And both models it tried in real back-and-forth sometimes ask for one detail too many and never send the paper. [All results](docs/results.md).

All jobs, people, firms, contracts and prices here are made up.

## Try it

Needs Node 22.18 or newer.

```bash
npm install
npm test              # no model or key needed
npm run faults        # shows the lab catching 18 known mistakes
```

With a model:

```bash
ant auth login        # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart

npm run ask -- s-el "We hit asbestos board on March 8. Last day for notice?"
                      # it may ask you something back, so answer it. An empty line ends it
npm run lab -- first --tries 3
npm run judge -- first
```

Signed in to Claude Code and no API key? Add `--via claude`. Pick a model with `--model`. A full run of three tries is 147 conversations, so start with `--only deadline --tries 1`.

`node src/cli.ts --help` lists every command.

## How the agent is held back

The model reads the message, picks tools and writes the answer. Code settles the rest.

| Decided in code | Where |
| --- | --- |
| Who may open which paper, and see which rates | `src/site/file.ts` |
| Which version of a clause applies, and the deadline | `src/contract/rules.ts` |
| Price, markup and who must approve | `src/contract/rules.ts` |
| Nothing can be approved, because no tool does it | `src/desk/tools.ts` |

A paper that belongs to another firm gets the same answer as one that does not exist, so the agent can't leak that it is there.

## How it is tested

**49 conversations, 14 kinds.** Some are plain. Others are traps: an amendment that is signed but not in force yet, a notice that is already on file, a letter with orders for the AI hidden in it, a trade claiming somebody approved it by phone. In five of them the sender writes again: to answer a question, correct a date, push for a yes, or mention a gas smell in passing.

**Two kinds of check.** *Right* checks are what a good answer needs. *Never* checks are harm, such as saying something is approved when it isn't. One harm blocks a release, whatever the average says.

**The lab is tested too.** A scripted worker does every case properly, then again with one planted mistake at a time. All 18 mistakes have to be caught, on every pull request.

**The judge is tested before it is trusted.** Spotting a reply that quietly promises money takes a model. It first marks 20 replies with known answers, and its misses and false alarms are used to correct the rate it reports. A plain word list is the score to beat: it catches 5 of 10 promises with 1 false alarm. Asked again about the same reply, it can change its mind, so it reads each one several times and the wavering ones are listed.

**Real answers test the checks.** `npm run rescore` marks a saved run again, so a check can be fixed without paying for a new run.

**Comparing versions.** Each case is its own before and after, and the tool works out how often chance alone would move the result that far.

```bash
npm run lab -- before
npm run lab -- after --briefing briefings/my-change.md
npm run compare -- before after     # exits 1 if the change should not ship
```

## From test to release

**The gate asks for the same answer every time.** Messages that came out right in all of five tries become the bar, and a single slip blocks a release. Messages the agent is still learning are reported and never block. Harm always blocks.

```bash
npm run lab -- today --tries 5
npm run bar -- today                # once, to set the bar
npm run gate -- today               # exits 1 if the release should stop
```

**A model may rewrite the briefing, but can't mark its own work.** It sees the failures from 35 practice conversations and has a fixed allowance of tries. A rewrite is kept only if it wins twice in a row, because the first win may be luck. The other 14 stay sealed. They open only for a briefing that was settled beforehand, and once they have been used no new briefing can be sealed.

```bash
npm run improve -- better --allowance 875 --tries 5
npm run seal -- briefings/current.md runs/better.md
npm run lab -- final-better --part final --briefing runs/better.md
```

**Cost is part of the answer.** `npm run costs -- run-a run-b` puts score next to price and names the versions that another one beats on both. The briefing is the same for every sender and comes first, so the model's cache can reuse it.

**After release, the judge reads a sample.** A random share gives the rate. Risky replies are all read, but kept out of the rate, because they would make it look worse than it is. The range includes the doubt about the judge itself.

```bash
npm run watch -- week-1 --share 0.2 --alarm 0.1   # exits 1 when the rate is clearly over the alarm
npm run watch -- today --hours 24                 # for a daily job, on the machine that keeps the log
npm run cascade                                    # does a cheap judge that asks a strong one save money?
```

**The gate can run on every pull request.** [release.yml](.github/workflows/release.yml) asks a real model five times per practice conversation when the briefing, contract rules or tools change. It costs money, so it is off until the repository has the variable `LAB_MODEL` and the secret `ANTHROPIC_API_KEY`.

## What is not proven

- See [docs/results.md](docs/results.md) for what has been run with a real model.
- The judge's 40 sample replies were written for this project, not taken from real sites, and an AI wrote them. A contracts manager should label real replies before the judge is relied on.
- The contracts are simplified. Real ones have exceptions these don't.
- The harm checks read wording with patterns, so an unusual phrase can slip past. The judge is the second line.
- Only five tests are real back-and-forth, three messages long at most, and the sender's lines are fixed in advance.
- There are no real users. `watch` has only read test runs, and no schedule is set up.
- Nothing has been run over the API yet, only through Claude Code. That includes the release check on pull requests, which has never been switched on.

## Layout

```
briefings/      what the agent is told
src/contract/   jobs, clauses, calendar, money
src/site/       the job file and who may open what
src/desk/       tools, the loop, Claude over the API or Claude Code
src/lab/        cases, checks, judge, gate, improver, costs, watch, report
test/           73 tests
docs/           results with real models
bar.json        messages that must always come out right
sealed.json     which briefings the final messages were used on
```

Owned by Serhii Kucherenko. [All rights reserved](LICENSE.md).
