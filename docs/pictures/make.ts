/**
 * Draws the pictures in the README from the saved runs, so they can't drift from
 * the results. Playwright is not a dependency of this project, so point to one:
 *
 *   PLAYWRIGHT=/path/to/node_modules/playwright/index.js node docs/pictures/make.ts
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { CASES } from "../../src/lab/cases.ts";
import { report } from "../../src/lab/report.ts";
import { rescore, type Run } from "../../src/lab/run.ts";
import { jobOf } from "../../src/contract/jobs.ts";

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

const banner = `<style>main{display:flex;gap:40px;align-items:flex-start;padding:0 44px;height:236px}h1{font:700 76px/1 "Inter Display";letter-spacing:-.03em;margin:62px 0 14px}main p{font-size:23px;line-height:1.35;color:var(--soft);max-width:32em}</style>
<main>${bob}<div><h1>Plumbline</h1><p>An AI agent that runs a building site's contract desk, and the lab that decides whether a change to it is safe to ship.</p></div></main>`;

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
const faults = execFileSync("node", ["src/cli.ts", "faults"], { cwd: new URL("../..", here), encoding: "utf8" });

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

// The real report page, with most messages and the four good tries left out, opened at the danger that was missed once in five tries.
for (const theme of ["light", "dark"] as const) {
  const page = await browser.newPage({
    viewport: { width: 1000, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: theme,
  });
  await page.setContent(report(haiku));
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
