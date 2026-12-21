import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import { describe, expect, it } from "vite-plus/test";

import { approveAuthority } from "./proposal.logic";

const ASK = {
  id: "p-1",
  kind: "mate.message",
  summary: "Ask Billing - Vera",
  reason: "Dispo Two cannot open Billing - Vera's project in Zerops, so this question waits.",
  params: {
    to: { projectId: "p-vera", mateName: "Billing - Vera" },
    words: "Two sentences, please.",
  },
} as unknown as ZeropsProposal;

describe("a waiting ask of another Mate (Karel 12-21 22:13)", () => {
  // witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | if (proposal.kind === "mate.message" && asked?.operates === false) → if (false)
  it("RA-PEERSEND: only one who works in both projects is offered its Send; breaks: a person without access to the asked Mate's project presses a Send HQ refuses", () => {
    expect(approveAuthority(ASK, true, undefined, { operates: false, project: "Billing" })).toBe(
      "Waiting for someone who can open Billing",
    );
    expect(
      approveAuthority(ASK, true, undefined, { operates: true, project: "Billing" }),
    ).toBeUndefined();
    expect(approveAuthority(ASK, false, undefined, { operates: true, project: "Billing" })).toBe(
      "Only someone who can work in this Mate can decide this.",
    );
  });
});
