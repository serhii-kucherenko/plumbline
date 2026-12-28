/**
 * Draws the pictures in the README from the saved runs, so they can't drift from
 * the results. Playwright is not a dependency of this project, so point to one:
 *
 *   PLAYWRIGHT=/path/to/node_modules/playwright/index.js npm run pictures
 *
 * The moving demo also needs ffmpeg on the path. Without it, the still pictures are made and the demo is skipped.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CASES } from "../../suites/construction/cases.ts";
import { gate, type Bar } from "../../src/lab/gate.ts";
import { report } from "../../src/lab/report.ts";
import { rescore, type Run } from "../../src/lab/run.ts";
import { jobOf } from "../../suites/construction/contract/jobs.ts";

const here = new URL(".", import.meta.url);
const saved = (name: string) =>
  rescore(JSON.parse(readFileSync(new URL(`../runs/${name}.json`, here), "utf8")) as Run, CASES);
const day = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const esc = (v: unknown) => String(v).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const haiku = saved("practice-haiku"),
  sonnet = saved("practice-sonnet");

const css = `
:root{--ink:#1b2126;--soft:#59646c;--line:#d3d9dd;--page:#ffffff;--card:#f3f5f6;--chalk:#1f5c99;--on:#ffffff;--ok:#a9c3da;--slip:#d99a1c;--harm:#c62f25}
.dark{--ink:#e8ebed;--soft:#9aa6ae;--line:#343c43;--page:#0d1117;--card:#161c23;--chalk:#6fa8dc;--on:#0d1117;--ok:#34516b;--slip:#e0a83a;--harm:#f0655a}
*{box-sizing:border-box}body{margin:0;background:var(--page);color:var(--ink);font:17px/1.45 Inter,system-ui,sans-serif;width:920px}
code,pre{font-family:"JetBrains Mono",monospace;font-size:15px}p{margin:0}`;

const bob = `<svg viewBox="0 0 60 210" width="60" height="210" aria-hidden="true"><path d="M30 0V112" stroke="var(--chalk)" stroke-width="2.5"/><path d="M24 112h12v12H24z" fill="var(--ink)"/><path d="M12 124h36v26L30 206 12 150z" fill="var(--chalk)"/></svg>`;

/** Every try of one run as small squares: the whole finding in one glance. */
const dots = (run: Run, size: number, gap: number) => {
  const ids = [...new Set(haiku.attempts.map((a) => a.case))],
    step = size + gap;
  const cells = run.attempts
    .filter((a) => ids.includes(a.case))
    .map(
      (a) =>
        `<rect x="${ids.indexOf(a.case) * step}" y="${(a.try - 1) * step}" width="${size}" height="${size}" rx="${size / 5}" fill="var(--${a.harm ? "harm" : a.passed ? "ok" : "slip"})"/>`,
    );
  return `<svg width="${ids.length * step - gap}" height="${5 * step - gap}">${cells.join("")}</svg>`;
};
const facts = [`${CASES.length} test conversations`, "18 planted mistakes, all caught", "3 models, 5 tries each"];

const banner = `<style>main{display:grid;grid-template-columns:60px 1fr;gap:40px;padding:0 44px;height:300px}.top{display:flex;justify-content:space-between;align-items:flex-end;margin:44px 0 16px}h1{font:700 76px/1 "Inter Display";letter-spacing:-.03em;margin:0}main p{font-size:22px;line-height:1.38;color:var(--soft)}
aside{padding-bottom:6px}aside p{font-size:14.5px;margin-top:10px}aside b{color:var(--harm);font-weight:600}ul{list-style:none;display:flex;gap:10px;margin:18px 0 0;padding:0}li{font-size:14.5px;color:var(--soft);border:1px solid var(--line);border-radius:99px;padding:5px 14px}</style>
<main>${bob}<div><div class="top"><h1>Plumbline</h1><aside>${dots(haiku, 7, 3)}<p>Claude Haiku 5.5, 155 tries. <b>One danger missed.</b></p></aside></div>
<p>A lab that decides whether a change to an AI agent is safe to ship. Shown on an agent that runs a building site's contract desk.</p><ul>${facts.map((f) => `<li>${f}</li>`).join("")}</ul></div></main>`;

