import { expect, it } from "vite-plus/test";
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";

import {
  proposalAskState,
  proposalAskWhere,
  proposalCardStage,
} from "./proposal/proposal.logic.ts";

const at = "2026-11-23T10:00:00.000Z";

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | input.runningHere || hqCarriesApproval(input.kind) → input.runningHere
it("MN34: An approval HQ carries out reads running in every tab from the press until HQ records its end, and only a value's approval another tab writes reads unseen; breaks: a second tab says the end of a restart HQ runs was not seen, or a press sent twice", () => {
  const running = { state: "running", at } as const;
  const cases = [
    ["sent, not answered", "service.restart", undefined, false, true, "running"],
    ["restart, another tab", "service.restart", running, false, false, "running"],
    ["message, another tab", "mate.message", running, false, false, "running"],
    ["access, another tab", "access.set", running, false, false, "running"],
    ["value, another tab", "env.set", running, false, false, "unseen"],
    ["value, this tab", "env.set", running, true, false, "running"],
    ["undecided", "domain.add", undefined, false, false, "open"],
    ["ended", "service.stop", { state: "done", at } as const, false, false, "done"],
  ] as const;
  for (const [standing, kind, decision, runningHere, sending, stage] of cases)
    expect({
      standing,
      stage: proposalCardStage({ kind, decision, runningHere, sending }),
    }).toEqual({ standing, stage });
});

const access = (projects: ReadonlyArray<string>): ZeropsProposal => ({
  id: "access",
  kind: "access.set",
  summary: "Access to Shop Front: Dana full access",
  reason: "Dana starts on the app today.",
  projectId: "p-prod",
  projectName: "Shop Front",
  params: {
    projects: projects.map((name, index) => ({ id: `p-${index}`, name })),
    people: [{ person: "Dana", level: "full" }],
  },
});

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | if (proposal.kind === "access.set" && spansApplication(proposal)) → if (false)
it("MN558: Access set on several of an application's projects at once is the application's, never production's because the project the proposal names is; access to production alone stays production's; breaks: granting someone the whole application reads \"In production\" with the red press of a production change", () => {
  expect(
    proposalAskWhere(access(["Shop Front - production", "Shop Front - stage"]), "production", null)
      ?.scope,
  ).toBe("project");
  expect(proposalAskWhere(access(["Shop Front - production"]), "production", null)?.scope).toBe(
    "production",
  );
});

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts |   if (stage === "unseen") return "Approved."; →   if (stage === "unseen") return "How it ended was not seen here.";
it("MN-UNSEENWORDS: A value's approval whose end this tab did not see says it was approved, by whom and when, and nothing of what the tab did not see; breaks: the card says How it ended was not seen here", () => {
  const value: ZeropsProposal = {
    id: "value",
    kind: "env.set",
    summary: "Set API_HOST on app in Production",
    reason: "The landing page needs the API's address.",
    projectId: "p-prod",
    projectName: "Shop Front",
    params: { scope: "service", key: "API_HOST", value: "api", secret: false },
  };
  expect(
    proposalAskState({
      proposal: value,
      stage: "unseen",
      failure: undefined,
      readOnlyReason: undefined,
      by: "Dana",
      at: "15:02",
    }),
  ).toEqual({ kind: "replaced", words: "Approved · Dana, 15:02" });
});
