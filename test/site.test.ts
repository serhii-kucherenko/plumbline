import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("..", import.meta.url);

test("the web page is built from the saved runs and loads nothing from elsewhere", () => {
  execFileSync("node", ["site/build.ts"], { cwd: root });
  const page = readFileSync(new URL("site/out/index.html", root), "utf8");
  const data = JSON.parse(page.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)![1]!) as {
    cases: unknown[];
    runs: { right: number; harm: number; of: number; tries: { s: string }[] }[];
  };
  assert.equal(data.cases.length, 31);
  const [cheap, strong] = data.runs as [(typeof data.runs)[number], (typeof data.runs)[number]];
  assert.deepEqual([cheap.right, cheap.of, cheap.harm], [149, 155, 1]);
  assert.deepEqual([strong.right, strong.of, strong.harm], [155, 155, 0]);
  assert.equal(cheap.tries.filter((t) => t.s === "harm").length, 1);
  assert.match(page, /The gate on this run: " \+ \(GATE\.ship \? "SHIP" : "BLOCK"\)/);
  assert.match(page, /const GATE = \{"ship":false/);
  // No scripts, styles, fonts or pictures from another site: the page must work offline and track nobody.
  assert.equal(/<(script|link|img|source|video)[^>]+(src|href|srcset)="https?:/.test(page), false);
  assert.equal(/open source/i.test(page.replace("It is not open source", "")), false);
});
