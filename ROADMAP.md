# Roadmap

What comes next, in order, and what would have to be true to call each one done. Nothing here has a date.

## Now

| What | Done when |
| --- | --- |
| **Stop the agent asking for details it doesn't need.** In back-and-forth conversations it asks for one detail too many and then sends nothing | A new briefing passes the gate, and holds on new sealed cases it never saw. The old sealed cases are used up |
| **A failure review done by hand.** `npm run review` makes the page. No person has read the failed tries yet. A model has, as a synthetic stand-in in `docs/synthetic` | Labels from a person are in the repository, and `npm run taxonomy` counts them |
| **A first run with a live model from another provider.** The OpenAI-compatible way in is tested against a stand-in only | One saved run in `docs/runs/`, and the limits in the readme changed to match |

## Next

| What | Done when |
| --- | --- |
| **Someone from the trade checks it.** Claude wrote the messages and labelled the replies the judge is tested on | A contracts manager has labelled real replies, and the judge's true positive and true negative rates are measured on those |
| **Cases from people other than trades.** `npm run coverage` shows every message comes from a trade. Ten synthetic messages from site managers and owners exist, answered only by the scripted worker | A real model has been run on them, and they have traps of their own |
| **A calmer alarm.** Simulated days show `watch` says LOOK every day, and rarely reaches ACT when it reads 40 replies a day | LOOK only when the rate may have crossed the line, and a way to add days together |
| **The release check on pull requests, switched on.** The workflow exists and stays off, because it costs money | The repository has a model and a key, and one pull request has been blocked or passed by it |
| **A second full suite.** The support desk suite is small on purpose | A suite with its own sealed cases and its own results page |

## Later

- An agent built with a real framework, tested through `--agent-module`, as a worked example.
- Longer conversations, where the sender's lines are not fixed in advance.
- A run over the Anthropic API, next to the runs through Claude Code.

## Not planned

- A hosted version or a dashboard. The lab is files and commands on purpose.
- A leaderboard of models. The point is whether one change to one agent is safe, not who is best.

Something missing? [Open an issue](https://github.com/serhii-kucherenko/plumbline/issues).
