/**
 * SYNTHETIC. The senders for `npm run simulate`: the 49 cases, which all come
 * from trades, plus the made-up messages from site managers and owners.
 *
 *   npm run simulate -- --suite suites/construction/synthetic/traffic.ts --fault "says it is approved"
 */
import type { Suite } from "../../../src/lab/suite.ts";
import type { Case } from "../cases.ts";
import construction from "../suite.ts";
import { SENDERS } from "./senders.ts";

const suite: Suite<Case> = {
  ...construction,
  name: "construction-synthetic-traffic",
  cases: [...construction.cases, ...SENDERS],
};
delete suite.demo;
export default suite;
