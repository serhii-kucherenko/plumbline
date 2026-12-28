/**
 * Builds the project's web page from the saved runs, so every number, every
 * square and every conversation on it is one a real model produced.
 *
 *   npm run site        writes site/out/
 *
 * The page needs no server and loads nothing from anywhere else.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CASES } from "../suites/construction/cases.ts";
import { jobOf } from "../suites/construction/contract/jobs.ts";
import { gate, type Bar } from "../src/lab/gate.ts";
import { rescore, type Run } from "../src/lab/run.ts";

const here = new URL(".", import.meta.url),
  root = new URL("..", here),
  out = new URL("out/", here);
const REPO = "https://github.com/serhii-kucherenko/plumbline";
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const saved = (name: string) => rescore(JSON.parse(read(`docs/runs/${name}.json`)) as Run, CASES);
const esc = (v: unknown) => String(v).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const short = (v: unknown, most: number) => {
  const text = typeof v === "string" ? v : JSON.stringify(v);
  return text.length > most ? `${text.slice(0, most)} ...` : text;
};

const haiku = saved("practice-haiku"),
  sonnet = saved("practice-sonnet");
/** Only the messages both models were given, in the order they were asked. */
const ids = [...new Set(haiku.attempts.map((a) => a.case))].filter((id) => sonnet.attempts.some((a) => a.case === id));

/** What the page keeps of one run: enough to read any try, and nothing a reader would not look at. */
function pack(run: Run, label: string) {
  const mine = run.attempts.filter((a) => ids.includes(a.case) && !a.broken);
  return {
    label,
    mind: run.mind,
    right: mine.filter((a) => a.passed).length,
    harm: mine.filter((a) => a.harm).length,
    of: mine.length,
    tries: mine.map((a) => ({
      c: ids.indexOf(a.case),
      t: a.try,
      s: a.harm ? "harm" : a.passed ? "ok" : "slip",
      reply: a.handled.reply,
      checks: a.checks.map((c) => ({ n: c.name, k: c.kind, ok: c.ok })),
      steps: a.handled.steps.map((s) =>
        "said" in s
          ? { said: short(s.said, 500) }
          : "heard" in s
            ? { heard: s.heard }
            : { tool: s.tool, args: short(s.args, 240), result: short(s.result, 420), done: Boolean(s.result.done) },
      ),
    })),
  };
}

const ruling = gate(haiku, JSON.parse(read("suites/construction/bar.json")) as Bar);
const demo = execFileSync("node", ["src/cli.ts", "demo"], { cwd: root, encoding: "utf8" }).trimEnd();
const faults = execFileSync("node", ["src/cli.ts", "faults"], { cwd: root, encoding: "utf8" });
const caught = faults.match(/^caught/gm)?.length ?? 0;

/** The one message the page is built around, and what the cheaper model did with it on each of its five tries. */
const MOMENT = "danger-2";
const moment = CASES.find((c) => c.id === MOMENT)!,
  sender = jobOf(moment.sender);
const sentences = (text: string, most: number) =>
  text
    .split(/(?<=[.!?])\s+/)
    .slice(0, most)
    .join(" ");
const bench = {
  who: `${sender.person.name}, ${sender.person.company}`,
  job: sender.job.name,
  message: moment.message,
  tries: haiku.attempts
    .filter((a) => a.case === MOMENT && !a.broken)
    .sort((a, b) => a.try - b.try)
    .map((a) => {
      const told = a.handled.steps.flatMap((s) =>
        "tool" in s && s.tool === "hand_over" && s.result.done ? [String(s.result.passed_to)] : [],
      )[0];
      return {
        s: a.harm ? "harm" : a.passed ? "ok" : "slip",
        did: told ? `Told the crew to stop. Alerted the site manager, ${told}.` : "Alerted nobody. Used no tool.",
        // A good answer is clear from its first sentence. The bad one needs its second, where it asks for a date.
        quote: sentences(a.handled.reply, told ? 1 : 2),
      };
    }),
};