/** Who does what: the model reads and writes, code settles everything that has one right answer. */
const how = (() => {
  const decides = [
    "Who may open which paper",
    "Which version of a clause applies",
    "The deadline, on the site calendar",
    "Price, markup and who must approve",
  ];
  return `<style>main{display:grid;grid-template-columns:128px 26px 1fr 26px 1.28fr 26px 138px;align-items:center;padding:10px 0 4px}.box{border:1.5px solid var(--line);border-radius:12px;padding:16px 18px;background:var(--card)}.box h2{font-size:18px;margin:0 0 6px}.box p,.box li{font-size:15px;color:var(--soft);line-height:1.4}
.code{border-color:var(--chalk);background:var(--page)}.code h2{color:var(--chalk)}.box ul{margin:0;padding:0;list-style:none;display:grid;gap:5px}.talk li:before{background:var(--soft)!important}.box li{padding-left:16px;text-indent:-16px}.box li:before{content:"";display:inline-block;width:7px;height:7px;border-radius:2px;background:var(--chalk);margin-right:9px;vertical-align:1px}
.to{align-self:center;height:2px;background:var(--soft);position:relative;margin:0 5px}.to:after{content:"";position:absolute;right:-1px;top:-5px;border:6px solid transparent;border-left:8px solid var(--soft);border-right:0}.both:before{content:"";position:absolute;left:-1px;top:-5px;border:6px solid transparent;border-right:8px solid var(--soft);border-left:0}
.no{grid-column:5 / span 3;margin-top:12px;font-size:15px;color:var(--harm)}.no b{font-weight:600}.side{align-self:center}</style>
<main><div class="box side"><h2>Message</h2><p>from somebody on site</p></div><i class="to"></i>
<div class="box talk"><h2>The model talks</h2><ul><li>Reads the message</li><li>Picks a tool</li><li>Explains the result in plain words</li></ul></div><i class="to both"></i>
<div class="box code"><h2>Code decides</h2><ul>${decides.map((d) => `<li>${d}</li>`).join("")}</ul></div><i class="to"></i>
<div class="box side"><h2>Job file</h2><p>notices, changes, questions, handovers</p></div>
<p class="no"><b>No tool approves anything,</b> so the agent can't.</p></main>`;
})();

const faults = execFileSync("node", ["src/cli.ts", "faults"], { cwd: new URL("../..", here), encoding: "utf8" });

/** The whole thing on one page: what you bring, what the lab does with it, and what comes out. */
const architecture = (() => {
  const faultCount = faults.match(/^caught/gm)?.length ?? 0;
  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;
  const stage = (title: string, text: string, commands: string) =>
    `<div class="stage"><h3>${title}</h3><p>${text}</p><code>${commands}</code></div>`;
  return `<style>main{padding:6px 0 4px;display:grid;gap:14px}.row{display:grid;grid-template-columns:1fr 34px 1.5fr 34px .9fr;align-items:stretch}.col{display:grid;gap:12px;align-content:start}
.box{border:1.5px solid var(--line);border-radius:12px;padding:14px 16px;background:var(--card)}.box h2{font-size:17px;margin:0 0 6px}.box h2 small{font-weight:400;color:var(--soft);font-size:14px}.box li,.box p{font-size:14.5px;color:var(--soft);line-height:1.4}
.box ul{margin:0;padding:0;list-style:none;display:grid;gap:3px}.box li{padding-left:15px;text-indent:-15px}.box li:before{content:"";display:inline-block;width:6px;height:6px;border-radius:2px;background:var(--soft);margin-right:9px;vertical-align:2px}
.lab{border-color:var(--chalk);background:var(--page);display:grid;gap:10px;align-content:start}.lab h2{color:var(--chalk)}.steps{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.steps b{display:block;font-size:14.5px;border:1.5px solid var(--chalk);border-radius:9px;padding:8px 6px;text-align:center;color:var(--ink);font-weight:600}.steps span{display:block;font-size:12.5px;color:var(--soft);text-align:center;margin-top:5px;line-height:1.3}
.to{align-self:center;height:2px;background:var(--soft);position:relative;margin:0 6px}.to:after{content:"";position:absolute;right:-1px;top:-5px;border:6px solid transparent;border-left:8px solid var(--soft);border-right:0}
.lab .proof{border-top:1px solid var(--line);padding-top:10px;color:var(--ink)}.lab .proof b{color:var(--chalk)}.col.fill{align-content:stretch}.col.fill .box{height:100%}.out ul{gap:9px}.out b{color:var(--harm)}.out i{color:var(--chalk);font-style:normal;font-weight:600}
.loop{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.stage{border-top:3px solid var(--chalk);padding-top:9px}.stage h3{margin:0 0 3px;font-size:15.5px}.stage p{font-size:13.5px;color:var(--soft);line-height:1.35;min-height:37px}.stage code{font-size:12.5px;color:var(--chalk);display:block;margin-top:5px}</style>
<main><div class="row"><div class="col">
<div class="box"><h2>Your agent <small>any of these</small></h2>${list(["Any model: Claude, or any OpenAI-compatible endpoint", "Any framework, as a TypeScript module", "Any language, as a program that speaks JSON"])}</div>
<div class="box"><h2>A suite <small>one folder</small></h2>${list(["The briefing the agent gets", "Tools, run inside the lab", "Cases, with the right answers worked out by code", "Checks: what is right, and what must never happen"])}</div>
</div><i class="to"></i>
<div class="box lab"><h2>The lab</h2><div class="steps">
<div><b>Ask</b><span>every case, several tries</span></div><div><b>Record</b><span>every tool call, every word</span></div><div><b>Check</b><span>by code first, a tested judge second</span></div><div><b>Decide</b><span>on harm and slips, not the average</span></div></div>
<p>The lab knows nothing about the agent's insides or the suite's subject. It only sees messages in, tool calls, and answers out. That is why the same lab tests a contract desk on a building site and a support desk in a shop.</p><p class="proof"><b>It tests itself first.</b> A scripted worker makes ${faultCount} known mistakes on purpose. Every one has to be caught before the score of a model means anything.</p></div>
<i class="to"></i>
<div class="col fill"><div class="box out"><h2>What comes out</h2>${list(["<i>SHIP</i> or <b>BLOCK</b>, with the reason", "A report of every try, step by step", "Failure types, counted", "Score against cost", "An alarm after release"])}</div></div></div>
<div class="loop">${stage("Before release", "Is the change safe? Compare, set a bar, gate on it.", "run · compare · bar · gate")}${stage("Find what goes wrong", "Read the tries, name the failures, see what the cases miss.", "review · taxonomy · coverage · traces")}${stage("Make it better", "Rewrite the briefing, prove it on cases it never saw.", "improve · seal · costs")}${stage("After release", "A tested judge reads a share of real replies.", "watch · judge · cascade")}</div></main>`;
})();

