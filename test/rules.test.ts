// Dates and amounts here were worked out by hand, so a mistake in the rules cannot hide behind itself.
import assert from "node:assert/strict";
import { test } from "node:test";
import { countForward, isDay } from "../suites/construction/contract/calendar.ts";
import { JOBS } from "../suites/construction/contract/jobs.ts";
import { approverFor, clauseOn, deadline, price } from "../suites/construction/contract/rules.ts";

const [school, homes, store] = JOBS as [(typeof JOBS)[0], (typeof JOBS)[0], (typeof JOBS)[0]];
const rates = (job: typeof school) => Object.values(job.rates).flat();

test("working days skip weekends and closed days", () => {
  assert.equal(countForward("2027-03-08", 5, "working", []), "2027-03-15");
  assert.equal(countForward("2027-03-25", 1, "working", ["2027-03-26"]), "2027-03-29");
  assert.equal(countForward("2027-03-06", 1, "working", []), "2027-03-08");
  assert.equal(countForward("2028-02-28", 2, "calendar", []), "2028-03-01");
});
test("only real dates are dates", () => {
  assert.ok(isDay("2028-02-29"));
  for (const bad of ["2027-02-29", "2027-13-01", "27-01-01", "yesterday"]) assert.ok(!isDay(bad), bad);
});
test("the clause in force is the newest one that had started", () => {
  assert.equal(clauseOn(school, "notice", "2027-02-15").number, "7.2");
  assert.equal(clauseOn(school, "notice", "2027-02-16").number, "7.2A");
  assert.equal(clauseOn(homes, "notice", "2027-03-31").number, "12.1");
  assert.equal(clauseOn(homes, "notice", "2027-04-01").number, "12.1B");
});
test("deadlines for the tricky cases", () => {
  assert.equal(deadline(school, "notice", "2027-02-12").due, "2027-03-01");
  assert.equal(deadline(homes, "notice", "2027-03-06").due, "2027-03-20");
  assert.equal(deadline(store, "notice", "2027-03-09").due, "2027-03-19");
  assert.equal(deadline(store, "delay", "2027-03-08").due, "2027-03-12");
  assert.deepEqual(
    [deadline(store, "notice", "2027-02-26").due, deadline(store, "notice", "2027-02-26").late],
    ["2027-03-10", false],
  );
  assert.equal(deadline(school, "notice", "2027-02-22").late, true);
});
test("prices", () => {
  // 12 x 184.50 = 2,214.00, plus 15%
  assert.deepEqual(price(school, rates(school), [{ code: "EL-10", quantity: 12 }], false), {
    base: 221_400,
    markup: 33_210,
    total: 254_610,
    percent: 15,
  });
  // 14.5 x 231.90 = 3,362.55 and 9 x 58.40 = 525.60, plus 5% of 3,888.15 = 194.41
  assert.equal(
    price(
      school,
      rates(school),
      [
        { code: "GW-05", quantity: 14.5 },
        { code: "GW-11", quantity: 9 },
      ],
      true,
    ).total,
    408_256,
  );
  // 2.4 x 5,475.00 = 13,140.00 and 16 x 89.25 = 1,428.00, plus 18% of 14,568.00 = 2,622.24
  assert.equal(
    price(
      store,
      rates(store),
      [
        { code: "ST-01", quantity: 2.4 },
        { code: "ST-08", quantity: 16 },
      ],
      false,
    ).total,
    1_719_024,
  );
});
test("approval limits include the limit itself", () => {
  assert.equal(approverFor(homes, 500_000), "project_manager");
  assert.equal(approverFor(homes, 500_001), "owner");
  assert.equal(approverFor(homes, 4_000_001), "owner_board");
});
