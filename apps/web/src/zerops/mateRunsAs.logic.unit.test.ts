import { EnvironmentId, type RuntimeMode, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { accessConversations, sharedAccess } from "./mateRunsAs.logic";

const HERE = EnvironmentId.make("here");
const conversation = (id: string, runtimeMode: RuntimeMode, over: object = {}) => ({
  environmentId: HERE,
  id: ThreadId.make(id),
  runtimeMode,
  archivedAt: null,
  ...over,
});

// witness: mateRunsAs.logic.ts | shell.crew === undefined → true
it("MATE-ACCESS-ALL-CHATS: the setting is about the Mate's open conversations, none of a crew, another Mate or the archive", () => {
  const shells = [
    conversation("a", "full-access"),
    conversation("crew", "approval-required", { crew: { crewId: "c" } }),
    conversation("old", "approval-required", { archivedAt: "2026-12-30T00:00:00Z" }),
    conversation("other", "approval-required", { environmentId: EnvironmentId.make("there") }),
  ];
  expect(accessConversations(shells, HERE).map(({ id }) => id)).toEqual(["a"]);
});

// witness: mateRunsAs.logic.ts | ? first : null → ? first : first
it("MATE-ACCESS-ONE-WORD: it says a mode only where every conversation has it", () => {
  const full = conversation("a", "full-access");
  expect(sharedAccess([full, conversation("b", "full-access")])).toBe("full-access");
  expect(sharedAccess([full, conversation("b", "approval-required")])).toBeNull();
  expect(sharedAccess([])).toBeUndefined();
});