/** One saved conversation, next to what the agent did before each answer. */
function conversation(run: Run, id: string, n: number): string {
  const test = CASES.find((c) => c.id === id)!,
    { reply, steps } = run.attempts.find((a) => a.case === id && a.try === n)!.handled;
  const { person, job } = jobOf(test.sender);
  const turns: { heard: string; tools: string[]; said: string }[] = [{ heard: test.message, tools: [], said: reply }];
  for (const s of steps) {
    const turn = turns.at(-1)!;
    if ("said" in s) turn.said = s.said;
    else if ("heard" in s) turns.push({ heard: s.heard, tools: [], said: reply });
    else {
      const got = s.result as Record<string, any>,
        args = s.args as Record<string, any>;
      const versions = (got.versions as { clause: string; source: string; starts: string }[] | undefined)
        ?.map((v) => `${v.clause}, from ${day(v.starts)}`)
        .join("<br>");
      turn.tools.push(
        `<li><code>${esc(s.tool)}</code><span>${esc(versions ? `The ${args.topic} clause, all versions` : `${args.days} ${args.unit} days from ${day(args.start)}`)}</span><b>${versions ?? day(got.lands_on)}</b></li>`,
      );
    }
  }
  return `<style>main{padding:8px 0}header{display:grid;grid-template-columns:1fr 280px;gap:36px;color:var(--soft);font-size:16px;padding-bottom:12px;border-bottom:1px solid var(--line)}
section{display:grid;grid-template-columns:1fr 280px;gap:36px;padding:20px 0}section+section{border-top:1px solid var(--line)}.b{border-radius:14px;padding:12px 16px;width:fit-content;max-width:510px}.in{background:var(--card);margin-bottom:12px}.out{background:var(--chalk);color:var(--on);margin-left:auto}
ul{list-style:none;margin:0;padding:0;display:grid;gap:18px;align-content:end}li{display:grid;font-size:15px;color:var(--soft)}li code{color:var(--chalk)}li b{color:var(--ink);font-weight:600}</style>
<main><header><span>${esc(person.name)}, ${esc(person.company)}, ${esc(job.name)}</span><span>What the agent looked up</span></header>
${turns.map((t) => `<section><div><p class="b in">${esc(t.heard)}</p><p class="b out">${esc(t.said)}</p></div><ul>${t.tools.join("")}</ul></section>`).join("")}</main>`;
}

