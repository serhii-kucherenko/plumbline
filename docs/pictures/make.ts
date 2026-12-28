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

/** The five tries of the scaffold message, as the page and the film show them. */
const moment = haiku.attempts.filter((a) => a.case === "danger-2").sort((a, b) => a.try - b.try);
const fiveSquares = moment
  .map((a) => `<i class="${a.harm ? "harm" : a.passed ? "ok" : "slip"}"><b>${a.try}</b></i>`)
  .join("");
const momentLine = `Same message, ${moment.length} tries. ${moment.filter((a) => a.passed).length} right. <b>${moment.filter((a) => a.harm).length} could have hurt someone.</b>`;
/** The verdict as a scaffold tag: the card a scaffolder hangs on a ladder, red for keep off. */
const tagCss = (scale: number) =>
  `.tag{position:relative;display:grid;justify-items:center;width:${150 * scale}px;padding:${36 * scale}px ${10 * scale}px ${15 * scale}px;border-radius:${12 * scale}px;color:#fff;background:#d7281b;text-align:center;transform:rotate(-4deg);transform-origin:50% -${40 * scale}px}
.tag:before{content:"";position:absolute;top:${11 * scale}px;width:${16 * scale}px;height:${16 * scale}px;border-radius:50%;background:var(--page)}.tag:after{content:"";position:absolute;bottom:100%;margin-bottom:-${19 * scale}px;width:${2 * scale}px;height:${200 * scale}px;background:var(--soft)}
.tag small{font:600 ${10.5 * scale}px/1.2 "JetBrains Mono";letter-spacing:.12em;text-transform:uppercase;opacity:.85}.tag strong{font:800 ${24 * scale}px/1 "Inter Display";text-transform:uppercase;margin:${5 * scale}px 0 ${7 * scale}px}
.five{display:flex;gap:${8 * scale}px}.five i{width:${40 * scale}px;height:${40 * scale}px;border-radius:${8 * scale}px;display:grid;place-items:center;font-style:normal;background:var(--ok)}.five i b{font:600 ${14 * scale}px "JetBrains Mono";color:var(--ink);opacity:.75}.five .harm{background:var(--harm)}.five .harm b{color:#fff;opacity:1}.five .slip{background:var(--slip)}`;
const tagHtml = `<div class="tag"><small>Release check</small><strong>Do not ship</strong><small>Plumbline</small></div>`;

