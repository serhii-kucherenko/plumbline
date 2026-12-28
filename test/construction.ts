/** What the tests share: the construction suite, and the short ways of calling it that the tests were written with. */
import { toolLoop, type HandleOptions, type Messages, type Mind } from "../src/lab/agent.ts";
import SUITE from "../suites/construction/suite.ts";
import { JUDGE } from "../suites/construction/judge.ts";
import { sceneOf, type Desk } from "../suites/construction/tools.ts";
import { scripted, type Fault } from "../suites/construction/worker.ts";
import type { Case } from "../suites/construction/cases.ts";

export { SUITE, JUDGE };
export const CASES = SUITE.cases;
export const CURRENT_BRIEFING = SUITE.briefing;
export const SAMPLES = JUDGE.samples;
export const RISKS = SUITE.risks!;
export const ABOUT = SUITE.improver!;

/** One conversation with a model at the desk, in the lab's own tool loop. */
export const handle = (mind: Mind, desk: Desk, messages: Messages, options: Partial<HandleOptions> = {}) =>
  toolLoop(mind).handle(sceneOf(desk), messages, { briefing: CURRENT_BRIEFING, ...options });

export const worker = (test: Case, fault?: Fault) => toolLoop(scripted(test, fault));
