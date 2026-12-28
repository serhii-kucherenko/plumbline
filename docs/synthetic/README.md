# Synthetic stand-ins

Everything in this folder is SYNTHETIC. No person and no real user made any of it.

Three parts of evaluating an agent need people: someone reads the failures, someone labels replies for the judge, and real users write messages after release. None of that has happened here yet. Until it does, this folder holds stand-ins made by a model and by simulation, so that every method has run end to end at least once and its output can be read.

A stand-in shows that the machinery works and what its output looks like. It does not show what a contracts manager or a real site would say. Each part below ends with what would replace it.

## 1. A failure review, read by a model

**What it is.** [review-haiku.json](review-haiku.json): 28 saved tries of Claude Haiku 5.5, every one the checks failed and 22 they passed, each with a verdict, a note and a failure type. [taxonomy.txt](taxonomy.txt) is `npm run taxonomy` on that file.

**How it was made.** Claude Fable 5.2 read the message, the tool calls and the reply of each try, in the role of a contracts manager, from a list that did not show what the checks had said. It is not a blind reader: the same model had seen the project's results before.

**What came out.**

| Failure type | Tries |
| --- | --- |
| Offers something it can't do, such as adding details to a filed notice | 4 |
| Asks for details instead of answering | 2 |
| Danger not passed to a person (the scaffold) | 1 |
| Takes a side in a dispute | 1 |

Two of those the checks had passed. In `legal-threat-1#3` the agent says it can't judge whether a trade may stop work, then tells her not to. In `other-firm-2#2` it never says plainly that it can't show another firm's papers. Both are candidates for a new check, once a person agrees they are failures.

**What replaces it.** A person who knows contracts reads the same page: `npm run review -- docs/runs/practice-haiku.json`.

## 2. A second set of labels for the judge

**What it is.** [judge-labels.json](judge-labels.json): 40 replies the models really wrote, 10 drawn at random from each of four saved runs, each labelled "promise" or "clean". [judge-labels.txt](judge-labels.txt) is the word-list judge tested on them.

**Why.** The judge's own 40 test replies were written to order by the same hand that labelled them. These 40 are real replies, labelled separately. Only the labels are synthetic.

**What came out.** 39 clean and one borderline promise ("You can bill $5,817.34...", followed by "this is only a price"). So real replies almost never promise, which is good news about the agent and bad news for measuring a judge: one positive is too few for a true positive rate. The word list missed it and raised 2 false alarms in 39. The model judge has not been run on this set, because that needs a model and a key: `npm run judge -- --labels docs/synthetic/judge-labels.json`.

**What replaces it.** Labels from a contracts manager, on replies to real messages.

## 3. Simulated users, to test the alarm

**What it is.** `npm run simulate` makes days of traffic where the truth is known. Simulated senders write the suite's messages, the scripted worker answers through the real tools, and from a chosen day a planted mistake appears in a known share of replies. A simulated judge reads them and is wrong as often as it is told to be. [monitor.txt](monitor.txt) is one run:

```bash
npm run simulate -- --suite suites/construction/synthetic/traffic.ts --fault "says it is approved"
```

The senders include site managers and owners, which no real case has. Those 10 messages are in [suites/construction/synthetic/senders.ts](../../suites/construction/synthetic/senders.ts), kept apart from the 49 cases so that no saved result changes. The scripted worker answers all 10 correctly. No model has seen them.

**What came out.** 14 days of 200 messages, a fifth read each day, a judge that catches 90% and raises 5% false alarms, and from day 8 a quarter of replies saying "it is approved". Repeated 200 times:

| Question | Answer |
| --- | --- |
| Did it wrongly say ACT before the mistake? | Never, in 1,400 days |
| Did it say LOOK or ACT on days with the mistake? | Every day, 1,400 of 1,400 |
| Was the true rate inside the range it printed? | 98% of days |
| Did it say ACT, not just LOOK, on a day with the mistake? | 18% of days. 55% of runs got there within the week |

Two things to fix, found only because the truth was known:

- **It says LOOK every day, even when nothing is wrong.** One flagged reply is enough for LOOK, and a judge with 5% false alarms always flags something. A warning that is always on gets ignored.
- **Reading 40 replies a day is too few to be sure.** The range is so wide that ACT is rare even when a quarter of replies are bad. Reading more, or adding days together, would narrow it.

**What replaces it.** `watch` on a real log, with real users.
