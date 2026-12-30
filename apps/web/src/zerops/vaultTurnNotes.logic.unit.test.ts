import { expect, it } from "vite-plus/test";

import type { VaultChange } from "@t3tools/client-runtime/data";
import { agentLastHeardAt, agentLastSpokeAt } from "@t3tools/client-runtime/zerops";

import { vaultNews, vaultNoteHistoryOf } from "./vaultTurnNotes.logic";

// witness: apps/web/src/zerops/vaultTurnNotes.logic.ts | impact.restart.length > 0 → impact.restart.length >= 0
it("CDS-VAULTHISTORY: A conversation's vault note reads its project's process history only once a change may wait on a start, and holds it while there is a change; breaks: each open asks Zerops for a history that answers nothing, or the note asks for it over and over", () => {
  const change = (restart: VaultChange["impact"]["restart"]) => ({
    impact: { restart, unread: false, literal: [] },
  });
  const live = change([]);
  const waits = change([{ serviceId: "s-app", hostname: "appstage" }]);
  expect(vaultNoteHistoryOf("project", [], null)).toBe(null);
  expect(vaultNoteHistoryOf("project", [live], null)).toBe(null);
  expect(vaultNoteHistoryOf("project", [live, waits], null)).toBe("project");
  expect(vaultNoteHistoryOf("project", [live], "project")).toBe("project");
  expect(vaultNoteHistoryOf("project", [live], "another")).toBe(null);
  expect(vaultNoteHistoryOf("project", [], "project")).toBe(null);
  expect(vaultNoteHistoryOf(null, [live], null)).toBe(null);
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | return waits || after(change.at, spokeAt); → return after(change.at, spokeAt);
it("CDS-VAULTINTURN: A value saved while the Mate worked and still waiting on a restart is told with the next message from any page load, one its services already run is not, and this client's own writes always are; breaks: the Vault promises a restart with the next message and it never comes", () => {
  const messages = [
    { role: "user", text: "Add checkout", createdAt: "2026-12-30T01:40:00Z" },
    { role: "assistant", text: "Done.", createdAt: "2026-12-30T01:42:54Z" },
  ];
  const app = { serviceId: "s-app", hostname: "appstage" };
  const change = (key: string, at: string, restart: ReadonlyArray<typeof app>): VaultChange => ({
    scope: { kind: "service", serviceId: app.serviceId },
    hostname: app.hostname,
    key,
    kind: "added",
    sensitive: true,
    at,
    impact: { restart, unread: false, literal: [] },
  });
  const waiting = change("WAITING", "2026-12-30T01:41:00Z", [app]);
  const live = change("LIVE", "2026-12-30T01:41:30Z", []);
  const later = change("LATER", "2026-12-30T01:44:00Z", []);
  expect(Date.parse(waiting.at)).toBeGreaterThan(Date.parse(agentLastHeardAt(messages) ?? ""));
  const told = (own: ReadonlyArray<VaultChange>) =>
    vaultNews([waiting, live, later], own, agentLastSpokeAt(messages)).map(({ key }) => key);
  expect(told([])).toEqual(["WAITING", "LATER"]);
  expect(told([live])).toEqual(["WAITING", "LIVE", "LATER"]);
});
