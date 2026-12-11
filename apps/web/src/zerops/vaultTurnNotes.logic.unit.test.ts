import { expect, it } from "vite-plus/test";

import { vaultNoteHistoryOf } from "./vaultTurnNotes.logic";

// witness: apps/web/src/zerops/vaultTurnNotes.logic.ts | return changes.length > 0 ? projectId : null; → return projectId;
it("CDS-VAULTHISTORY: A conversation's vault note reads its project's process history only while it has a change to tell, so an open with nothing to tell asks Zerops for none", () => {
  expect(vaultNoteHistoryOf("project", [])).toBe(null);
  expect(vaultNoteHistoryOf("project", [{ key: "API_KEY" }])).toBe("project");
  expect(vaultNoteHistoryOf(null, [{ key: "API_KEY" }])).toBe(null);
});
