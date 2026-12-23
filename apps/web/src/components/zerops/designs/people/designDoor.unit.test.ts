import { expect, it } from "vite-plus/test";

import { designDoor, lookLine } from "./designDoor";

const here = { projectId: "p-ana", name: "Juno", groupId: "shop" };
const mira = { projectId: "p-mira", name: "Mira", groupId: "shop" };
const elsewhere = { projectId: "p-mira-2", name: "Wren", groupId: "blog" };

// witness: apps/web/src/components/zerops/designs/people/designDoor.ts | (mate) => mate.groupId === here.groupId && mate.projectId !== here.projectId, → (mate) => mate.projectId !== here.projectId,
it("PPL-DOOR: A design opens to use on the Mate the person operates; on a colleague's it opens there to look, with the way on to the person's own Mate of that project, never one of another project; with none there it is only to look; breaks: a colleague's design will not open, or offers editing in a Mate of another project", () => {
  expect(designDoor({ operates: true, here, owner: null, own: [] })).toEqual({ kind: "use" });
  const look = designDoor({ operates: false, here, owner: "Ana", own: [elsewhere, mira] });
  expect(look).toEqual({
    kind: "look",
    owner: "Ana",
    edit: { projectId: "p-mira", name: "Mira" },
  });
  expect(lookLine(look as Extract<typeof look, { kind: "look" }>)).toEqual({
    words: "Ana's design",
    press: "Edit in Mira",
  });
  const none = designDoor({ operates: false, here, owner: "Ana", own: [elsewhere] });
  expect(none).toEqual({ kind: "look", owner: "Ana", edit: null });
  expect(lookLine(none as Extract<typeof none, { kind: "look" }>)).toEqual({
    words: "View only",
    press: null,
  });
});
