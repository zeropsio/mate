import { ApprovalRequestId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { mateDecision } from "./mateDecision.logic";

// witness: apps/web/src/zerops/mateDecision.logic.ts | ...(option.warning === undefined ? {} : { warning: option.warning }), → ...{},
it("CDS-APPROVALCAUTION: An approval's choice keeps the agent's caution word for word, and a choice without one has none; breaks: a person allows from Needs you what reaches their other conversations and is not told", () => {
  const warning = "Other conversations in this workspace may run it without asking.";
  const decision = mateDecision({
    name: "Wren",
    kind: "approval",
    read: true,
    approvals: [
      {
        requestId: ApprovalRequestId.make("r1"),
        requestKind: "command",
        createdAt: "2026-12-22T20:00:00.000Z",
        options: [
          { decision: "accept", label: "Allow once" },
          { decision: "acceptForSession", label: "Allow for workspace", warning },
        ],
      },
    ],
    userInputs: [],
    failure: undefined,
  });
  expect(decision).toMatchObject({ kind: "approval" });
  expect(decision?.kind === "approval" ? decision.choices.map((each) => each.warning) : []).toEqual(
    [undefined, warning],
  );
});
