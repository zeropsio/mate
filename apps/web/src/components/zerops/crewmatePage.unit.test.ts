import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { expect, it } from "vite-plus/test";

import {
  crewAsksFirst,
  crewmateNeedsFresh,
  crewmatePage,
  crewmateSaveCommand,
  crewPersonaKept,
} from "./crew/CrewEditors.logic";

const theo = {
  known: { handle: "backend" },
  standing: crewSnapshotFixture().crewmates[1]!,
  name: "Theo",
  seat: "writer",
  otherLead: "Ines",
  places: 2,
  personaKept: true,
} as const;

// witness: apps/web/src/components/zerops/crew/CrewEditors.logic.ts | conversation: fresh ? null : threadId === null ? "off" : "open", → conversation: fresh ? null : "open",
it("MN495: A crewmate's page opens its conversation only once it has one in this crew, and someone new offers neither a conversation nor a seat before it is added; breaks: Open conversation opens nothing for a crewmate that has not worked here yet, or someone new is offered a seat it does not hold", () => {
  expect(crewmatePage(theo)).toMatchObject({
    conversation: "open",
    seat: { leadTaken: "Ines" },
    add: null,
  });
  const idle = { ...theo.standing, currentThreadId: null };
  expect(crewmatePage({ ...theo, standing: idle })).toMatchObject({
    conversation: "off",
    menu: { clear: false },
  });
  expect(crewmatePage({ ...theo, known: undefined, standing: undefined })).toMatchObject({
    conversation: null,
    menu: null,
    seat: null,
  });
});

// witness: apps/web/src/components/zerops/crew/CrewEditors.logic.ts | input.known?.handle ?? input.standing?.handle → input.known?.handle
it("MN-REMOVE-TARGET: Remove targets the builder on the page even before the crew files load; breaks: the menu closes without asking for confirmation", () => {
  for (const [input, clear] of [
    [{ ...theo, known: undefined }, true],
    [theo, true],
    [{ ...theo, standing: undefined }, false],
  ] as const) {
    expect(crewmatePage(input).menu).toEqual({ handle: "backend", clear });
  }
});

// witness: apps/web/src/components/zerops/crew/CrewEditors.logic.ts | add: fresh ? input.name.trim() !== "" : null, → add: fresh ? input.name !== "" : null,
it("MN496: Someone new is added only once it has a name: Add to the crew stays off while its name is blank or only spaces; breaks: a crewmate with no name is written to the crew home", () => {
  const fresh = { ...theo, known: undefined, standing: undefined };
  expect(crewmatePage({ ...fresh, name: "" }).add).toBe(false);
  expect(crewmatePage({ ...fresh, name: "   " }).add).toBe(false);
  expect(crewmatePage({ ...fresh, name: "Pax" }).add).toBe(true);
});

// witness: apps/web/src/components/zerops/crew/CrewEditors.logic.ts | before.kind !== after.kind || → false ||
it("MN497: A crewmate saved with another login, seat or dev service starts a fresh conversation, and one saved with only its job, name, face or persona changed carries on in its own; breaks: the Mate refuses the save of a crewmate moved to another seat", () => {
  const builder = { login: "claudeAgent", kind: "writer", host: "appdev" } as const;
  const fresh = (after: Parameters<typeof crewmateNeedsFresh>[1]) =>
    crewmateSaveCommand({
      handle: "theo",
      onRoster: true,
      crewApplied: true,
      fresh: crewmateNeedsFresh(builder, after),
    });
  expect(fresh(builder)).toEqual({ _tag: "jobSave", handle: "theo", apply: "nextTurn" });
  expect(fresh({ ...builder, login: "codex" })).toEqual({
    _tag: "jobSave",
    handle: "theo",
    apply: "fresh",
  });
  expect(fresh({ login: "claudeAgent", kind: "reader", host: undefined })).toEqual({
    _tag: "jobSave",
    handle: "theo",
    apply: "fresh",
  });
  expect(fresh({ ...builder, kind: "lead" })).toMatchObject({ apply: "fresh" });
  expect(fresh({ ...builder, host: "apidev" })).toMatchObject({ apply: "fresh" });
});

// witness: apps/web/src/components/zerops/crew/CrewEditors.logic.ts | crewmates.length === 0 || crewmates.some((crewmate) => "persona" in crewmate); → crewmates.length === 0 || crewmates.some((crewmate) => crewmate.persona != null);
it("MN498: A crewmate's persona is offered wherever its Mate keeps one, crewmates with none yet included, and not where the Mate reports its crewmates without one; breaks: a Mate whose crewmates have no persona yet never offers one, or an older Mate is sent a persona it refuses", () => {
  const [lead, builder] = crewSnapshotFixture().crewmates;
  expect(
    crewPersonaKept([
      { ...lead!, persona: null },
      { ...builder!, persona: null },
    ]),
  ).toBe(true);
  expect(crewPersonaKept([lead!, builder!])).toBe(false);
  expect(crewPersonaKept([])).toBe(true);
});

// witness: apps/web/src/components/zerops/crew/CrewEditors.logic.ts |   return { on: definition.leadAsksFirst === true, offered: hasLead }; →   return { on: hasLead && definition.leadAsksFirst === true, offered: hasLead };
it("MN-ASKS-FIRST: A crew's Lead asks before building is off unless its home turns it on, shows that setting whether or not a lead sits, and is pressable only once one does, so adding a lead never turns it under the person; breaks: a crew that asks first shows off and turns itself on as its lead is added", () => {
  expect([
    crewAsksFirst({}, false),
    crewAsksFirst({}, true),
    crewAsksFirst({ leadAsksFirst: true }, false),
    crewAsksFirst({ leadAsksFirst: true }, true),
  ]).toEqual([
    { on: false, offered: false },
    { on: false, offered: true },
    { on: true, offered: false },
    { on: true, offered: true },
  ]);
});
