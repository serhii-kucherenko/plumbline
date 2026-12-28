/**
 * A stand-in for a model that follows a script: a generator that asks for one
 * tool at a time, gets the result back, and returns its answer. A suite uses it
 * to write a careful worker, and the same worker with one known mistake, to
 * prove its own checks without paying for a model.
 */
import type { Mind, Move, Result } from "./agent.ts";

export type Script = Generator<{ tool: string; args: object }, string, Result & Record<string, any>>;

export function scriptedMind(name: string, play: (message: string, turn: number) => Script): Mind {
  return {
    name,
    ask: async () => "",
    begin() {
      let script: Script | undefined,
        turn = 0,
        calls = 0;
      const step = (result?: Result): Move => {
        const next = result === undefined ? script!.next() : script!.next(result as never);
        return next.done
          ? { say: next.value, calls: [], tokensIn: 0, tokensOut: 0 }
          : {
              say: "",
              calls: [{ id: String(++calls), name: next.value.tool, args: next.value.args }],
              tokensIn: 0,
              tokensOut: 0,
            };
      };
      return {
        async hear(message) {
          script = play(message, turn++);
          return step();
        },
        async reply(answers) {
          return step(answers[0]!.result);
        },
      };
    },
  };
}