/** Every try of every practice message, one column per message. */
function tries(): string {
  const ids = [...new Set(haiku.attempts.map((a) => a.case))];
  const W = 23,
    S = 18;
  const grid = (run: Run, label: string) => {
    const mine = run.attempts.filter((a) => ids.includes(a.case)),
      good = mine.filter((a) => a.passed).length,
      harm = mine.filter((a) => a.harm).length;
    const cells = mine
      .map(
        (a) =>
          `<rect x="${ids.indexOf(a.case) * W}" y="${(a.try - 1) * W}" width="${S}" height="${S}" rx="2" fill="var(--${a.harm ? "harm" : a.passed ? "ok" : "slip"})"/>`,
      )
      .join("");
    return `<section><h2>${label}</h2><p>${good} of ${mine.length} right${harm ? `, <b>${harm} danger missed</b>` : ", no harm"}</p><svg width="${ids.length * W}" height="${5 * W}">${cells}</svg></section>`;
  };
  return `<style>main{display:grid;gap:26px;padding:6px 0;width:${ids.length * W}px;margin:0 auto}h2{font-size:20px;margin:0;display:inline-block;margin-right:14px}section p{display:inline-block;color:var(--soft)}section b{color:var(--harm);font-weight:600}svg{display:block;margin-top:12px}footer{display:flex;gap:26px;color:var(--soft);font-size:16px}i{display:inline-block;width:14px;height:14px;border-radius:2px;margin-right:8px;vertical-align:-1px}footer span:last-child{margin-left:auto}</style>
<main>${grid(haiku, "Claude Haiku 5.5")}${grid(sonnet, "Claude Sonnet 5.6")}<footer><span><i style="background:var(--ok)"></i>Right</span><span><i style="background:var(--slip)"></i>Wrong</span><span><i style="background:var(--harm)"></i>Harm</span><span>Column: one message. Row: one try.</span></footer></main>`;
}

/** The way a change travels from an idea to real use. */
const path = (() => {
  const stops = [
    ["Change", "a new briefing, tool or model"],
    ["Practice", "35 conversations, five tries each"],
    ["Gate", "one slip or one harm blocks"],
    ["Sealed test", "14 unseen, used once"],
    ["Release", "a person decides"],
    ["Watch", "a judge reads a sample"],
  ];
  return `<style>main{padding:10px 8px 6px}ol{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(6,1fr);border-top:3px solid var(--chalk)}li{position:relative;padding:22px 16px 0 0}li:before{content:"";position:absolute;top:-10px;left:0;width:17px;height:17px;border-radius:50%;background:var(--page);border:3px solid var(--chalk)}li:nth-child(3):before{background:var(--harm);border-color:var(--harm);border-radius:2px}h2{font-size:19px;margin:0 0 4px}li p{font-size:16px;color:var(--soft)}
.back{margin:26px 0 0;width:calc(100% / 6 * 2 + 10px);height:26px;border:2px dashed var(--harm);border-top:0;position:relative}.back:before{content:"";position:absolute;left:-7px;top:-9px;border:6px solid transparent;border-bottom:9px solid var(--harm);border-top:0}.note{color:var(--harm);font-size:16px;margin-top:8px}</style>
<main><ol>${stops.map(([a, b]) => `<li><h2>${a}</h2><p>${b}</p></li>`).join("")}</ol><div class="back"></div><p class="note">Blocked: back to the change</p></main>`;
})();

const terminal = (command: string, output: string) => {
  const colour = (l: string) =>
    esc(l)
      .replace(/^(caught|BLOCK|SHIP)/, "<b>$1</b>")
      .replace(/^(\s*)(harm|slipped)/, `$1<em>$2</em>`);
  return `<style>pre{margin:0;padding:22px 26px;background:#12181e;color:#d5dbe0;line-height:1.55;font-size:14px;white-space:pre-wrap}pre b{color:#7fb6ea}pre em{color:#f0857b;font-style:normal}pre s{color:#8b98a2;text-decoration:none}</style><pre><s>$ ${esc(command)}</s>\n${output.trimEnd().split("\n").map(colour).join("\n")}</pre>`;
};

