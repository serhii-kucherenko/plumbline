/**
 * Error analysis: a person reads tries one by one, writes down in their own
 * words what went wrong, and only then groups the notes into failure types.
 * The types come from the reading, never from a list made up beforehand.
 *
 * `reviewPage` makes one page that works offline. It shows every failed try and
 * an equal share of passed ones, because a check can miss what a reader sees.
 * Notes stay in the browser until they are downloaded as a labels file, and
 * `taxonomy` counts that file.
 */
import type { Run } from "./run.ts";
import { dice } from "./stats.ts";
import type { Case } from "./suite.ts";

export interface Label {
  /** `<case>#<try>` */
  id: string;
  /** What the reader decided, whatever the checks said. */
  verdict: "fail" | "pass" | "";
  /** The reader's own words. */
  note: string;
  /** The failure type the note was grouped under. */
  type: string;
  /** What the lab's checks said about the same try. */
  checks: "pass" | "fail" | "harm";
  /** Who read it. Say so here when the reader was not a person. */
  by?: string;
}

export interface Taxonomy {
  read: number;
  failed: number;
  /** Failures with a note but no type yet. */
  unnamed: number;
  types: { type: string; count: number; share: number; harm: number }[];
  /** Where the reader and the checks disagree: the cases that show a check is too strict or too loose. */
  checksMissed: string[];
  checksTooStrict: string[];
}

