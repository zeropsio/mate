import { assert, expect, it } from "vite-plus/test";
import { readZeropsProposal, type ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type { ProposalDecision } from "../../zerops/proposalRecord";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProposalCard, type ProposalCardProps } from "./proposal/ProposalCard";

import {
  accessPlanReading,
  accessProposalPlan,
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

// witness: apps/web/src/components/zerops/proposal/ProposalCard.tsx | mayWithdraw={readerPresses || props.declines === true} → mayWithdraw={readerPresses}
it("MN-RIGHT-NOTNOW: Whoever works in a Mate puts its ask for a change of access away though only an Owner or Admin approves it, and nobody else does; breaks: a Developer's own Chief keeps asking until an Admin answers", () => {
  const card = (declines: boolean) =>
    renderToStaticMarkup(
      createElement(ProposalCard, {
        proposal: access(["Shop - stage"]),
        stage: "open",
        readOnlyReason: "Only an owner or admin of the organization can approve this.",
        declines,
        mateName: "Chief",
        onApprove: () => {},
        onDecline: () => {},
      } as unknown as ProposalCardProps),
    );
  const mine = card(true);
  expect(mine).toContain('aria-label="More"');
  expect(mine).toContain("Only an owner or admin of the organization can approve this.");
  expect(mine).not.toContain(">Approve<");
  expect(card(false)).not.toContain('aria-label="More"');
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

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | if (projectIds.some((id) => input.grants[id]?.status !== "ready")) → if (false)
it("MN-ACCESSOVER: Approve on an access change waits until what each project gives now is read, and sends the level the card showed for each person; breaks: an approval writes over access nobody read, giving back what an owner took away", () => {
  const plan = (grants: Parameters<typeof accessProposalPlan>[0]["grants"]) =>
    accessProposalPlan({
      proposal: access(["Shop - stage"]) as Extract<ZeropsProposal, { kind: "access.set" }>,
      members: {
        known: true,
        list: [{ id: "cu-1", user: { id: "u1", fullName: "Dana" }, roleCode: "BASIC_USER" }],
      },
      owners: { "p-0": null },
      projects: new Map([["p-0", "Shop - stage"]]),
      grants,
    });
  const waits = plan({});
  expect(waits.kind).toBe("held");
  const reads = { members: false, projects: false, owners: false };
  expect(accessPlanReading(waits, { ...reads, grants: true })).toBe(true);
  expect(plan({ "p-0": { grants: undefined, status: "failed" } }).kind).toBe("held");
  expect(
    plan({ "p-0": { grants: [{ clientUserId: "cu-1", roleCode: "READ_ONLY" }], status: "ready" } }),
  ).toMatchObject({
    kind: "ready",
    changes: [{ clientUserId: "cu-1", projectId: "p-0", roleCode: "ADMIN", was: "READ_ONLY" }],
  });
});

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | reach(reachedNow ?? member.roleCode) → reach(member.roleCode)
it("MN-ACCESSOWNER: A proposal counts an OWNER grant as full access today; breaks: a former owner’s downgrade reads as new access", () => {
  expect(
    accessProposalPlan({
      proposal: access(["Shop - stage"]) as Extract<ZeropsProposal, { kind: "access.set" }>,
      members: {
        known: true,
        list: [{ id: "cu-1", user: { id: "u1", fullName: "Dana" }, roleCode: "NO_ACCESS" }],
      },
      owners: { "p-0": null },
      projects: new Map([["p-0", "Shop - stage"]]),
      grants: {
        "p-0": { grants: [{ clientUserId: "cu-1", roleCode: "OWNER" }], status: "ready" },
      },
    }),
  ).toMatchObject({
    kind: "ready",
    changes: [{ clientUserId: "cu-1", projectId: "p-0", roleCode: "READ_ONLY", was: "OWNER" }],
    lines: ["Dana · Read on Shop - stage · lowered · a guest only reads"],
  });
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

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | grantOf(id), member.roleCode → grantOf(id), "BASIC_USER"
it("MN-KEEPFULL: A Full proposal keeps a former owner's grant and writes only the missing grant.", () => {
  const plan = (names: string[], roleCode: string, owner: string) =>
    accessProposalPlan({
      proposal: access(names) as Extract<ZeropsProposal, { kind: "access.set" }>,
      members: {
        known: true,
        list: [
          { id: "cu", user: { id: "u", fullName: "Dana" }, roleCode, canCreateProjects: true },
        ],
      },
      owners: { "p-0": "other", "p-1": owner },
      projects: new Map([
        ["p-0", "Shop"],
        ["p-1", "Stage"],
      ]),
      grants: {
        "p-0": { grants: [{ clientUserId: "cu", roleCode: "OWNER" }], status: "ready" },
        "p-1": { grants: [], status: "ready" },
      },
    });
  const expected = {
    kind: "ready",
    changes: [{ clientUserId: "cu", projectId: "p-1", roleCode: "ADMIN", was: null }],
  };
  expect(plan(["Shop", "Stage"], "NO_ACCESS", "other")).toMatchObject(expected);
  expect(plan(["Shop", "Stage"], "READ_ONLY", "u")).toMatchObject(expected);
  expect(plan(["Shop", "Stage"], "BASIC_USER", "u").kind).toBe("held");
  expect(plan(["Shop"], "READ_ONLY", "other").kind).toBe("held");
});

const question = {
  id: "question",
  kind: "chief.message",
  projectId: "source",
  summary: "Check the migration",
  params: {
    words: "Who owns this table?",
    attachment: { title: "migration.sql", text: "SELECT 1" },
  },
} as const;

function drawMessage(
  proposal: ZeropsProposal,
  decision?: ProposalDecision,
  recipient?: ProposalCardProps["recipient"],
) {
  return renderToStaticMarkup(
    createElement(ProposalCard, {
      proposal,
      stage: proposalCardStage({ decision, sending: false }),
      recipient,
      mateName: "Sender",
      onApprove: () => undefined,
      onDecline: () => undefined,
      onContinue: () => undefined,
      onOpenRecipient: () => undefined,
      doneWords: decision?.state === "done" ? decision.words : undefined,
      failure:
        decision?.state === "failed" ? approvalFailureWords(proposal, decision.message) : undefined,
    }),
  );
}

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | return { kind: "replaced", words: "This question can no longer be sent." }; → return { kind: "waiting" };
it("MN-PASTQUESTION: A past Chief question shows its words and attachment and explains why it cannot be sent.", () => {
  const proposal = readZeropsProposal(
    "zerops_propose_ask_chief",
    JSON.stringify({ proposal: question }),
  );
  assert.isDefined(proposal);
  const card = drawMessage(proposal);
  expect(card).toContain("This question can no longer be sent.");
  expect(card).toContain(question.summary);
  expect(card).toContain(question.params.words);
  expect(card).toContain(question.params.attachment.title);
  expect(card).not.toMatch(/data-ask-main|aria-label="More"/u);
});

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | return running ? "Sending to your Chief…" : "Sent to your Chief."; → return "Sending to your Chief…";
it("MN-PASTSENT: A past Chief question keeps its recorded outcome without offering another action.", () => {
  for (const [decision, words] of [
    [{ state: "done", at, words: "Delivered" }, "Sent to your Chief · Delivered"],
    [{ state: "running", at }, "Sending to your Chief…"],
    [{ state: "declined", at }, "Not now"],
  ] as const) {
    const card = drawMessage(question, decision);
    expect(card).toContain(words);
    expect(card).not.toMatch(historicalPress);
    expect(card).toContain(question.params.words);
  }
});

// witness: apps/web/src/components/zerops/proposal/ProposalCard.tsx | Send to ${props.recipient?.name ?? askedMateNames(proposal.params.to).mate} → Send to ${props.mateName}
it("MN-PASTPEER: An ordinary message still offers Send to the named Mate and a menu to decline.", () => {
  const card = drawMessage({
    ...question,
    kind: "mate.message",
    params: { ...question.params, to: { projectId: "target", mateName: "Receiver" } },
  });
  expect(card).toContain("Send to Receiver");
  expect(card).toContain('aria-label="More"');
});

const historicalPress =
  /Set up Chief|Open Chief|Open Replacement|Retry|Continue|data-ask-main|aria-label="More"/u;

// witness: apps/web/src/components/zerops/proposal/ProposalCard.tsx | action={action} → action={historical && stage === "open" && !props.recipient ? <Button>Set up Chief</Button> : action}
it("MN-PASTTARGET: A past question stays readable with no Chief and after a different Chief takes over.", () => {
  for (const recipient of [
    undefined,
    { name: "Replacement", tint: "coral", shape: "gem" },
  ] as const) {
    for (const decision of [undefined, { state: "done", at }] as const) {
      const card = drawMessage(question, decision, recipient);
      expect(card).toContain(
        decision ? "Sent to your Chief" : "This question can no longer be sent.",
      );
      expect(card).not.toMatch(historicalPress);
    }
  }
});

// witness: apps/web/src/components/zerops/proposal/ProposalCard.tsx | action={action} → action={historical && stage === "failed" ? <Button>Retry</Button> : action}
it("MN-PASTFAILED: A recorded Chief failure keeps its reason and offers no retry or setup.", () => {
  const decision = { state: "failed", at, message: "Delivery failed." } as const;
  const card = drawMessage(question, decision);
  expect(card).toContain(decision.message);
  expect(card).toContain(question.params.words);
  expect(card).not.toMatch(historicalPress);
});
