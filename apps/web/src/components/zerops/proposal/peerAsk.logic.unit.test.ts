import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import { describe, expect, it } from "vite-plus/test";

import { peerAskWhy } from "../../../zerops/peerAskWords";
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
    expect(approveAuthority(ASK, true, undefined, { operates: false })).toBe(
      "Waiting for someone who can open Vera's project",
    );
    expect(approveAuthority(ASK, true, undefined, { operates: true })).toBeUndefined();
    expect(approveAuthority(ASK, false, undefined, { operates: true })).toBe(
      "Only someone who can work in this Mate can decide this.",
    );
  });
});

describe("why a question to another Mate waits, on its card (Karel 12-21 23:50)", () => {
  // witness: apps/web/src/zerops/peerAskWords.ts | if (lacks === null) return reason; → if (true) return reason;
  it("RA-PEERWHY: HQ's two sentences stand on one short line naming who lacks the project, and words of another shape stand whole; breaks: the card cuts HQ's reason mid-sentence or drops who cannot open the project", () => {
    expect(
      peerAskWhy(
        "Dispo Two cannot open Billing - Vera's project in Zerops and would read the answer, so this question waits. Karlos, or anyone else with Basic user on both projects, can send it.",
      ),
    ).toBe("Dispo Two would read the answer but can't open Billing - Vera.");
    expect(
      peerAskWhy(
        "Dispo Two cannot open Dex's project in Zerops and would read the answer, so this question waits. Only its owner can send it.",
      ),
    ).toBe("Dispo Two would read the answer but can't open Dex. Only its owner can send it.");
    expect(peerAskWhy("Rossy built the checkout and its prod logs show 500s.")).toBe(
      "Rossy built the checkout and its prod logs show 500s.",
    );
  });
});

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | if (proposal.kind === "access.set" && !givesAccess) → if (false)
it("RA-RIGHT-APPROVE: A Mate's ask to change who reaches a project is approved only by whom HQ lets change access; breaks: a Developer who works in the Mate presses an Approve HQ refuses", () => {
  const change = { ...ASK, kind: "access.set" } as unknown as ZeropsProposal;
  expect(approveAuthority(change, true, true, undefined, false)).toBe(
    "Only an owner or admin of the organization can approve this.",
  );
  expect(approveAuthority(change, true, true, undefined, true)).toBeUndefined();
});
