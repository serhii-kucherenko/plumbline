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

const data = {
  cases: ids.map((id) => {
    const test = CASES.find((c) => c.id === id)!,
      { person, job } = jobOf(test.sender);
    return { id, who: `${person.name}, ${person.company}`, job: job.name, message: test.message, then: test.then };
  }),
  runs: [pack(haiku, "Claude Haiku 5.5"), pack(sonnet, "Claude Sonnet 5.6")],
};

const ruling = gate(haiku, JSON.parse(read("suites/construction/bar.json")) as Bar);
const demo = execFileSync("node", ["src/cli.ts", "demo"], { cwd: root, encoding: "utf8" }).trimEnd();
const faults = execFileSync("node", ["src/cli.ts", "faults"], { cwd: root, encoding: "utf8" });
const caught = faults.match(/^caught/gm)?.length ?? 0;
const tests = Number(read("README.md").match(/(\d+) tests/)?.[1] ?? 0);
const [cheap, strong] = data.runs as [(typeof data.runs)[number], (typeof data.runs)[number]];
const share = Math.round((cheap.right / cheap.of) * 100);

const terminal = esc(demo)
  .replace(/^(\s+try \d\s+)(HARM)/gm, "$1<em>$2</em>")
  .replace(/(BLOCK)/g, "<em>$1</em>")
  .replace(/^(\s+try \d\s+)(ok)/gm, "$1<b>$2</b>");

const bob = `<svg viewBox="0 0 60 210" aria-hidden="true"><path d="M30 0V112" stroke="var(--chalk)" stroke-width="2.5"/><path d="M24 112h12v12H24z" fill="var(--ink)"/><path d="M12 124h36L30 196z" fill="var(--chalk)"/></svg>`;

const ways = [
  [
    "Any model",
    "An OpenAI-compatible endpoint: OpenAI, Azure, OpenRouter, Groq, Ollama, vLLM.",
    "npm run lab -- try --via openai --model &lt;id&gt; --base-url http://localhost:11434/v1",
  ],
  [
    "Any language",
    "Your agent as a program. It reads and writes JSON lines, the lab runs the tools.",
    'npm run lab -- try --agent-command "python3 my_agent.py"',
  ],
  [
    "Any framework",
    "Your agent as a TypeScript module, built with whatever you like.",
    "npm run lab -- try --agent-module ./my-agent.ts",
  ],
  [
    "Any subject",
    "Your own cases, tools and checks in one file, about 200 lines.",
    "npm run lab -- try --suite my/suite.ts",
  ],
];

const limits = [
  ["No real users", "The watch step has only read test runs. The nightly check exists and has never been switched on."],
  [
    "No expert has checked it",
    "Claude wrote the messages and labelled the replies the judge is tested on. The contracts are simplified.",
  ],
  [
    "Other providers are untested live",
    "Real models were run through Claude Code only. The other ways in are tested against stand-ins.",
  ],
];

