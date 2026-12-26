import { expect, it } from "vite-plus/test";

import type { VaultChange } from "@t3tools/client-runtime/data";

import { tellAddresses, toldAddressKeys } from "./addressTurnNotes";
import { notesCameBack, notesWent } from "./turnNotesBack";
import { hideVaultChanges, recordVaultWrite, vaultWritesOf } from "./vaultTurnNotes";

const write = (key: string, kind: "added" | "changed", at: string) =>
  ({ scope: { kind: "shared" }, key, kind, at }) as VaultChange;

// witness: apps/web/src/zerops/vaultTurnNotes.ts | reduce(heldWrites, written), → slice(),
it("CDS-NOTESBACK: The vault writes a message its Mate never read told are the next message's to tell, once and as they stand by then; breaks: the Mate never hears that a key was replaced", () => {
  const told = write("A", "added", "2026-01-01T00:00:00Z");
  recordVaultWrite("project", told);
  notesWent("m1", [hideVaultChanges("mate:c1", "project", [told]), undefined]);
  expect(vaultWritesOf("project")).toEqual([]);
  recordVaultWrite("project", write("A", "changed", "2026-01-02T00:00:00Z"));
  notesCameBack(["elsewhere", "m1"]);
  notesCameBack(["m1"]);
  expect(vaultWritesOf("project")).toEqual([write("A", "added", "2026-01-02T00:00:00Z")]);
});

// witness: apps/web/src/zerops/turnNotesBack.ts | of messageIds.toReversed()) { → of messageIds) {
it("CDS-ADDRESSBACK: An address two messages told that their Mate never read is news again, and one a later message told stays told; breaks: the Mate never hears where production answers", () => {
  tellAddresses("mate:c1", { production: ["https://a.example"] });
  const first = toldAddressKeys("mate:c1", "production");
  notesWent("m1", [tellAddresses("mate:c1", { production: ["https://b.example"] })]);
  notesWent("m2", [tellAddresses("mate:c1", { production: ["https://c.example"] })]);
  notesCameBack(["m1", "m2"]);
  expect(toldAddressKeys("mate:c1", "production")).toEqual(first);

  notesWent("m3", [tellAddresses("mate:c1", { production: ["https://b.example"] })]);
  tellAddresses("mate:c1", { production: ["https://c.example"] });
  const later = toldAddressKeys("mate:c1", "production");
  notesCameBack(["m3"]);
  expect(toldAddressKeys("mate:c1", "production")).toEqual(later);
});
