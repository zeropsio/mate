import { EnvironmentId, type RuntimeMode, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { accessConversations, nextAccess, sharedAccess } from "./mateRunsAs.logic";

const HERE = EnvironmentId.make("here");
const conversation = (id: string, runtimeMode: RuntimeMode, over: object = {}) => ({
  environmentId: HERE,
  id: ThreadId.make(id),
  runtimeMode,
  archivedAt: null,
  ...over,
});

// witness: apps/web/src/zerops/mateRunsAs.logic.ts | shell.crew === undefined → true
it("CDS-MATEACCESS-CHATS: A Mate's access setting is about its open conversations, none of a crew, another Mate or the archive; breaks: Supervised set for one Mate stops a crew or another Mate to ask", () => {
  const shells = [
    conversation("a", "full-access"),
    conversation("crew", "approval-required", { crew: { crewId: "c" } }),
    conversation("old", "approval-required", { archivedAt: "2026-12-30T00:00:00Z" }),
    conversation("other", "approval-required", { environmentId: EnvironmentId.make("there") }),
  ];
  expect(accessConversations(shells, HERE).map(({ id }) => id)).toEqual(["a"]);
});

// witness: apps/web/src/zerops/mateRunsAs.logic.ts | ? first : null → ? first : first
it("CDS-MATEACCESS-ONE: A Mate's access is said as one mode only where every conversation has it; breaks: a Mate reads Supervised while one of its chats runs with full access", () => {
  const full = conversation("a", "full-access");
  expect(sharedAccess([full, conversation("b", "full-access")])).toBe("full-access");
  expect(sharedAccess([full, conversation("b", "approval-required")])).toBeNull();
  expect(sharedAccess([])).toBeUndefined();
});

// witness: apps/web/src/zerops/mateRunsAs.logic.ts | held[at] ?? each.runtimeMode → each.runtimeMode
it("CDS-MATEACCESS-NEXT: A Mate's access counts the mode picked in a chat for its next message; breaks: the settings read Supervised and the next message runs with full access", () => {
  const chats = [conversation("a", "approval-required"), conversation("b", "approval-required")];
  expect(sharedAccess(nextAccess(chats, [null, null]))).toBe("approval-required");
  expect(sharedAccess(nextAccess(chats, ["full-access", null]))).toBeNull();
  expect(sharedAccess(nextAccess(chats, ["full-access", "full-access"]))).toBe("full-access");
});