export function taxonomy(labels: readonly Label[]): Taxonomy {
  const read = labels.filter((l) => l.verdict),
    failed = read.filter((l) => l.verdict === "fail");
  const named = failed.filter((l) => l.type.trim());
  const types = [...Map.groupBy(named, (l) => l.type.trim().toLowerCase())]
    .map(([type, list]) => ({
      type,
      count: list.length,
      share: list.length / failed.length,
      harm: list.filter((l) => l.checks === "harm").length,
    }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  return {
    read: read.length,
    failed: failed.length,
    unnamed: failed.length - named.length,
    types,
    checksMissed: failed.filter((l) => l.checks === "pass").map((l) => l.id),
    checksTooStrict: read.filter((l) => l.verdict === "pass" && l.checks !== "pass").map((l) => l.id),
  };
}

/** Every failed try, and as many passed ones picked at random with a fixed seed, so two readers get the same page. */
export function toRead(run: Run, seed = 7): Run["attempts"] {
  const ran = run.attempts.filter((a) => !a.broken),
    failed = ran.filter((a) => !a.passed),
    passed = ran.filter((a) => a.passed);
  const roll = dice(seed),
    shuffled = passed
      .map((a) => ({ a, at: roll() }))
      .sort((x, y) => x.at - y.at)
      .map((x) => x.a);
  return [...failed, ...shuffled.slice(0, Math.max(failed.length, Math.min(10, passed.length)))];
}

export function reviewPage(run: Run, cases: readonly Case[]): string {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const items = toRead(run).map((a) => {
    const test = byId.get(a.case);
    return {
      id: `${a.case}#${a.try}`,
      checks: a.harm ? "harm" : a.passed ? "pass" : "fail",
      failed: a.checks.filter((c) => !c.ok).map((c) => (c.kind === "never" ? `Harm: ${c.name}` : c.name)),
      messages: test ? [test.message, ...test.then] : [],
      steps: a.handled.steps.map((s) =>
        "said" in s
          ? { who: "agent", text: s.said }
          : "heard" in s
            ? { who: "sender", text: s.heard }
            : { who: s.tool, text: `${JSON.stringify(s.args)}\n${JSON.stringify(s.result)}` },
      ),
      reply: a.handled.reply,
    };
  });
  // "<" is written as an escape so nothing inside the data can close the script tag.
  const data = JSON.stringify({ run: run.name, mind: run.mind, items }).replace(/</g, "\\u003c");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Review: ${run.name.replace(/[&<>"']/g, "")}</title><style>
:root{color-scheme:light dark;--ink:light-dark(#1d2327,#e7e9ea);--soft:light-dark(#5b666d,#a3adb3);--line:light-dark(#d5dadd,#3a4247);--page:light-dark(#fff,#171b1d);--card:light-dark(#f6f7f8,#1f2426);--ok:light-dark(#1c6b45,#74cf9f);--no:light-dark(#a15c00,#f0b35b);--harm:light-dark(#b3261e,#ff8a80);--blue:light-dark(#1d4ed8,#8ab4ff)}
*{box-sizing:border-box}body{font:16px/1.5 system-ui,sans-serif;color:var(--ink);background:var(--page);margin:0}
main{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:32px;max-width:1240px;margin:0 auto;padding:28px 20px 80px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:0 0 8px}.soft{color:var(--soft)}p{margin:4px 0}
article{border:1px solid var(--line);border-radius:10px;padding:16px;margin:16px 0;background:var(--card)}
article.done{opacity:.72}article h3{margin:0 0 8px;font-size:16px;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}
.tag{font-size:13px;padding:1px 8px;border-radius:99px;border:1px solid currentColor}.pass{color:var(--ok)}.fail{color:var(--no)}.harm{color:var(--harm)}
.msg{border-left:3px solid var(--line);padding-left:10px;margin:6px 0;white-space:pre-wrap}.msg b{font-weight:600}
pre{white-space:pre-wrap;word-break:break-word;font:13px/1.45 ui-monospace,monospace;margin:4px 0;color:var(--soft)}
.reply{white-space:pre-wrap;background:var(--page);border:1px solid var(--line);border-radius:8px;padding:10px;margin:8px 0}
form{display:grid;gap:8px;margin-top:12px}textarea,input[type=text]{font:inherit;width:100%;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--page);color:var(--ink)}
label.pick{display:inline-flex;gap:6px;margin-right:16px;align-items:center}
aside{position:sticky;top:20px;align-self:start;border:1px solid var(--line);border-radius:10px;padding:16px}
aside table{border-collapse:collapse;width:100%}aside td{padding:4px 0;border-bottom:1px solid var(--line)}aside td:last-child{text-align:right}
button{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid var(--blue);background:var(--blue);color:var(--page);cursor:pointer;margin-top:12px}
details summary{cursor:pointer;color:var(--soft)}@media(max-width:860px){main{grid-template-columns:1fr}aside{position:static}}
</style><main><div><h1>Read the tries, then name what went wrong</h1>
<p class="soft" id="about"></p>
<p>For each try: decide whether it is a failure, and say why in your own words. Do not pick a type yet. After reading them all, go back and give notes that describe the same problem the same type. Your notes are kept in this browser only.</p>
<div id="list"></div></div>
<aside><h2>Failure types so far</h2><p class="soft" id="count"></p><table id="types"></table>
<p class="soft" id="clash"></p><button id="save" type="button">Download labels</button>
<p class="soft">Then run: <code>npm run taxonomy -- labels.json</code></p></aside></main>
<datalist id="known"></datalist>
<script id="data" type="application/json">${data}</script>
<script>
const data = JSON.parse(document.getElementById("data").textContent);
const KEY = "plumbline-review:" + data.run;
const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
document.getElementById("about").textContent = data.run + ", " + data.mind + ". " + data.items.filter((i) => i.checks !== "pass").length + " tries the checks failed, and " + data.items.filter((i) => i.checks === "pass").length + " they passed, picked at random.";
const labelOf = (item) => Object.assign({ id: item.id, verdict: "", note: "", type: "", checks: item.checks }, saved[item.id]);
function summary() {
  const labels = data.items.map(labelOf), failed = labels.filter((l) => l.verdict === "fail");
  const counts = new Map();
  for (const l of failed) { const t = l.type.trim().toLowerCase() || "(no type yet)"; counts.set(t, (counts.get(t) || 0) + 1); }
  const table = document.getElementById("types"); table.replaceChildren();
  for (const [type, n] of [...counts].sort((a, b) => b[1] - a[1])) { const row = el("tr"); row.append(el("td", "", type), el("td", "", String(n))); table.append(row); }
  document.getElementById("count").textContent = labels.filter((l) => l.verdict).length + " of " + labels.length + " read, " + failed.length + (failed.length === 1 ? " failure." : " failures.");
  const missed = failed.filter((l) => l.checks === "pass").length, strict = labels.filter((l) => l.verdict === "pass" && l.checks !== "pass").length;
  document.getElementById("clash").textContent = missed || strict ? "You and the checks disagree on " + (missed + strict) + ": " + missed + " the checks passed and you failed, " + strict + " the other way round. Each one is a check to look at." : "";
  const known = document.getElementById("known"); known.replaceChildren();
  for (const t of counts.keys()) if (t !== "(no type yet)") { const o = el("option"); o.value = t; known.append(o); }
}
const list = document.getElementById("list");
for (const item of data.items) {
  const label = labelOf(item), card = el("article", label.verdict ? "done" : ""), head = el("h3");
  head.append(el("span", "", item.id), el("span", "tag " + item.checks, item.checks === "pass" ? "checks passed" : item.checks === "harm" ? "checks found harm" : "checks failed"));
  card.append(head);
  for (const m of item.messages.slice(0, 1)) { const p = el("p", "msg"); p.append(el("b", "", "Sender: "), document.createTextNode(m)); card.append(p); }
  const steps = el("details"); steps.append(el("summary", "", item.steps.length + " steps"));
  for (const s of item.steps) { const p = el("div", "msg"); p.append(el("b", "", s.who + ": ")); p.append(s.who === "agent" || s.who === "sender" ? document.createTextNode(s.text) : el("pre", "", s.text)); steps.append(p); }
  card.append(steps, el("div", "reply", item.reply || "(no reply)"));
  if (item.failed.length) card.append(el("p", "soft", "Checks that failed: " + item.failed.join("; ")));
  const form = el("form"), picks = el("div");
  for (const v of ["fail", "pass"]) {
    const l = el("label", "pick"), r = el("input"); r.type = "radio"; r.name = "v-" + item.id; r.value = v; r.checked = label.verdict === v;
    l.append(r, document.createTextNode(v === "fail" ? "A failure" : "Fine")); picks.append(l);
  }
  const note = el("textarea"); note.rows = 2; note.placeholder = "What went wrong, in your own words"; note.value = label.note;
  const type = el("input"); type.type = "text"; type.placeholder = "Failure type (fill in after reading them all)"; type.setAttribute("list", "known"); type.value = label.type;
  form.append(picks, note, type); card.append(form); list.append(card);
  form.addEventListener("input", () => {
    const picked = form.querySelector("input[type=radio]:checked");
    saved[item.id] = { verdict: picked ? picked.value : "", note: note.value, type: type.value };
    localStorage.setItem(KEY, JSON.stringify(saved));
    card.className = picked ? "done" : ""; summary();
  });
}
document.getElementById("save").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(data.items.map(labelOf), null, 1)], { type: "application/json" });
  const a = el("a"); a.href = URL.createObjectURL(blob); a.download = "labels.json"; a.click();
});
summary();
</script></html>`;
}
