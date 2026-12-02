import { ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { ZeropsAgentActivity } from "../../zerops/agentActivity.ts";
import { mateStatus } from "../../zerops/mateStatus.logic.ts";
import { statusAskDoor } from "./ask.logic";

const asking: ZeropsAgentActivity = {
  threadId: ThreadId.make("main"),
  threadKey: "env:main",
  kind: "input",
  status: null,
  face: "needs",
  subject: "Catalogue every component",
  task: "Catalogue every component",
  at: "2026-12-02T10:51:00.000Z",
  unread: false,
  snippet: undefined,
  pausedUntil: undefined,
};

// witness: apps/web/src/zerops/mateStatus.logic.ts |   if (activity !== undefined && asksPerson(activity.kind) && !crewChat) { →   if (activity !== undefined && asksPerson(activity.kind)) {
it("AK19: A crewmate's chat waiting on the person says nothing of it in its status, where the crew strip says and opens it; the Mate's own question or value keeps its status; breaks: the header and the crew strip state one need twice", () => {
  expect([
    mateStatus(asking, null, true),
    mateStatus(asking, null)?.kind,
    mateStatus({ ...asking, asksFor: "key" }, null)?.kind,
  ]).toEqual([null, "answer", "answer"]);
});

// witness: apps/web/src/components/ask/ask.logic.ts |   return input.key && input.vault ? "vault" : "conversation"; →   return "vault";
it("AK20: A press on a waiting Mate's status always leads somewhere: a value it asked to the vault's ask where that is read, any other ask to the conversation's waiting card, drawn or found by its row; breaks: Needs an answer is a button that does nothing", () => {
  expect([
    statusAskDoor({ key: true, vault: true }),
    statusAskDoor({ key: true, vault: false }),
    statusAskDoor({ key: false, vault: false }),
  ]).toEqual(["vault", "conversation", "conversation"]);
});