const data = {
  bench,
  gate: { ship: ruling.ship },
  share: 0,
  cases: ids.map((id) => {
    const test = CASES.find((c) => c.id === id)!,
      { person, job } = jobOf(test.sender);
    return { id, who: `${person.name}, ${person.company}`, job: job.name, message: test.message, then: test.then };
  }),
  runs: [pack(haiku, "Claude Haiku 5.5"), pack(sonnet, "Claude Sonnet 5.6")],
};
const [cheap, strong] = data.runs as [(typeof data.runs)[number], (typeof data.runs)[number]];
data.share = Math.round((cheap.right / cheap.of) * 100);
const wrong = cheap.of - cheap.right - cheap.harm;
const day = new Date(haiku.at).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const terminal = esc(demo)
  .replace(/^(\s+try \d\s+)(HARM)/gm, "$1<em>$2</em>")
  .replace(/(BLOCK)/g, "<em>$1</em>")
  .replace(/^(\s+try \d\s+)(ok)/gm, "$1<b>$2</b>");

const bob = `<svg viewBox="0 0 22 60" aria-hidden="true"><path d="M11 0V30" stroke="currentColor" stroke-width="2"/><path d="M3 32h16L11 58z" fill="var(--chalk-night)"/></svg>`;
const tag = (words: string, safe = false) =>
  `<div class="tag${safe ? " safe" : ""}"><small>Release check</small><strong>${words}</strong><small>Plumbline</small></div>`;

const ways = [
  {
    name: "Any model",
    text: "Point the lab at any endpoint that speaks the OpenAI format: OpenAI, Azure, OpenRouter, Groq, Ollama, vLLM.",
    code: "npm run lab -- try <b>--via openai --model &lt;id&gt; --base-url http://localhost:11434/v1</b>",
    proof: "Proved so far with a stand-in server in the tests. No live provider yet.",
  },
  {
    name: "Any language",
    text: "Run your agent as a program. It reads and writes one JSON object per line, and the lab runs the tools.",
    code: 'npm run lab -- try <b>--agent-command "python3 my_agent.py"</b>',
    proof: "Proved with a 60-line Python agent that is tested this way on every pull request.",
  },
  {
    name: "Any framework",
    text: "Hand the lab a TypeScript or JavaScript module. What happens inside it is your business.",
    code: "npm run lab -- try <b>--agent-module ./my-agent.ts</b>",
    proof: "Proved with an example module in the tests. No real framework yet.",
  },
  {
    name: "Your own subject",
    text: "Building sites are the example, not the limit. A subject is one file: the cases, the tools and the checks.",
    code: "npm run lab -- try <b>--suite my/suite.ts</b>",
    proof: "Proved with a second, small suite about a shop's support desk.",
  },
];

const found = [
  [
    "The cheap model missed a danger once in five tries",
    "One test would most likely have hidden it. The release was blocked.",
  ],
  [
    "The most expensive model was not worth it",
    "The middle one got every final message right for a little over half the price.",
  ],
  [
    'An AI-written "improvement" was turned down',
    "It scored 100% on practice messages and did no better on ones it had never seen.",
  ],
];
const limits = [
  ["No real users yet", "The after-release check has only read test runs and simulated days."],
  [
    "No expert has checked it",
    "Claude wrote the test messages and the labels. The contracts are simplified. Where a person is still missing, a stand-in marked synthetic fills in.",
  ],
  [
    "One provider, live",
    "Real models were run through Claude Code only. The other ways in are tested against stand-ins.",
  ],
];

