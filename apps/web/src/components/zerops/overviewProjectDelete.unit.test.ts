import { expect, it } from "vite-plus/test";

import { UNREAD_PRESS, type ProjectPress } from "@t3tools/client-runtime/data";

import { projectDeleteActions } from "./projects/projectDelete";

// witness: apps/web/src/components/zerops/projects/emptyApps.logic.ts | mayDelete: press.kind !== "absent" → mayDelete: true
it("MN97: Overview offers a project's Delete where no Mate is in it or coming: pressable where offered, grey with its reason while something holds it or nobody has answered, and absent where deleting is never the reader's; breaks: a project whose contents HQ has not described has no Delete on Overview while the menu offers it", () => {
  const drawn = (withoutMate: boolean | undefined, press: ProjectPress) =>
    projectDeleteActions({
      group: { groupId: "shop", name: "Shop" },
      withoutMate,
      press,
      openDeletion: () => {},
    }).map((entry) => ("disabled" in entry ? [entry.disabled, entry.why] : []));
  const offered: ProjectPress = { kind: "offered" };
  const held: ProjectPress = { kind: "held", why: "A deploy is running." };
  const absent: ProjectPress = { kind: "absent", why: "Only an Owner or an Admin can." };
  expect(drawn(true, offered)).toEqual([[false, undefined]]);
  expect(drawn(true, held)).toEqual([[true, "A deploy is running."]]);
  expect(drawn(true, UNREAD_PRESS)).toEqual([[true, UNREAD_PRESS.why]]);
  expect(drawn(true, absent)).toEqual([]);
  for (const withoutMate of [false, undefined])
    for (const press of [offered, held, UNREAD_PRESS, absent])
      expect(drawn(withoutMate, press)).toEqual([]);
});
