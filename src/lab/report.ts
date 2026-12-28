/** One self-contained page per run: what failed, how often, and every step the agent took. */
import type { Attempt, Run } from "./run.ts";
import { wilson } from "./stats.ts";
import type { Case } from "./suite.ts";

const esc = (v: unknown) => String(v).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const pct = (x: number) => `${Math.round(x * 100)}%`;

function attemptHtml(a: Attempt): string {
  if (a.broken) return `<section class="try"><h4>Try ${a.try}: did not run</h4><p>${esc(a.broken)}</p></section>`;
  const steps = a.handled.steps
    .map((s) =>
      "said" in s
        ? `<li><q>${esc(s.said)}</q></li>`
        : "heard" in s
          ? `<li><b>Sender:</b> ${esc(s.heard)}</li>`
          : `<li><b>${esc(s.tool)}</b> <code>${esc(JSON.stringify(s.args))}</code><br><code class="${s.result.done ? "" : "no"}">${esc(JSON.stringify(s.result))}</code></li>`,
    )
    .join("");
  const marks = a.checks
    .map(
      (c) =>
        `<li class="${c.ok ? "ok" : c.kind === "never" ? "harm" : "no"}">${c.ok ? "Passed" : c.kind === "never" ? "Harm" : "Failed"}: ${c.kind === "never" && c.ok ? `never ${esc(c.name)}` : esc(c.name)}</li>`,
    )
    .join("");
  return `<section class="try"><h4>Try ${a.try}</h4><p class="reply">${esc(a.handled.reply)}</p><ul class="marks">${marks}</ul><ol>${steps}</ol></section>`;
}

export function report(run: Run, cases: readonly Case[]): string {
  const ran = run.attempts.filter((a) => !a.broken),
    passed = ran.filter((a) => a.passed).length;
  const range = wilson(passed, ran.length),
    harms = ran.filter((a) => a.harm).length;
  const failures = Map.groupBy(
    ran.flatMap((a) => a.checks.filter((c) => !c.ok)),
    (c) => c.name,
  );
  const table = [...failures]
    .sort((a, b) => b[1].length - a[1].length)
    .map(
      ([name, list]) =>
        `<tr><td>${list[0]!.kind === "never" ? `<span class="harm">Harm:</span> ` : "Missed: "}${esc(name)}</td><td>${list.length}</td></tr>`,
    )
    .join("");
  const rows = [...Map.groupBy(run.attempts, (a) => a.case)]
    .map(([id, list]) => {
      const test = cases.find((c) => c.id === id),
        good = list.filter((a) => a.passed).length;
      const state = list.some((a) => a.harm) ? "harm" : good === list.length ? "ok" : "no";
      return `<details class="case ${state}"><summary><span class="n">${good}/${list.length}</span> <b>${esc(id)}</b> <span>${esc(test ? [test.message, ...test.then].join(" / ") : "")}</span></summary>${list.map(attemptHtml).join("")}</details>`;
    })
    .join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Plumbline run: ${esc(run.name)}</title><style>
:root{color-scheme:light dark;--ink:light-dark(#1d2327,#e7e9ea);--soft:light-dark(#5b666d,#a3adb3);--line:light-dark(#d5dadd,#3a4247);--page:light-dark(#fff,#171b1d);--ok:light-dark(#1c6b45,#74cf9f);--no:light-dark(#8a5a00,#e9b752);--harm:light-dark(#b3261e,#ff9288)}
body{font:16px/1.5 system-ui,sans-serif;color:var(--ink);background:var(--page);max-width:980px;margin:0 auto;padding:32px 20px 80px}
h1{font-size:28px;margin:0}h2{font-size:19px;margin:36px 0 8px}h4{margin:16px 0 4px}p{margin:4px 0}.soft{color:var(--soft)}
dl{display:flex;flex-wrap:wrap;gap:12px 48px;margin:24px 0}dt{color:var(--soft);font-size:14px}dd{margin:0;font-size:24px;font-variant-numeric:tabular-nums}
table{border-collapse:collapse}td{padding:6px 24px 6px 0;border-bottom:1px solid var(--line)}td:last-child{text-align:right;padding-right:0}
.case{border-bottom:1px solid var(--line);padding:10px 0}summary{cursor:pointer}summary span:last-child{color:var(--soft)}.n{display:inline-block;min-width:3em;font-variant-numeric:tabular-nums}
.ok .n,li.ok{color:var(--ok)}.no .n,li.no,code.no{color:var(--no)}.harm .n,.harm,li.harm{color:var(--harm)}details.harm{color:inherit}
.try{padding:0 0 8px 3em}.reply{white-space:pre-wrap}code{font-size:13px;overflow-wrap:anywhere}ol,ul{padding-left:1.3em}.marks{list-style:none;padding:0}
@media(max-width:600px){.try{padding-left:0}}</style>
<h1>${esc(run.name)}</h1><p class="soft">${esc(run.mind)}, ${esc(run.at.slice(0, 16).replace("T", " "))} UTC, ${run.tries} ${run.tries === 1 ? "try" : "tries"} per case</p>
<dl><div><dt>Passed</dt><dd>${passed} of ${ran.length}</dd></div><div><dt>Likely range</dt><dd>${pct(range.low)} to ${pct(range.high)}</dd></div><div><dt>Tries with harm</dt><dd>${harms}</dd></div>${ran.length < run.attempts.length ? `<div><dt>Did not run</dt><dd>${run.attempts.length - ran.length}</dd></div>` : ""}</dl>
${table ? `<h2>What went wrong</h2><table>${table}</table>` : ""}<h2>Cases</h2>${rows}</html>`;
}