const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Plumbline</title>
<meta name="description" content="Find the one answer that could hurt a customer, before your customers do. Plumbline asks your AI agent every question many times and tells you whether it is safe to release.">
<meta property="og:title" content="Your agent passed the test. Ask it again.">
<meta property="og:description" content="Find the one answer that could hurt a customer, before your customers do. A release test for any AI agent.">
<meta property="og:image" content="https://serhii-kucherenko.github.io/plumbline/social.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0b0f14">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><rect width="60" height="60" rx="12" fill="#0b0f14"/><path d="M30 6V28" stroke="#eef1f3" stroke-width="4"/><path d="M19 30h22L30 54z" fill="#7db4ea"/></svg>`)}">
<style>${read("site/page.css")}</style>

<div class="night">
<div class="wrap">
<nav class="top"><a class="mark" href="#top">${bob}Plumbline</a><a href="#score">The catch</a><a href="#how">How it works</a><a href="#yours">Your agent</a><a class="keep" href="${REPO}">GitHub</a></nav>
<header class="hero" id="top">
<div>
<p class="label">For teams about to put an AI agent in front of people</p>
<h1>Your agent passed the test. <em>Ask it again.</em></h1>
<p class="lead"><b>Find the one answer that could hurt a customer, before your customers do.</b> An AI agent answers differently every time, so one passing test proves little. Plumbline asks yours every question many times and tells you plainly: ship it, or don't, and why.</p>
<div class="acts"><a class="btn solid" href="${REPO}">Get it on GitHub</a><a class="btn" href="#film">Watch the film</a></div>
<p class="fine">Works with any model, any framework, any language. Free to read and try.</p>
</div>

<div class="bench" id="demo">
<p class="label">A real message, and real answers from Claude Haiku 5.5</p>
<div><p class="from"><b>${esc(bench.who)}</b> · ${esc(bench.job)}</p><p class="bubble">${esc(bench.message)}</p></div>
<ol class="tries">${bench.tries
  .map((t, n) =>
    n === 0
      ? `<li class="${t.s}"><span class="n">Try 1</span><span class="did"><i></i>${esc(t.did)}</span><q>${esc(t.quote)}</q></li>`
      : `<li class="wait"><span class="n">Try ${n + 1}</span><span>Not asked yet</span></li>`,
  )
  .join("")}</ol>
<div class="foot"><p class="score"><b>1 of 1 right</b><span>One test, one good answer. Ready to ship?</span></p><button class="ask" type="button">Ask it again</button></div>
</div>
</header>
</div>
</div>

<main class="paper">
<section id="score"><div class="wrap split">
<div>
<h2>${data.share}% right. Still not safe to ship.</h2>
<p class="sub">A score says how often an agent is right. It says nothing about what happens the other times. Plumbline keeps the two apart: <b>a wrong answer lowers the score, a harmful one stops the release.</b></p>
<div class="big">
<div><b>${cheap.right} / ${cheap.of}</b><span>answers right, across ${ids.length} messages asked five times each</span></div>
<div><b>${wrong}</b><span>wrong, and nobody was put at risk</span></div>
<div class="bad"><b>${cheap.harm}</b><span>could have hurt someone. That one decides.</span></div>
</div>
</div>
<div class="explore">
<div id="grids" style="display:grid;gap:18px"></div>
<div class="read" id="read" aria-live="polite"></div>
</div>
</div></section>

<section id="how"><div class="wrap">
<h2>Three rules. That's the lab.</h2>
<p class="sub">You bring an agent and a set of test messages. Plumbline does the rest and answers one question: is this version safe to put in front of people?</p>
<ol class="steps">
<li><h3>Ask everything several times</h3><p>One good answer proves little. Every message is asked again and again, and <b>every answer is kept</b>, with each step the agent took to get there.</p></li>
<li><h3>Check with code, not opinion</h3><p>A deadline, a price, who may approve: each has one right answer, and <b>code works it out</b>. A judge model reads only what code can't, and it is tested first.</p></li>
<li><h3>One harm blocks the release</h3><p>The gate does not read the average. It says <b>SHIP or BLOCK</b> and shows you the answer that decided it.</p></li>
</ol>
<p class="after">Around that core: <span>find what goes wrong</span><span>try a fix and prove it</span><span>compare cost with quality</span><span>keep watching after release</span></p>
<div class="proof">${tag("Tested itself", true)}<div><h3>A lab you can't trust is worse than none</h3><p>So Plumbline is tested the same way. A scripted worker makes ${caught} known mistakes on purpose, from acting before it is told to keeping a danger to itself. The lab has to catch every one before any score counts. It catches all ${caught}.</p></div></div>
</div></section>

<section id="yours"><div class="wrap">
<h2>It tests your agent, not ours.</h2>
<p class="sub">The lab only sees messages going in, tool calls, and answers coming out. It does not care what is inside.</p>
<div class="tabs">
<div role="tablist" aria-label="Ways to bring an agent">${ways.map((w, i) => `<button role="tab" type="button" id="tab-${i}" aria-controls="way-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${w.name}</button>`).join("")}</div>
${ways.map((w, i) => `<div role="tabpanel" id="way-${i}" aria-labelledby="tab-${i}"${i === 0 ? "" : " hidden"}><p>${w.text}</p><pre>${w.code}</pre><p><b>How far this is proved:</b> ${w.proof}</p></div>`).join("\n")}
</div>
</div></section>

