import { expect, it } from "vite-plus/test";

import {
  agentColleague,
  agentRowStates,
  agentViewer,
  mateAgents,
} from "~/design/project-settings-mates.fixtures";

import {
  agentRowView,
  agentsInCatalogueOrder,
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