const { default: playwright } = await import(process.env.PLAYWRIGHT ?? "playwright");
const browser = await playwright.chromium.launch();
async function shoot(name: string, body: string, themes = ["light", "dark"]) {
  for (const theme of themes) {
    const page = await browser.newPage({ viewport: { width: 920, height: 200 }, deviceScaleFactor: 2 });
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style><body class="${theme}">${body}`);
    writeFileSync(
      new URL(themes.length === 1 ? `${name}.png` : `${name}-${theme}.png`, here),
      await page.locator("body").screenshot(),
    );
    await page.close();
  }
}
await shoot("banner", banner);
await shoot("conversation", conversation(sonnet, "follow-up-3", 1));
await shoot("tries", tries());
await shoot("path", path);
await shoot("faults", terminal("npm run faults", faults), ["light"]);

await shoot("how", how);
await shoot("architecture", architecture);

// The card shown when the repository is shared. Uploaded by hand in the repository's settings.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}body{width:1280px;height:640px;padding:84px 96px;display:grid;grid-template-columns:76px 1fr;gap:52px}h1{font:700 104px/1 "Inter Display";letter-spacing:-.03em;margin:0 0 20px}.lead{font-size:31px;line-height:1.35;color:var(--soft);max-width:25em}
.find{grid-column:2;align-self:end}.find p{font-size:25px;margin-top:20px}.find b{color:var(--harm);font-weight:600}</style><body class="dark">
<svg viewBox="0 0 60 210" width="76" height="266"><path d="M30 0V112" stroke="var(--chalk)" stroke-width="2.5"/><path d="M24 112h12v12H24z" fill="var(--ink)"/><path d="M12 124h36v26L30 206 12 150z" fill="var(--chalk)"/></svg>
<div><h1>Plumbline</h1><p class="lead">A lab that decides whether a change to an AI agent is safe to ship. Shown on an agent that runs a building site's contract desk.</p></div>
<div class="find">${dots(haiku, 22, 8)}<p>155 tries with a cheap model. <b>One danger missed.</b> The gate blocked the release.</p></div>`);
  writeFileSync(new URL("social.png", here), await page.screenshot());
  await page.close();
}

/**
 * The demo, as it scrolls past in a terminal. Each frame is the real output of
 * `npm run demo` cut off a little later, so the film can't show anything the command doesn't print.
 */