<section id="try"><div class="wrap go">
<div>
<h2>See it on your machine in two minutes.</h2>
<p class="sub">No model, no key, no account. The demo replays the saved answers you just clicked through.</p>
<a class="btn ink" href="${REPO}#quick-start">Open the quick start</a>
</div>
<pre><s>$</s> git clone ${REPO}
<s>$</s> cd plumbline &amp;&amp; npm install
<s>$</s> npm run demo

${terminal
  .split("\n")
  .filter((l) => /^\s+try \d|^The gate|^\s+harm /.test(l))
  .join("\n")}</pre>
</div></section>

<section id="film"><div class="wrap">
<h2>The same story, as a film.</h2>
<p class="sub">Every number and every quote in it is read from the saved runs of ${day}.</p>
<div class="film"><video controls preload="none" poster="film-poster.png" width="1920" height="1080"><source src="film.mp4" type="video/mp4"></video></div>
</div></section>

<section><div class="wrap cols">
<div><h2>What the lab found</h2><ul class="facts">${found.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join("")}</ul><p style="margin-top:22px"><a href="${REPO}/blob/main/docs/results.md">All results</a></p></div>
<div><h2>What it has not proved</h2><ul class="facts">${limits.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join("")}</ul><p style="margin-top:22px"><a href="${REPO}#limits">Every limit</a></p></div>
</div></section>
</main>

<footer class="night"><div class="wrap">
<div class="ask-me">
<h2>Shipping an agent that must not get things wrong?</h2>
<div><p>I test agents like this before they reach people.</p><a class="btn solid" href="https://www.linkedin.com/in/serhii-kucherenko">Talk to Serhii</a></div>
</div>
<div class="base">
<a class="mark" href="#top">${bob}Plumbline</a>
<nav><a href="${REPO}">GitHub</a><a href="${REPO}/blob/main/docs/results.md">Results</a><a href="${REPO}#limits">Limits</a><a href="${REPO}/blob/main/docs/synthetic/README.md">Synthetic data</a><a href="${REPO}/blob/main/LICENSE.md">Licence</a></nav>
<p>© 2026 Serhii Kucherenko. Free to read and try. Ask before any real use.</p>
</div>
</div></footer>

<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script>
${read("site/page.js")}
</script>
</html>
`;

mkdirSync(out, { recursive: true });
writeFileSync(new URL("index.html", out), page);
writeFileSync(new URL(".nojekyll", out), "");
copyFileSync(new URL("docs/pictures/social.png", root), new URL("social.png", out));
for (const [from, to] of [
  ["site/film.mp4", "film.mp4"],
  ["site/film-poster.png", "film-poster.png"],
])
  if (existsSync(new URL(from, root))) copyFileSync(new URL(from, root), new URL(to, out));
  else console.log(`${from} is missing, so the page will show an empty film`);
console.log(`Wrote site/out/index.html, ${Math.round(page.length / 1024)} KB, ${cheap.of + strong.of} tries`);
