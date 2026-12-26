import { expect, it } from "@effect/vitest";

import { revListCounts } from "./gitOutputParsing.ts";

// witness: apps/server/src/vcs/gitOutputParsing.ts |   if (result.exitCode !== 0) return undefined; →   if (result.exitCode !== 0) return [0];
it('GIT-COUNTUNKNOWN: A count git did not give, its rev-list failed or printed no number, is unknown, never 0, while a count it gave is read in its order; breaks: a branch git could not compare reads "Everything in api is merged"', () => {
  expect([
    revListCounts({ exitCode: 128, stdout: "" }),
    revListCounts({ exitCode: 0, stdout: "fatal: bad revision\n" }),
    revListCounts({ exitCode: 0, stdout: "3\t1\n" }),
    revListCounts({ exitCode: 0, stdout: "0\n" }),
  ]).toEqual([undefined, undefined, [3, 1], [0]]);
});
