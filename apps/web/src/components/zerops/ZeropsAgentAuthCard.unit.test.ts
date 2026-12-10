import { expect, it } from "vite-plus/test";

import {
  agentColleague,
  agentRowStates,
  agentViewer,
  mateAgents,
} from "~/design/project-settings-mates.fixtures";
import { fixtureNow } from "~/design/mount";

import type { ZeropsAgentAuth } from "@t3tools/contracts";

import {
  agentRowView,
  agentsInCatalogueOrder,
  extraLoginOffers,
  primaryAgentSignIn,
} from "./ZeropsAgentAuthCard.logic";

// witness: apps/web/src/components/zerops/ZeropsAgentAuthCard.logic.ts | if (!writable) { → if (!writable && !canSignOut) {
it("MN501: Agent settings show a colleague's signer while giving only a writer the account replacement action, and only the selected standing sign-in becomes primary when needed.", () => {
  const expert = agentRowStates.agents.find(({ agentId }) => agentId === "claude-code")!;
  const options = {
    viewer: agentViewer,
    nameOf: (id: string) => (id === agentColleague ? "Jonah" : undefined),
    mateName: "Amos",
    canSignOut: true,
    canAddLogin: true,
    loginCount: 1,
  };
  const writer = agentRowView(expert, { ...options, writable: true });
  const reader = agentRowView(expert, { ...options, writable: false });
  expect(writer).toEqual({
    line: "Signed in by Jonah · only Jonah runs it",
    action: "use-my-account",
  });
  expect(reader).toEqual({ line: writer.line });

  const rows = agentsInCatalogueOrder(mateAgents.agents.toReversed()).map((agent) => ({
    id: agent.agentId,
    view: agentRowView(agent, { ...options, writable: true }),
  }));
  expect(rows.map(({ id }) => id)).toEqual([
    "claude-code",
    "codex",
    "antigravity",
    "grok",
    "cursor",
  ]);
  expect(primaryAgentSignIn(rows, "cursor")).toBe("cursor");
  expect(primaryAgentSignIn(rows, "codex")).toBe("claude-code");

  expect(
    agentRowStates.agents.map(
      (agent) => agentRowView(agent, { ...options, writable: true }).action,
    ),
  ).toEqual(["use-my-account", "sign-in-again", undefined, "continue", "sign-in"]);
});

// witness: apps/web/src/components/zerops/ZeropsAgentAuthCard.logic.ts | if (holds && !other && can.signOut && standing.action !== "continue") offers.push("sign-out"); → if (holds && !other && can.signOut && standing.action === "none") offers.push("sign-out");
it("MN+1: A login held on the Mate, an agent's own or one beyond the defaults, offers its signer Sign out whatever its check says, Check again beside it; breaks: a login whose check could not verify offers only Check again, so its person cannot sign it out (2026-12-10)", () => {
  const unverified = {
    verification: { status: "unknown", checkedAt: 1_765_000_000_000 },
  } as const;
  const own = {
    agentId: "claude-code",
    credPresent: true,
    flagOAuth: true,
    flagToken: false,
    providerAuth: "unknown",
    state: "local-only",
    authorizedBy: { subject: agentViewer },
    ...unverified,
  } as const satisfies ZeropsAgentAuth;
  const options = {
    viewer: agentViewer,
    mateName: "Amos",
    writable: true,
    canSignOut: true,
    canAddLogin: true,
    loginCount: 1,
  };
  expect(agentRowView(own, options)).toMatchObject({ action: "check-again", signOut: true });
  expect(
    agentRowView({ ...own, authorizedBy: { subject: agentColleague } }, options).signOut,
  ).toBeUndefined();
  const failedAttempt = {
    ...own,
    providerAuth: "unauthenticated",
    verification: { status: "unauthenticated", checkedAt: 1_765_000_000_000 },
    login: { phase: "failed", startedAt: fixtureNow },
  } as const satisfies ZeropsAgentAuth;
  expect(agentRowView(failedAttempt, options)).toMatchObject({
    action: "retry-sign-in",
    signOut: true,
  });

  const extra = {
    agent: "claude-code",
    label: "work",
    kind: "subscription",
    default: false,
    state: "registering",
    signedInBy: agentViewer,
    ...unverified,
  } as const;
  const can = { signOut: true, remove: true };
  expect(extraLoginOffers(extra, agentViewer, can)).toEqual(["check-again", "sign-out", "remove"]);
  expect(extraLoginOffers({ ...extra, signedInBy: agentColleague }, agentViewer, can)).toEqual([]);
});