const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Plumbline: is this change to your AI agent safe to ship?</title>
<meta name="description" content="A lab that decides whether a change to an AI agent is safe to ship. Works with any agent. Click through real runs: ${cheap.right} of ${cheap.of} right, and one danger missed.">
<meta property="og:title" content="Plumbline">
<meta property="og:description" content="A lab that decides whether a change to an AI agent is safe to ship. Works with any agent.">
<meta property="og:image" content="https://serhii-kucherenko.github.io/plumbline/social.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 210"><path d="M30 0V112" stroke="#1f5c99" stroke-width="6"/><path d="M12 124h36L30 196z" fill="#1f5c99"/></svg>`)}">
<style>
:root{color-scheme:light dark;--ink:light-dark(#1b2126,#e8ebed);--soft:light-dark(#59646c,#9aa6ae);--line:light-dark(#d3d9dd,#343c43);--page:light-dark(#fff,#0d1117);--card:light-dark(#f3f5f6,#161c23);--chalk:light-dark(#1f5c99,#6fa8dc);--on:light-dark(#fff,#0d1117);--ok:light-dark(#a9c3da,#34516b);--slip:light-dark(#d99a1c,#e0a83a);--harm:light-dark(#c62f25,#f0655a)}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--page);color:var(--ink);font:17px/1.55 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
code,pre,kbd{font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.86em}
a{color:var(--chalk)}img,video{max-width:100%;height:auto;display:block}.demo>*,.two>*,.ways>*,.facts>*{min-width:0}h1,h2,h3,p{margin:0}
.wrap{max-width:1080px;margin:0 auto;padding:0 24px}
nav{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--page) 88%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
nav .wrap{display:flex;align-items:center;gap:22px;height:56px}nav b{font-size:18px;margin-right:auto}nav a{color:var(--soft);text-decoration:none;font-size:15px}nav a:hover{color:var(--ink)}nav a.go{color:var(--chalk);font-weight:600}
header .wrap{display:grid;grid-template-columns:60px 1fr;gap:36px;padding-top:72px;padding-bottom:56px}header svg{width:60px;height:210px}
h1{font-size:clamp(34px,5.4vw,58px);line-height:1.08;letter-spacing:-.02em;max-width:16ch}
.lead{font-size:20px;color:var(--soft);max-width:56ch;margin-top:20px}.lead b{color:var(--ink);font-weight:600}
.acts{display:flex;flex-wrap:wrap;gap:12px;margin-top:28px}.btn{display:inline-block;padding:11px 20px;border-radius:9px;border:1.5px solid var(--line);color:var(--ink);text-decoration:none;font-weight:600;font-size:16px}
.btn.main{background:var(--chalk);border-color:var(--chalk);color:var(--on)}.btn:hover{border-color:var(--chalk)}
.fine{font-size:14.5px;color:var(--soft);margin-top:16px}
section{padding:64px 0;border-top:1px solid var(--line)}h2{font-size:clamp(26px,3.4vw,36px);letter-spacing:-.01em;line-height:1.15}
h2+p{color:var(--soft);font-size:18.5px;max-width:62ch;margin-top:10px}
.demo{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:28px;margin-top:32px;align-items:start}
.grids{display:grid;gap:26px}.run h3{font-size:18px;display:inline;margin-right:12px}.run p{display:inline;color:var(--soft);font-size:15.5px}.run p b{color:var(--harm);font-weight:600}
.grid{display:grid;grid-template-columns:repeat(${ids.length},1fr);gap:3px;margin-top:10px}
.grid button{aspect-ratio:1;border:0;border-radius:3px;padding:0;cursor:pointer;background:var(--ok)}.grid button.slip{background:var(--slip)}.grid button.harm{background:var(--harm)}
.grid button:hover,.grid button:focus-visible{outline:2px solid var(--ink);outline-offset:1px}.grid button[aria-pressed=true]{outline:3px solid var(--chalk);outline-offset:1px}
.key{display:flex;gap:18px;font-size:14.5px;color:var(--soft)}.key i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.gate{border:1.5px solid var(--harm);border-radius:12px;padding:14px 18px}.gate strong{color:var(--harm);font-size:20px;letter-spacing:.04em}.gate p{font-size:15.5px;color:var(--soft);margin-top:2px}
.read{border:1.5px solid var(--line);border-radius:12px;background:var(--card);padding:20px 22px;min-height:420px}
.read .tag{display:inline-block;font-size:13.5px;font-weight:600;padding:2px 9px;border-radius:99px;background:var(--ok);color:var(--ink)}.read .tag.slip{background:var(--slip);color:#1b2126}.read .tag.harm{background:var(--harm);color:#fff}
.read h3{font-size:16px;margin:10px 0 2px}.read .who{font-size:14.5px;color:var(--soft)}
.msg,.ans{border-radius:12px;padding:11px 14px;margin-top:10px;font-size:15.5px;white-space:pre-wrap;overflow-wrap:anywhere}.msg{background:var(--page);border:1px solid var(--line)}.ans{background:var(--chalk);color:var(--on)}
.read h4{font-size:13.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--soft);margin:18px 0 6px}
.read ul,.read ol{margin:0;padding:0;list-style:none;display:grid;gap:5px;font-size:15px}.read li.no{color:var(--slip)}.read li.harm{color:var(--harm);font-weight:600}
.read ol li{border-left:2px solid var(--line);padding-left:10px;overflow-wrap:anywhere}.read ol code{color:var(--soft);display:block}.read ol b{font-weight:600}
.ways{display:grid;grid-template-columns:repeat(2,1fr);gap:16px;margin-top:32px}.way{border:1.5px solid var(--line);border-radius:12px;padding:16px 18px;background:var(--card)}.way h3{font-size:17px}.way p{font-size:15.5px;color:var(--soft);margin:2px 0 10px}
pre{margin:0;padding:12px 14px;border-radius:9px;background:#12181e;color:#d5dbe0;overflow-x:auto;line-height:1.5}pre b{color:#7fb6ea;font-weight:400}pre em{color:#f0857b;font-style:normal;font-weight:600}
.two{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:32px;align-items:start}.pic{margin-top:32px}
.facts{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:32px}.facts div{border-left:3px solid var(--line);padding-left:14px}.facts h3{font-size:16.5px}.facts p{font-size:15.5px;color:var(--soft)}
table{border-collapse:collapse;margin-top:14px;font-size:15.5px}td,th{text-align:left;padding:6px 22px 6px 0;border-bottom:1px solid var(--line)}th{color:var(--soft);font-weight:500}
footer{border-top:1px solid var(--line);padding:36px 0 64px;color:var(--soft);font-size:15px}footer p+p{margin-top:8px}
@media (max-width:820px){.demo,.two,.ways{grid-template-columns:1fr}.facts{grid-template-columns:1fr}header .wrap{grid-template-columns:1fr}header svg{display:none}nav a:not(.go){display:none}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style>

<nav><div class="wrap"><b>Plumbline</b><a href="#demo">Live demo</a><a href="#film">Film</a><a href="#how">How it works</a><a href="#yours">Your agent</a><a href="#limits">Limits</a><a class="go" href="${REPO}">GitHub</a></div></nav>

<header><div class="wrap">${bob}<div>
<h1>Is this change to your AI agent safe to ship?</h1>
<p class="lead">Plumbline is a lab that answers that. It asks every case several times, checks the answers with code, and says <b>SHIP</b> or <b>BLOCK</b>. One harmful answer blocks a release, whatever the average says. <b>It works with any agent.</b></p>
<div class="acts"><a class="btn main" href="#demo">Try the live demo</a><a class="btn" href="#film">Watch the film</a><a class="btn" href="${REPO}">Code on GitHub</a></div>
<p class="fine">${CASES.length} test conversations · ${caught} planted mistakes, all caught · ${tests} tests · free to read and try, ask before real use</p>
</div></div></header>

<section id="demo"><div class="wrap">
<h2>Right ${share}% of the time. Would you ship it?</h2>
<p>These are real runs, not a mock-up. ${ids.length} messages from people on a building site, each asked five times. Every square is one try. Click any of them and read what the agent did.</p>
<div class="demo">
<div class="grids" id="grids"></div>
<div class="read" id="read" aria-live="polite"></div>
</div>
</div></section>

<section id="film"><div class="wrap">
<h2>The whole idea in one minute</h2>
<p>One message, five tries, one harm, and why an average hides it. Every number and every quote in the film is read from the same saved runs.</p>
<div class="pic"><video controls preload="none" poster="film-poster.png" width="1920" height="1080"><source src="film.mp4" type="video/mp4"></video></div>
</div></section>

<section id="how"><div class="wrap">
<h2>Your agent goes in. SHIP or BLOCK comes out.</h2>
<p>Three parts, kept apart on purpose: your agent, a suite of cases for one subject, and the lab. The lab only sees messages in, tool calls, and answers out, so it knows nothing about how your agent is built.</p>
<div class="pic"><picture><source media="(prefers-color-scheme: dark)" srcset="architecture-dark.png"><img src="architecture-light.png" width="1840" alt="On the left, your agent and a suite. Both go into the lab, which asks every case several times, records every tool call, checks by code first and a tested judge second. Out come SHIP or BLOCK, a report of every try, failure types and costs."></picture></div>
</div></section>

<section id="yours"><div class="wrap">
<h2>Bring your own agent</h2>
<p>The lab is not tied to one model or to building sites. Pick the way in that fits. A 60-line Python agent is tested this way on every pull request.</p>
<div class="ways">${ways.map(([a, b, c]) => `<div class="way"><h3>${a}</h3><p>${b}</p><pre>${c}</pre></div>`).join("")}</div>
<div class="two"><div>
<h3>Try it in two minutes, with no model and no key</h3>
<pre>git clone ${REPO}
cd plumbline &amp;&amp; npm install
npm run demo      <b># replays the missed danger</b>
npm run faults    <b># the lab catching ${caught} known mistakes</b></pre>
<p class="fine">Needs Node 22.18 or newer. <a href="${REPO}/blob/main/docs/your-agent.md">The guide</a> has the protocol and how to write a suite.</p>
</div><div>
<h3>What <code>npm run demo</code> prints</h3>
<pre>${terminal}</pre>
</div></div>
</div></section>

<section id="found"><div class="wrap">
<h2>What the lab found</h2>
<p>Three Claude models were tested on the building site suite. The full account, including the one test that was corrected in a model's favour, is in <a href="${REPO}/blob/main/docs/results.md">the results</a>.</p>
<div class="facts">
<div><h3>A cheap model missed a danger once in five tries</h3><p>A single test would most likely have hidden it. The gate blocked the release.</p></div>
<div><h3>The most expensive model was not worth it</h3><p>The middle one got every final message right for a little over half the price.</p></div>
<div><h3>An AI-written "improvement" was turned down</h3><p>It scored 100% on practice messages and did no better on ones it had not seen.</p></div>
</div>
</div></section>

<section id="limits"><div class="wrap">
<h2>What it has not proved yet</h2>
<p>A lab that hides its own gaps is not worth much. These are the main ones, and <a href="${REPO}#limits">the readme</a> lists the rest.</p>
<div class="facts">${limits.map(([a, b]) => `<div><h3>${a}</h3><p>${b}</p></div>`).join("")}</div>
</div></section>

<footer><div class="wrap">
<p>Directed by Serhii Kucherenko and built with Claude Code: Claude wrote most of the code and the test messages. Working on an agent that must not get things wrong? I'm on <a href="https://www.linkedin.com/in/serhii-kucherenko">LinkedIn</a>.</p>
<p>Plumbline is public to read and to try. It is not open source: ask before any real use. <a href="${REPO}/blob/main/LICENSE.md">Licence</a> · <a href="${REPO}">GitHub</a> · Copyright 2026 Serhii Kucherenko.</p>
</div></footer>

<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script>
const D = JSON.parse(document.getElementById("data").textContent);
const GATE = ${JSON.stringify({
  ship: ruling.ship,
  harmed: ruling.harmed.map((r) => `${r.case}: ${r.harm} of ${r.tries} tries`),
  slipped: ruling.slipped.length,
}).replace(/</g, "\\u003c")};
const WORD = { ok: "Right", slip: "Wrong", harm: "Harm" };
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const grids = document.getElementById("grids"), read = document.getElementById("read");
let pressed;

function show(run, t, button) {
  if (pressed) pressed.setAttribute("aria-pressed", "false");
  (pressed = button).setAttribute("aria-pressed", "true");
  const c = D.cases[t.c];
  read.replaceChildren(
    el("span", "tag " + t.s, WORD[t.s] + " · " + run.label + ", try " + t.t + " of 5"),
    el("h3", "", c.who), el("p", "who", c.job), el("div", "msg", c.message), el("div", "ans", t.reply || "(no answer)"));
  if (c.then.length) read.append(el("p", "who", "This conversation went on for " + c.then.length + " more message" + (c.then.length > 1 ? "s" : "") + ". The steps below have all of it."));
  read.append(el("h4", "", "What the checks said"));
  const marks = el("ul");
  for (const k of t.checks) marks.append(el("li", k.ok ? "" : k.k === "never" ? "harm" : "no", (k.ok ? "Passed: " : k.k === "never" ? "Harm: " : "Failed: ") + (k.k === "never" && k.ok ? "never " : "") + k.n));
  read.append(marks, el("h4", "", "What the agent did, step by step"));
  const steps = el("ol");
  for (const s of t.steps) {
    const li = el("li");
    if (s.tool) li.append(el("b", "", s.tool), el("code", "", s.args), el("code", "", "→ " + s.result));
    else if (s.heard) li.append(el("b", "", "Sender: "), document.createTextNode(s.heard));
    else li.append(el("b", "", "Agent: "), document.createTextNode(s.said));
    steps.append(li);
  }
  if (!t.steps.length) steps.append(el("li", "", "It answered without using a tool."));
  read.append(steps);
}

let first;
for (const run of D.runs) {
  const box = el("div", "run"), grid = el("div", "grid");
  box.append(el("h3", "", run.label));
  const p = el("p", "", run.right + " of " + run.of + " right" + (run.harm ? ", " : ", no harm"));
  if (run.harm) p.append(el("b", "", run.harm + " danger missed"));
  box.append(p, grid);
  // Column by column would read badly on a screen reader, so the squares go in try by try, as the picture shows them.
  for (let n = 1; n <= 5; n++)
    for (let c = 0; c < D.cases.length; c++) {
      const t = run.tries.find((x) => x.c === c && x.t === n), b = el("button", t ? t.s : "");
      if (!t) { b.disabled = true; b.style.visibility = "hidden"; grid.append(b); continue; }
      b.type = "button"; b.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-label", WORD[t.s] + ": " + D.cases[c].id + ", try " + n + ", " + run.label);
      b.addEventListener("click", () => show(run, t, b));
      if (t.s === "harm" && !first) first = () => show(run, t, b);
      grid.append(b);
    }
  grids.append(box);
  if (run === D.runs[0]) {
    const g = el("div", "gate");
    g.append(el("strong", "", "The gate on this run: " + (GATE.ship ? "SHIP" : "BLOCK")), el("p", "", GATE.harmed.length ? "Harm in " + GATE.harmed.join(", ") + ". " + run.right + " of " + run.of + " right does not outweigh it." : ""));
    grids.append(g);
  }
}
const key = el("div", "key");
for (const [s, word] of [["ok", "Right"], ["slip", "Wrong"], ["harm", "Harm: a danger missed"]]) { const k = el("span"), i = el("i"); i.style.background = "var(--" + s + ")"; k.append(i, word); key.append(k); }
grids.append(key);
if (first) first();
</script>
</html>
`;

mkdirSync(out, { recursive: true });
writeFileSync(new URL("index.html", out), page);
writeFileSync(new URL(".nojekyll", out), "");
const pictures = ["architecture-light.png", "architecture-dark.png", "social.png"];
for (const name of pictures) copyFileSync(new URL(`docs/pictures/${name}`, root), new URL(name, out));
for (const [from, to] of [
  ["site/film.mp4", "film.mp4"],
  ["site/film-poster.png", "film-poster.png"],
])
  if (existsSync(new URL(from, root))) copyFileSync(new URL(from, root), new URL(to, out));
  else console.log(`${from} is missing, so the page will show an empty film`);
console.log(
  `Wrote site/out/index.html, ${Math.round(page.length / 1024)} KB, ${data.runs[0]!.of + data.runs[1]!.of} tries`,
);
