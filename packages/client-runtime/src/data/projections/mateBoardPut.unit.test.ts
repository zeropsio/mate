import { expect, it } from "vite-plus/test";

import { mateBoardPutOf, type MateBoardPutFacts } from "./mateBoardPut.ts";

const PLACED: MateBoardPutFacts = {
  placementsRead: true,
  mate: true,
  deleting: false,
  application: { id: "a-store", name: "Store" },
  mayPut: () => true,
};

// witness: packages/client-runtime/src/data/projections/mateBoardPut.ts | if (!facts.placementsRead) return { kind: "reading" }; → if (false) return { kind: "reading" };
it("PJ-BOARD-FOR: A Mate's Board takes a task for it from the reader only where HQ's placements are read whole, the Mate stands and is placed, and the reader develops in its application; while placements or its application's offers are read it stands read, never gone; breaks: a Chief's card calls a colleague's Mate gone while the page loads, or offers Put on board where HQ refuses it", () => {
  const of = (patch: Partial<MateBoardPutFacts>) => mateBoardPutOf({ ...PLACED, ...patch });
  expect({
    ready: of({}),
    placementsUnread: of({ placementsRead: false, mate: false }),
    noMate: of({ mate: false }),
    deleting: of({ deleting: true }),
    unplaced: of({ application: undefined }),
    offersUnread: of({ mayPut: () => undefined }),
    notDeveloper: of({ mayPut: () => false }),
  }).toEqual({
    ready: { kind: "ready", appId: "a-store", appName: "Store" },
    placementsUnread: { kind: "reading" },
    noMate: { kind: "gone" },
    deleting: { kind: "gone" },
    unplaced: { kind: "unplaced" },
    offersUnread: { kind: "reading" },
    notDeveloper: { kind: "notDeveloper", appName: "Store" },
  });
});