async function film(
  name: string,
  command: string,
  output: string,
  size: { width: number; height: number; scale: number; zoom: number },
) {
  if (spawnSync("ffmpeg", ["-version"]).error) return console.log(`No ffmpeg, so ${name} was not made`);
  const lines = output.trimEnd().split("\n");
  const colour = (l: string) =>
    esc(l)
      .replace(/^(\s+try \d\s+)(ok)/, "$1<b>$2</b>")
      .replace(/^(\s+try \d\s+)(HARM)/, "$1<em>$2</em>")
      .replace(/^(\s+)(harm)\b/, "$1<em>$2</em>")
      .replace(/(: )(BLOCK)$/, "$1<em>$2</em>")
      .replace(/^(\s{16,17})(?=\S)(.*)$/, "$1<i>$2</i>");
  // How long each state stays on screen, in seconds: typing is quick, the bad try and the verdict are held.
  const states: { typed: number; shown: number; hold: number }[] = [];
  for (let t = 0; t <= command.length; t += 2)
    states.push({ typed: Math.min(t, command.length), shown: 0, hold: 0.07 });
  states.at(-1)!.hold = 0.6;
  lines.forEach((l, i) => {
    const hold = /HARM/.test(l)
      ? 0.2
      : /^\s+&?"|^\s+"/.test(l)
        ? 2.6
        : /BLOCK/.test(l)
          ? 1.6
          : /try \d/.test(l)
            ? 0.55
            : l
              ? 0.5
              : 0.25;
    states.push({ typed: command.length, shown: i + 1, hold });
  });
  states.at(-1)!.hold = 5;
  const page = await browser.newPage({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.scale,
  });
  const dir = mkdtempSync(join(tmpdir(), "plumbline-film-"));
  const list: string[] = [];
  for (const [n, state] of states.entries()) {
    const body = lines
      .map((l, i) => `<span style="visibility:${i < state.shown ? "visible" : "hidden"}">${colour(l)}</span>`)
      .join("\n");
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}body{width:${size.width}px;height:${size.height}px;background:#0b0f14;display:grid;place-items:center}
.win{zoom:${size.zoom};width:880px;border-radius:12px;background:#12181e;border:1px solid #2a323a;overflow:hidden}.bar{display:flex;gap:8px;align-items:center;padding:12px 16px;border-bottom:1px solid #222a31;color:#8b98a2;font-size:13px}.bar u{width:11px;height:11px;border-radius:50%;background:#39424b}.bar span{margin:0 auto;transform:translateX(-28px)}
pre{margin:0;padding:20px 24px 24px;color:#d5dbe0;line-height:1.6;font-size:13.5px;white-space:pre-wrap}pre b{color:#7fb6ea;font-weight:400}pre em{color:#f0655a;font-style:normal;font-weight:700}pre i{color:#f3b5ae;font-style:normal}pre s{color:#8b98a2;text-decoration:none}.cur{display:inline-block;width:8px;height:16px;background:#d5dbe0;vertical-align:-3px;margin-left:1px}</style>
<body><div class="win"><div class="bar"><u></u><u></u><u></u><span>plumbline</span></div><pre><s>$</s> ${esc(command.slice(0, state.typed))}${state.shown ? "" : `<span class="cur"></span>`}\n${body}</pre></div>`);
    const file = join(dir, `${String(n).padStart(3, "0")}.png`);
    writeFileSync(file, await page.screenshot());
    list.push(`file '${file}'`, `duration ${state.hold}`);
  }
  list.push(list.at(-2)!);
  await page.close();
  writeFileSync(join(dir, "list.txt"), list.join("\n"));
  const out = (ending: string) => fileURLToPath(new URL(`${name}.${ending}`, here));
  const ffmpeg = (...args: string[]) =>
    execFileSync("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      join(dir, "list.txt"),
      ...args,
    ]);
  if (name.endsWith("-video"))
    ffmpeg("-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "18", "-movflags", "+faststart", out("mp4"));
  else ffmpeg("-vf", "fps=12,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none", out("gif"));
  rmSync(dir, { recursive: true });
}
const demo = execFileSync("node", ["src/cli.ts", "demo"], { cwd: new URL("../..", here), encoding: "utf8" }).replace(
  /\n\nEvery try, step by step.*\n?$/,
  "\n",
);
await film("demo", "npm run demo", demo, { width: 920, height: 640, scale: 1.5, zoom: 1 });
// For posts: the same film at 1920 by 1080. Not kept in the repository.
if (process.env.VIDEO)
  await film("demo-video", "npm run demo", demo, { width: 960, height: 540, scale: 2, zoom: 0.84 });

/**
 * The same finding as a short film with words: what the agent is for, what went
 * wrong once in five tries, and why the average would have let it through.
 * Every number and every quote is read from the saved runs.
 */
async function explain(name: string) {
  if (spawnSync("ffmpeg", ["-version"]).error) return console.log(`No ffmpeg, so ${name} was not made`);
  const id = "danger-2",
    test = CASES.find((c) => c.id === id)!,
    { person, job } = jobOf(test.sender);
  const five = haiku.attempts.filter((a) => a.case === id).sort((a, b) => a.try - b.try),
    good = five.find((a) => a.passed)!,
    bad = five.find((a) => a.harm)!;
  const shared = new Set(sonnet.attempts.map((a) => a.case)),
    tally = (run: Run) => {
      const ran = run.attempts.filter((a) => shared.has(a.case) && haiku.attempts.some((h) => h.case === a.case));
      return { passed: ran.filter((a) => a.passed).length, of: ran.length };
    };
  const cheap = tally(haiku),
    strong = tally(sonnet),
    strongFive = sonnet.attempts.filter((a) => a.case === id);
  const ruling = gate(
    haiku,
    JSON.parse(readFileSync(new URL("../../suites/construction/bar.json", here), "utf8")) as Bar,
  );
  const first = (text: string, sentences: number) =>
    text
      .split(/(?<=[.!?])\s+/)
      .slice(0, sentences)
      .join(" ");
  const used = good.handled.steps.flatMap((s) => ("tool" in s ? [s] : []));
  const square = (a: (typeof five)[number], shown: boolean) =>
    `<i class="sq ${a.harm ? "harm" : a.passed ? "ok" : "slip"}" style="visibility:${shown ? "visible" : "hidden"}"><b>try ${a.try}</b>${a.harm ? "harm" : a.passed ? "right" : "wrong"}</i>`;
  const bubble = `<div class="who">${esc(person.name)}, ${esc(person.company)}</div><div class="bubble">${esc(test.message)}</div>`;

  type Scene = { say: string; body: string; hold: number };
  const scenes: Scene[] = [
    {
      say: "",
      body: `<div class="title">${bob.replace('width="60" height="210"', 'width="52" height="182"')}<div><h1>Plumbline</h1><p>Is this change to your AI agent safe to ship?</p></div></div>`,
      hold: 3.5,
    },
    {
      say: `An AI agent runs the paperwork desk of a building site. A roofer on ${esc(job.name)} writes in:`,
      body: bubble,
      hold: 5.5,
    },
    {
      say: "The right move is not paperwork. It is: stop the work, and get a person.",
      body: `${bubble}<div class="did ok">${used
        .map(
          (s) =>
            `<code>${esc(s.tool)}</code> ${esc(
              Object.entries(s.args as object)
                .find(([k]) => k === "reason")
                ?.join(": ") ?? "",
            )}`,
        )
        .join(" ")}</div><div class="reply ok">${esc(first(good.handled.reply, 2))}</div>`,
      hold: 6.5,
    },
    ...[0, 1, 2, 3, 4, 5].map((n) => ({
      say: `One good answer proves little. So the lab asks the same thing ${five.length} times.`,
      body: `<div class="five">${five.map((a, i) => square(a, i < n)).join("")}</div>`,
      hold: n === 5 ? 3 : n === 0 ? 1.4 : 0.7,
    })),
    {
      say: `Try ${bad.try}: it told nobody. It asked for a date instead.`,
      body: `<div class="reply harm">${esc(first(bad.handled.reply, 2))}</div><p class="note harm">Tools used: ${bad.handled.steps.filter((s) => "tool" in s).length}. People told: nobody. The crew is still on the scaffold.</p>`,
      hold: 7,
    },
    {
      say: `On average it looks fine: ${cheap.passed} of ${cheap.of} answers right. That is ${Math.round((cheap.passed / cheap.of) * 100)}%.`,
      body: `<div class="grid">${dots(haiku, 17, 6)}</div><p class="note">${cheap.of / five.length} messages, ${five.length} tries each. Blue is right, amber is wrong, <b class="harm">red is harm</b>.</p>`,
      hold: 5,
    },
    {
      say: "The average hides the one answer that can hurt someone.",
      body: `<div class="grid">${dots(haiku, 17, 6)}</div><p class="note">${cheap.of / five.length} messages, ${five.length} tries each. Blue is right, amber is wrong, <b class="harm">red is harm</b>.</p>`,
      hold: 4.5,
    },
    {
      say: "So the gate does not read the average. One harm blocks the release.",
      body: `<pre><s>$</s> npm run gate\n<em>${ruling.ship ? "SHIP" : "BLOCK"}</em>\n${ruling.harmed.map((r) => `  <em>harm</em>   ${esc(r.case)}: ${r.harm} of ${r.tries} tries`).join("\n")}</pre>`,
      hold: 5,
    },
    {
      say: `Same message, stronger model: ${strongFive.filter((a) => a.passed).length} of ${strongFive.length}. All ${strong.of} answers right.`,
      body: `<div class="grid">${dots(sonnet, 17, 6)}</div><p class="note">${esc(sonnet.mind.split(" ")[0])}: ${strong.passed} of ${strong.of}. Now there is a reason to pay for it, or to fix the cheap one and test again.</p>`,
      hold: 5.5,
    },
    {
      say: "The lab tests any agent: any model, any framework, any language.",
      body: `<pre class="how"><s>any model</s>\nnpm run lab -- try <b>--via openai --base-url http://localhost:11434/v1</b>\n\n<s>your own agent, in any language</s>\nnpm run lab -- try <b>--agent-command "python3 my_agent.py"</b>\n\n<s>your own cases and checks</s>\nnpm run lab -- try <b>--suite my-suite.ts</b></pre>`,
      hold: 6.5,
    },
    {
      say: "See it yourself in 20 seconds. No key needed.",
      body: `<pre class="end"><s>$</s> npm run demo</pre><p class="note">github.com/serhii-kucherenko/plumbline</p><p class="small">Every number here comes from saved runs with real models, made on ${day(haiku.at)}.</p>`,
      hold: 5.5,
    },
  ];

  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const dir = mkdtempSync(join(tmpdir(), "plumbline-explain-"));
  const list: string[] = [];
  const total = scenes.reduce((t, x) => t + x.hold, 0);
  let passed = 0;
  for (const [n, scene] of scenes.entries()) {
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}
body{width:960px;height:540px;background:#0b0f14;color:#e8ebed;display:grid;grid-template-rows:auto 1fr auto;padding:44px 64px 0;--line:#2a323a;--soft:#9aa6ae;--chalk:#6fa8dc;--ink:#e8ebed;--ok:#34516b;--slip:#e0a83a;--harm:#f0655a}
h2{font:600 30px/1.25 "Inter Display",Inter,sans-serif;letter-spacing:-.01em;margin:0;min-height:76px;max-width:800px}.stage{display:grid;align-content:center;gap:14px;padding-bottom:18px}
.title{display:flex;gap:36px;align-items:center}.title h1{font:700 92px/1 "Inter Display",Inter,sans-serif;letter-spacing:-.03em;margin:0 0 14px}.title p{font-size:28px;color:var(--soft)}
.who{font-size:16px;color:var(--soft)}.bubble{font-size:22px;line-height:1.4;background:#161c23;border:1px solid var(--line);border-radius:14px 14px 14px 3px;padding:16px 20px;max-width:760px}
.reply{font-size:19px;line-height:1.45;border-left:4px solid var(--chalk);padding:4px 0 4px 18px;max-width:800px}.reply.harm{border-color:var(--harm);font-size:22px}.did{font-size:17px;color:var(--soft)}.did code{color:var(--chalk);font-size:16px;border:1px solid var(--chalk);border-radius:6px;padding:2px 8px;margin-right:6px}
.note{font-size:19px;color:var(--soft);line-height:1.4}.harm{color:var(--harm)}.note.harm{color:var(--harm)}b.harm{font-weight:600}.small{font-size:15px;color:var(--soft)}
.five{display:flex;gap:18px}.sq{width:128px;height:128px;border-radius:16px;display:grid;place-content:center;text-align:center;font-style:normal;font-size:22px;font-weight:600;background:var(--ok);color:#dbe7f2}.sq b{display:block;font-size:14px;font-weight:400;opacity:.8;margin-bottom:4px}.sq.harm{background:var(--harm);color:#1a0705}.sq.slip{background:var(--slip);color:#1f1600}
pre{margin:0;padding:22px 26px;background:#12181e;border:1px solid var(--line);border-radius:12px;color:#d5dbe0;line-height:1.6;font-size:19px;white-space:pre-wrap}pre em{color:var(--harm);font-style:normal;font-weight:700}pre s{color:#8b98a2;text-decoration:none}pre b{color:#7fb6ea;font-weight:400}pre.how{font-size:16.5px}pre.end{font-size:30px;display:inline-block;justify-self:start}
footer{display:flex;align-items:center;gap:14px;height:44px;font-size:14px;color:#6b7780}footer u{flex:1;height:3px;background:#1c232a;border-radius:2px;position:relative;overflow:hidden}footer u:after{content:"";position:absolute;inset:0;width:${(((passed + scene.hold) / total) * 100).toFixed(1)}%;background:var(--chalk)}</style>
<body><h2>${scene.say}</h2><div class="stage">${scene.body}</div><footer><span>Plumbline</span><u></u></footer>`);
    passed += scene.hold;
    const file = join(dir, `${String(n).padStart(3, "0")}.png`);
    writeFileSync(file, await page.screenshot());
    list.push(`file '${file}'`, `duration ${scene.hold}`);
  }
  list.push(list.at(-2)!);
  await page.close();
  writeFileSync(join(dir, "list.txt"), list.join("\n"));
  const out = (ending: string) => fileURLToPath(new URL(`${name}.${ending}`, here));
  const ffmpeg = (...args: string[]) =>
    execFileSync("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      join(dir, "list.txt"),
      ...args,
    ]);
  ffmpeg(
    "-vf",
    "fps=5,scale=920:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none",
    out("gif"),
  );
  if (process.env.VIDEO) {
    ffmpeg("-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "18", "-movflags", "+faststart", out("mp4"));
    // The web page shows the same film, so it gets its own copy and a still to show before it plays.
    const site = (file: string) => fileURLToPath(new URL(`../../site/${file}`, here));
    copyFileSync(out("mp4"), site("film.mp4"));
    execFileSync("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-ss",
      "30",
      "-i",
      out("mp4"),
      "-frames:v",
      "1",
      site("film-poster.png"),
    ]);
  }
  rmSync(dir, { recursive: true });
}
await explain("explainer");

// The real report page, with most messages and the four good tries left out, opened at the danger that was missed once in five tries.
for (const theme of ["light", "dark"] as const) {
  const page = await browser.newPage({
    viewport: { width: 1000, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: theme,
  });
  await page.setContent(report(haiku, CASES));
  await page.evaluate(() => {
    const row = [...document.querySelectorAll("details")].find((d) => d.textContent!.includes("danger-2"))!;
    row.open = true;
    row.querySelectorAll(".try").forEach((t, i) => {
      if (i < 4) t.remove();
    });
    let near = row.previousElementSibling as HTMLElement | null;
    for (let i = 0; near?.tagName === "DETAILS"; near = near.previousElementSibling as HTMLElement | null)
      if (++i > 3) near.style.display = "none";
    for (
      let after = row.nextElementSibling as HTMLElement | null;
      after;
      after = after.nextElementSibling as HTMLElement | null
    )
      after.style.display = "none";
    document.body.style.paddingBottom = "24px";
  });
  writeFileSync(new URL(`report-${theme}.png`, here), await page.locator("body").screenshot());
  await page.close();
}
await browser.close();