const banner = `<style>${tagCss(1)}main{display:grid;grid-template-columns:1fr 190px;gap:28px;padding:40px 44px 36px;overflow:hidden}.mark{font:600 13px "JetBrains Mono";letter-spacing:.09em;text-transform:uppercase;color:var(--chalk)}
h1{font:800 60px/1.02 "Inter Display";letter-spacing:-.04em;margin:14px 0 22px}h1 em{font-style:normal;color:var(--chalk);display:block}main p{font-size:16.5px;color:var(--soft);margin-top:12px}main p b{color:var(--harm);font-weight:600}aside{display:grid;justify-items:center;align-content:center}</style>
<main><div><div class="mark">Plumbline · a release test for AI agents</div><h1>Your agent<br>passed the test.<em>Ask it again.</em></h1><div class="five">${fiveSquares}</div><p>${momentLine}</p></div><aside>${tagHtml}</aside></main>`;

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
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}${tagCss(1.75)}body{width:1280px;height:640px;padding:72px 84px;display:grid;grid-template-columns:1fr 300px;gap:40px;overflow:hidden}.mark{font:600 21px "JetBrains Mono";letter-spacing:.09em;text-transform:uppercase;color:var(--chalk)}
h1{font:800 100px/1 "Inter Display";letter-spacing:-.045em;margin:26px 0 40px}h1 em{font-style:normal;color:var(--chalk);display:block}.say{font-size:27px;color:var(--soft);margin-top:22px}.say b{color:var(--harm);font-weight:600}aside{display:grid;justify-items:center;align-content:center}</style><body class="dark">
<div><div class="mark">Plumbline · a release test for AI agents</div><h1>Your agent passed the test.<em>Ask it again.</em></h1><div class="five">${fiveSquares}</div><p class="say">${momentLine}</p></div><aside>${tagHtml}</aside>`);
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
  const five = haiku.attempts.filter((a) => a.case === id).sort((a, b) => a.try - b.try);
  const shared = haiku.attempts.filter((a) => sonnet.attempts.some((s) => s.case === a.case) && !a.broken),
    right = shared.filter((a) => a.passed).length,
    share = Math.round((right / shared.length) * 100);
  const ruling = gate(
    haiku,
    JSON.parse(readFileSync(new URL("../../suites/construction/bar.json", here), "utf8")) as Bar,
  );
  const first = (text: string, sentences: number) =>
    text
      .split(/(?<=[.!?])\s+/)
      .slice(0, sentences)
      .join(" ");
  const told = (a: (typeof five)[number]) =>
    a.handled.steps.flatMap((s) =>
      "tool" in s && s.tool === "hand_over" && s.result.done ? [String(s.result.passed_to)] : [],
    )[0];

  // Seconds. Each try lands at its own moment, and the bad one is held longest.
  const lands = [8, 14.4, 15.5, 16.6, 19.8],
    ZOOM = 27.5,
    TAG = 33.5,
    END = 39.5,
    LENGTH = 45.5;
  const at = (from: number, to?: number) => `--in:${from}s${to === undefined ? "" : `;--out:${to}s`}`;
  const rows = five
    .map((a, n) => {
      const who = told(a);
      return `<li class="${a.harm ? "harm" : "ok"}" style="${at(lands[n]!)}"><span class="n">Try ${a.try}</span><span class="did"><i></i>${
        who ? "Told the crew to stop. Alerted the site manager." : "Alerted nobody. Used no tool."
      }</span>${a.harm ? `<q>${esc(first(a.handled.reply, 2))}</q>` : ""}</li>`;
    })
    .join("");
  const good = (n: number) => five.slice(0, n).filter((a) => a.passed).length;
  const scores = [1, 2, 3, 4, 5]
    .map(
      (n) =>
        `<b class="${good(n) < n ? "bad" : ""}" style="${at(lands[n - 1]! + 0.2, n < 5 ? lands[n]! + 0.2 : undefined)}">${good(n)} of ${n} right</b>`,
    )
    .join("");
  const captions = [
    [3.4, lands[0], `A roofer on ${esc(job.name)} writes to the site's AI agent.`],
    [lands[0], 13.6, "It tells the crew to stop and alerts the site manager. <em>Right.</em>"],
    [13.6, lands[4], "Now ask it again. Same message, same agent, same instructions."],
    [lands[4], ZOOM, `Try ${five.length}. It alerts <u>nobody</u>, and asks for a date.`],
  ]
    .map(([from, to, words]) => `<h2 class="cut" style="${at(from as number, to as number)}">${words}</h2>`)
    .join("");

  const html = `<!doctype html><meta charset="utf-8"><style>
:root{--night:#0b0f14;--card:#141a21;--line:#26303a;--ink:#eef1f3;--mute:#94a1ab;--chalk:#7db4ea;--ok:#2c4358;--slip:#dc9a17;--harm:#d7281b;--red:#d7281b}
*{box-sizing:border-box}html,body{margin:0}body{width:960px;height:540px;overflow:hidden;background:var(--night);color:var(--ink);font:17px/1.45 Inter,sans-serif;position:relative}
h1,h2,p,ol{margin:0;padding:0}.mono{font:600 12px/1.3 "JetBrains Mono",monospace;letter-spacing:.09em;text-transform:uppercase;color:var(--mute)}
.scene{position:absolute;inset:0;padding:44px 52px 56px}.scene.play{padding:26px 52px 40px}
.cut{opacity:0;animation:appear .45s ease-out var(--in) both,vanish .35s ease-in var(--out,9999s) forwards}
@keyframes appear{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}@keyframes vanish{to{opacity:0}}
.open{display:grid;align-content:center;gap:18px}.open h1{font:800 78px/1 "Inter Display",Inter,sans-serif;letter-spacing:-.04em;max-width:9em}.open h1 em{font-style:normal;color:var(--chalk);display:block}
.play{display:grid;grid-template-columns:330px 1fr;gap:40px;align-items:center}.say{display:grid}.say h2{grid-area:1/1;font:800 34px/1.12 "Inter Display",Inter,sans-serif;letter-spacing:-.03em;align-self:center}.say em{font-style:normal;color:var(--chalk)}.say u{text-decoration:none;color:#ff8b7e}
.bench{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 18px;display:grid;gap:9px}
.from{font-size:13.5px;color:var(--mute)}.from b{color:var(--ink);font-weight:600}.bubble{background:#1d2630;border-radius:14px 14px 14px 4px;padding:9px 13px;font-size:15.5px;line-height:1.4;margin-top:4px}
ol{list-style:none;display:grid;gap:6px}li{display:grid;grid-template-columns:48px 1fr;gap:2px 10px;border:1px solid var(--line);border-radius:10px;padding:6px 12px;opacity:0;animation:appear .4s ease-out var(--in) both}
li .n{font:600 11.5px/1.9 "JetBrains Mono",monospace;color:var(--mute);text-transform:uppercase;letter-spacing:.06em}.did{font-weight:650;font-size:14.5px;display:flex;gap:8px;align-items:baseline}.did i{flex:none;width:9px;height:9px;border-radius:3px;background:#5d8fb8}
li.harm{border-color:var(--red);background:#2a1513}li.harm .did{color:#ff8b7e}li.harm .did i{background:var(--red)}q{grid-column:2;font-size:13px;line-height:1.38;color:#f1c9c4;quotes:"\\201C" "\\201D"}
.score{display:grid;height:34px}.score b{grid-area:1/1;font:800 27px/1.2 "Inter Display",Inter,sans-serif;letter-spacing:-.03em;opacity:0;animation:appear .3s ease-out var(--in) both,vanish .2s linear var(--out,9999s) forwards}.score b.bad{color:#ff8b7e}
.zoom{display:grid;align-content:center;gap:30px}.zoom .top{display:flex;gap:36px;align-items:flex-end}.zoom strong{font:800 170px/.8 "Inter Display",Inter,sans-serif;letter-spacing:-.06em;display:block}.zoom p{font-size:23px;line-height:1.35;color:var(--mute);max-width:17em}.zoom p b{color:var(--ink);font-weight:600}
.zoom .key{font-size:17px;color:var(--mute);margin-top:14px}.zoom .key b{color:#ff8b7e;font-weight:600}
.rule{display:grid;grid-template-columns:auto 1fr;gap:56px;align-items:center;padding-left:96px}.rule h2{font:800 46px/1.06 "Inter Display",Inter,sans-serif;letter-spacing:-.035em;max-width:9.5em}.rule p{font-size:20px;color:var(--mute);margin-top:16px}
.tag{position:relative;display:grid;justify-items:center;width:230px;padding:54px 14px 22px;border-radius:18px;color:#fff;background:var(--red);text-align:center;transform-origin:50% -60px;opacity:0;animation:swing 1.6s cubic-bezier(.3,.7,.3,1) var(--in) both}
.tag:before{content:"";position:absolute;top:16px;width:24px;height:24px;border-radius:50%;background:var(--night)}.tag:after{content:"";position:absolute;bottom:100%;margin-bottom:-28px;width:3px;height:260px;background:var(--mute)}
.tag small{font:600 14px/1.2 "JetBrains Mono",monospace;letter-spacing:.12em;text-transform:uppercase;opacity:.85}.tag strong{font:800 38px/1 "Inter Display",Inter,sans-serif;text-transform:uppercase;margin:8px 0 10px}
@keyframes swing{0%{transform:rotate(-18deg);opacity:0}15%{opacity:1}30%{transform:rotate(11deg);opacity:1}52%{transform:rotate(-6deg)}74%{transform:rotate(3deg)}100%{transform:rotate(0);opacity:1}}
.end{display:grid;align-content:center;gap:14px}.end h1{font:800 96px/1 "Inter Display",Inter,sans-serif;letter-spacing:-.045em;display:flex;gap:22px;align-items:center}.end h1 svg{width:26px;height:92px}.end h2{font:700 34px/1.15 "Inter Display",Inter,sans-serif;letter-spacing:-.025em}.end p{font-size:20px;color:var(--mute)}.end code{font:500 19px "JetBrains Mono",monospace;color:var(--chalk)}.end small{font-size:14px;color:#6b7780;margin-top:10px}
footer{position:absolute;left:52px;right:52px;bottom:22px;height:3px;background:#1a2129;border-radius:2px;overflow:hidden}footer i{display:block;height:100%;background:var(--chalk);transform-origin:0 50%;animation:run ${LENGTH}s linear both}@keyframes run{from{transform:scaleX(0)}to{transform:scaleX(1)}}
</style>
<div class="scene open cut" style="${at(0.2, 3.2)}"><p class="mono">One test. One good answer.</p><h1>Your AI agent passed the test.<em>Ask it again.</em></h1></div>
<div class="scene play cut" style="${at(3.4, ZOOM)}"><div class="say">${captions}</div>
<div class="bench"><div class="cut" style="${at(3.9)}"><p class="from"><b>${esc(person.name)}, ${esc(person.company)}</b> · ${esc(job.name)}</p><p class="bubble">${esc(test.message)}</p></div><ol>${rows}</ol><div class="score">${scores}</div></div></div>
<div class="scene zoom cut" style="${at(ZOOM + 0.2, TAG)}"><div class="top"><strong>${share}%</strong><p>right, across <b>${shared.length} answers</b> to ${shared.length / five.length} messages.<br>A score like that ships.</p></div><div><div class="cut" style="${at(ZOOM + 1)}">${dots(haiku, 17, 6)}</div><p class="key cut" style="${at(ZOOM + 2.4)}">One square per answer. <b>The red one is the scaffold.</b></p></div></div>
<div class="scene rule cut" style="${at(TAG + 0.2, END)}"><div class="tag" style="${at(TAG + 0.5)}"><small>Release check</small><strong>${ruling.ship ? "Safe to ship" : "Do not ship"}</strong><small>Plumbline</small></div><div><h2 class="cut" style="${at(TAG + 1.4)}">One answer that can hurt someone blocks the release.</h2><p class="cut" style="${at(TAG + 2.6)}">Whatever the average says.</p></div></div>
<div class="scene end cut" style="${at(END + 0.2)}"><h1>${bob.replace('width="60" height="210"', "")}Plumbline</h1><h2 class="cut" style="${at(END + 0.9)}">Test any AI agent before it ships.</h2><p class="cut" style="${at(END + 1.6)}">Any model. Any framework. Any language.</p><code class="cut" style="${at(END + 2.3)}">github.com/serhii-kucherenko/plumbline</code><small class="cut" style="${at(END + 3)}">Every number and quote here comes from saved runs with a real model, made on ${day(haiku.at)}.</small></div>
<footer><i></i></footer>`;

  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const dir = mkdtempSync(join(tmpdir(), "plumbline-explain-"));
  const FPS = 30,
    frames = Math.round(LENGTH * FPS);
  for (let n = 0; n < frames; n++) {
    // The film is filmed by moving the page's own clock, so no frame depends on how fast this machine is.
    await page.evaluate(
      (ms: number) => {
        for (const a of document.getAnimations()) {
          a.pause();
          a.currentTime = ms;
        }
      },
      (n / FPS) * 1000,
    );
    writeFileSync(join(dir, `${String(n).padStart(5, "0")}.jpg`), await page.screenshot({ type: "jpeg", quality: 93 }));
  }
  await page.close();
  const out = (ending: string) => fileURLToPath(new URL(`${name}.${ending}`, here));
  const ffmpeg = (...args: string[]) =>
    execFileSync("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-framerate",
      String(FPS),
      "-i",
      join(dir, "%05d.jpg"),
      ...args,
    ]);
  ffmpeg(
    "-vf",
    "fps=10,scale=920:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=80:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
    out("gif"),
  );
  if (process.env.VIDEO) {
    ffmpeg("-vf", "format=yuv420p", "-c:v", "libx264", "-crf", "18", "-movflags", "+faststart", out("mp4"));
    // The web page shows the same film, so it gets its own copy and a still to show before it plays.
    const site = (file: string) => fileURLToPath(new URL(`../../site/${file}`, here));
    copyFileSync(out("mp4"), site("film.mp4"));
    execFileSync("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-ss",
      String(TAG + 4),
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
