import { expect, it } from "vite-plus/test";

import { frontDoorAsker } from "./frontDoorAsk";

const nova = { mateProjectId: "project-nova", name: "Nova" };
const opal = { mateProjectId: "project-opal", name: "Opal" };
const asked = (mate: typeof nova) => ({ kind: "mate" as const, ...mate });

// witness: apps/web/src/zerops/frontDoorAsk.ts | if (held?.kind === "mate" && offered.some((mate) => mate.mateProjectId === held.mateProjectId)) → if (held?.kind === "mate")
it("CDS-DOORASKER: The Mate a project's place rows ask to pick the front door stays while it is still offered and gives way to the next one offered once it leaves the list, never to the gone one; a held none gives way to the first Mate that appears; reading until the listing settles, none when it settles with no Mate; breaks: the press asks a Mate that no longer exists, its label moves to another Mate under the cursor, or a Mate made after the page opened is never offered", () => {
  expect(frontDoorAsker(undefined, [nova], false)).toEqual({ kind: "reading" });
  expect(frontDoorAsker(undefined, [], true)).toEqual({ kind: "none" });
  expect(frontDoorAsker(undefined, [nova, opal], true)).toEqual(asked(nova));
  const held = asked(nova);
  expect(frontDoorAsker(held, [opal, nova], true)).toBe(held);
  expect(frontDoorAsker(held, [opal], true)).toEqual(asked(opal));
  expect(frontDoorAsker(held, [], true)).toEqual({ kind: "none" });
  const none = frontDoorAsker(undefined, [], true);
  expect(frontDoorAsker(none, [], true)).toBe(none);
  expect(frontDoorAsker(none, [opal], true)).toEqual(asked(opal));
});
