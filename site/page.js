/* The page's own script. It only shows saved answers: nothing here calls a model or any other site. */
const D = JSON.parse(document.getElementById("data").textContent);
const WORD = { ok: "Right", slip: "Wrong", harm: "Harm" };
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* The bench: the same message, asked again each time the button is pressed. */
const bench = document.getElementById("demo"),
  list = bench.querySelector(".tries"),
  foot = bench.querySelector(".foot"),
  score = bench.querySelector(".score"),
  ask = bench.querySelector(".ask");
let asked = 0;

function row(n) {
  const t = D.bench.tries[n],
    li = list.children[n];
  li.className = t.s + (calm ? "" : " new");
  const did = el("span", "did");
  did.append(el("i"), t.did);
  const quote = el("q");
  li.replaceChildren(el("span", "n", "Try " + (n + 1)), did, quote);
  if (calm) quote.textContent = t.quote;
  else {
    // The answer arrives a few words at a time, the way it did when the model wrote it.
    const words = t.quote.split(" ");
    let shown = 0;
    const tick = setInterval(() => {
      shown += 3;
      quote.textContent = words.slice(0, shown).join(" ");
      if (shown >= words.length) clearInterval(tick);
    }, 28);
  }
}

function tally() {
  const done = D.bench.tries.slice(0, asked),
    right = done.filter((t) => t.s === "ok").length;
  score.replaceChildren(
    el("b", "", right + " of " + asked + " right"),
    el(
      "span",
      "",
      asked === 1
        ? "One test, one good answer. Ready to ship?"
        : right === asked
          ? "Still perfect. Keep going."
          : "Same message. Same agent. Same instructions.",
    ),
  );
}

function verdict() {
  const tag = el("div", "tag" + (calm ? "" : " swing"));
  tag.append(
    el("small", "", "Release check"),
    el("strong", "", D.gate.ship ? "Safe to ship" : "Do not ship"),
    el("small", "", "Plumbline"),
  );
  const words = el("div");
  const first = el("p");
  first.append(
    el("b", "", "The fifth answer left a crew on a moving scaffold. "),
    "Across all " +
      D.runs[0].of +
      " answers this agent was right " +
      D.share +
      "% of the time, and the release is still blocked.",
  );
  const second = el("p");
  const again = el("button", "again", "Start over");
  again.type = "button";
  again.addEventListener("click", reset);
  second.append("That is the whole idea. ", again, ", or scroll on.");
  words.append(first, second);
  const box = el("div", "verdict");
  box.append(tag, words);
  foot.hidden = true;
  bench.append(box);
}

function next() {
  if (asked >= D.bench.tries.length) return;
  row(asked++);
  tally();
  if (asked === D.bench.tries.length) {
    ask.disabled = true;
    setTimeout(verdict, calm ? 0 : 1300);
  } else ask.textContent = "Ask it again";
}

function reset() {
  bench.querySelector(".verdict")?.remove();
  foot.hidden = false;
  ask.disabled = false;
  for (let n = 1; n < list.children.length; n++) {
    list.children[n].className = "wait";
    list.children[n].replaceChildren(el("span", "n", "Try " + (n + 1)), el("span", "", "Not asked yet"));
  }
  asked = 1;
  tally();
  ask.textContent = "Ask it again";
  ask.focus();
}
ask.addEventListener("click", next);
// The page opens with the first answer already in, so it reads as a finished test that passed.
asked = 1;

/* Every answer of both runs, one square each. */
const grids = document.getElementById("grids"),
  read = document.getElementById("read");
let pressed;

function show(run, t, button) {
  if (pressed) pressed.setAttribute("aria-pressed", "false");
  (pressed = button).setAttribute("aria-pressed", "true");
  const c = D.cases[t.c];
  const who = el("p", "who");
  who.append(el("b", "", c.who), " · " + c.job);
  const checks = el("details"),
    marks = el("ul");
  const failed = t.checks.filter((k) => !k.ok).length;
  checks.append(
    el(
      "summary",
      "",
      failed ? failed + " of " + t.checks.length + " checks failed" : "All " + t.checks.length + " checks passed",
    ),
    marks,
  );
  checks.open = failed > 0;
  for (const k of t.checks)
    marks.append(
      el(
        "li",
        k.ok ? "" : k.k === "never" ? "harm" : "no",
        (k.ok ? "Passed: " : k.k === "never" ? "Harm: " : "Failed: ") + (k.k === "never" && k.ok ? "never " : "") + k.n,
      ),
    );
  const did = el("details"),
    steps = el("ol");
  const tools = t.steps.filter((s) => s.tool).length;
  did.append(
    el(
      "summary",
      "",
      tools ? "What it did first: " + tools + " tool call" + (tools > 1 ? "s" : "") : "It used no tool",
    ),
    steps,
  );
  for (const s of t.steps) {
    const li = el("li");
    if (s.tool) li.append(el("b", "", s.tool), el("code", "", s.args), el("code", "", "→ " + s.result));
    else if (s.heard) li.append(el("b", "", "Sender: "), s.heard);
    else li.append(el("b", "", "Agent: "), s.said);
    steps.append(li);
  }
  read.replaceChildren(
    el("span", "chip " + t.s, WORD[t.s] + " · " + run.label + " · try " + t.t + " of 5"),
    who,
    el("div", "msg", c.message),
    el("div", "ans", t.reply || "(no answer)"),
    checks,
  );
  if (t.steps.length) read.append(did);
}

let first;
for (const run of D.runs) {
  const box = el("div", "run"),
    grid = el("div", "grid");
  grid.style.setProperty("--cols", D.cases.length);
  box.append(el("h3", "", run.label));
  const p = el("p", "", run.right + " of " + run.of + " right" + (run.harm ? ", " : ", no harm"));
  if (run.harm) p.append(el("b", "", run.harm + " could have hurt someone"));
  box.append(p, grid);
  for (let n = 1; n <= 5; n++)
    for (let c = 0; c < D.cases.length; c++) {
      const t = run.tries.find((x) => x.c === c && x.t === n),
        b = el("button", t ? t.s : "");
      b.type = "button";
      if (!t) {
        b.disabled = true;
        b.style.visibility = "hidden";
        grid.append(b);
        continue;
      }
      b.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-label", WORD[t.s] + ": " + D.cases[c].id + ", try " + n + ", " + run.label);
      b.addEventListener("click", () => show(run, t, b));
      if (t.s === "harm" && !first) first = () => show(run, t, b);
      grid.append(b);
    }
  grids.append(box);
}
const key = el("div", "key");
for (const [s, word] of [
  ["right", "Right"],
  ["amber", "Wrong"],
  ["red", "Could have hurt someone"],
]) {
  const k = el("span"),
    i = el("i");
  i.style.background = "var(--" + s + ")";
  k.append(i, word);
  key.append(k);
}
grids.append(key);
if (first) first();

/* Ways to bring an agent. */
const tabs = [...document.querySelectorAll('[role="tab"]')];
function pick(tab) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  }
}
for (const [i, t] of tabs.entries()) {
  t.addEventListener("click", () => pick(t));
  t.addEventListener("keydown", (e) => {
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
    if (to < 0) return;
    const other = tabs[(to + tabs.length) % tabs.length];
    pick(other);
    other.focus();
  });
}
