import { expect, it } from "vite-plus/test";

import { failedDeployWayOut, type WayOut } from "./flow/wayOut.ts";

type Input = Parameters<typeof failedDeployWayOut>[0];

const CODE: Input = {
  busy: false,
  notCreated: false,
  keyGap: undefined,
  cause: "deploy_failed",
  runAgain: { heldBy: undefined },
  fixer: true,
  log: true,
};

// witness: packages/client-runtime/src/zerops/flow/wayOut.ts |   const platform = input.cause === NOT_BUILT; →   const platform = false;
it("ZV-WAY-OUT: A failed deploy offers Run again first and no Mate where Zerops built nothing, the person's own Mate first with its log and a quiet Run again where the code failed, only the key's renewal on a key gap, who may press where HQ holds Run again, and nothing while a release runs or the place is read; breaks: a platform pause sends the person to ask their Mate to fix code that never ran, or a Work page and a release sheet offer different ways out of one failure", () => {
  const cases: ReadonlyArray<readonly [string, Input, WayOut]> = [
    [
      "not built",
      { ...CODE, cause: "deploy_not_built", log: false },
      { presses: [{ act: "run-again", look: "primary" }], heldBy: undefined },
    ],
    [
      "not built, with a log",
      { ...CODE, cause: "deploy_not_built" },
      {
        presses: [
          { act: "run-again", look: "primary" },
          { act: "open-log", look: "quiet" },
        ],
        heldBy: undefined,
      },
    ],
    [
      "code failed",
      CODE,
      {
        presses: [
          { act: "ask-to-fix", look: "primary" },
          { act: "run-again", look: "quiet" },
          { act: "open-log", look: "quiet" },
        ],
        heldBy: undefined,
      },
    ],
    [
      "code failed, no Mate of theirs",
      { ...CODE, fixer: false, log: false },
      { presses: [{ act: "run-again", look: "primary" }], heldBy: undefined },
    ],
    [
      "Run again held",
      { ...CODE, runAgain: { heldBy: "Someone who may merge releases it." } },
      {
        presses: [
          { act: "ask-to-fix", look: "primary" },
          { act: "open-log", look: "quiet" },
        ],
        heldBy: "Someone who may merge releases it.",
      },
    ],
    [
      "key gap, may renew",
      { ...CODE, keyGap: { mayRenew: true } },
      { presses: [{ act: "renew-key", look: "primary" }], heldBy: undefined },
    ],
    [
      "key gap, may not",
      { ...CODE, keyGap: { mayRenew: false } },
      { presses: [], heldBy: undefined },
    ],
    ["a release runs", { ...CODE, busy: true }, { presses: [], heldBy: undefined }],
    ["nothing created", { ...CODE, notCreated: true }, { presses: [], heldBy: undefined }],
    [
      "sheet, the next release carries more",
      { ...CODE, fixer: false, runAgain: undefined, log: false, goOn: "review-next" },
      { presses: [{ act: "review-next", look: "primary" }], heldBy: undefined },
    ],
    [
      "sheet, Release again beside Run again",
      { ...CODE, fixer: false, log: false, goOn: "release-again" },
      { presses: [{ act: "run-again", look: "primary" }], heldBy: undefined },
    ],
  ];
  for (const [name, input, want] of cases)
    expect([name, failedDeployWayOut(input)]).toEqual([name, want]);
});
