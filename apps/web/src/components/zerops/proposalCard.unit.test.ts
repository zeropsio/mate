import { expect, it } from "vite-plus/test";
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";

import {
  approvalFailureWords,
  proposalAskState,
  proposalAskWhere,
  proposalCardStage,
} from "./proposal/proposal.logic.ts";

const at = "2026-11-23T10:00:00.000Z";

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | return proposalStage(input.decision, true); → return proposalStage(input.decision, false);
it("MN34: An approval HQ carries out, a value's among them, reads running in every tab from the press until HQ records its end; breaks: a second tab says the end of a restart HQ runs was not seen, or a press sent twice", () => {
  const running = { state: "running", at } as const;
  const cases = [
    ["sent, not answered", undefined, true, "running"],
    ["restart, another tab", running, false, "running"],
    ["value, another tab", running, false, "running"],
    ["undecided", undefined, false, "open"],
    ["ended", { state: "done", at } as const, false, "done"],
  ] as const;
  for (const [standing, decision, sending, stage] of cases)
    expect({
      standing,
      stage: proposalCardStage({ decision, sending }),
    }).toEqual({ standing, stage });
});

const VALUE: ZeropsProposal = {
  id: "value",
  kind: "env.set",
  summary: "Set API_HOST on app in Production",
  reason: "The landing page needs the API's address.",
  projectId: "p-prod",
  projectName: "Shop Front",
  params: { scope: "service", key: "API_HOST", value: "api", secret: false },
};

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts |   if (!/^[a-z][a-zA-Z0-9_]*$/u.test(words)) return words; →   return words;
it("MN-APPROVALENDS: A failed approval HQ carried out says its code as a sentence, a value's that its value is in the vault and where the rest restart, and a tab's own words stay as written; breaks: the card says restart_failed", () => {
  expect(approvalFailureWords(VALUE, "restart_failed")).toBe(
    "API_HOST is in the vault. Zerops could not restart a service that reads it. Restart what still runs the previous value from the Vault.",
  );
  expect(approvalFailureWords(access(["Shop Front"]), "effect_failed")).toBe(
    "Zerops could not finish it.",
  );
  expect(approvalFailureWords(access(["Shop Front"]), "new_code")).toBe(
    "Zerops could not finish it (new_code).",
  );
  expect(approvalFailureWords(VALUE, "Zerops did not do it.")).toBe("Zerops did not do it.");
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
