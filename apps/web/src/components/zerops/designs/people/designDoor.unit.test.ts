import { expect, it } from "vite-plus/test";

import { designDoor } from "./designDoor";

const here = { projectId: "p-ana", name: "Juno", groupId: "shop", project: "Plant shop" };
const mira = { projectId: "p-mira", name: "Opal", groupId: "shop" };
const elsewhere = { projectId: "p-mira-2", name: "Wren", groupId: "blog" };

// witness: apps/web/src/components/zerops/designs/people/designDoor.ts | (mate) => mate.groupId === here.groupId && mate.projectId !== here.projectId, → (mate) => mate.projectId !== here.projectId,
it("PPL-DOOR: A design opens on the Mate the person operates; on a colleague's it opens in their own Mate of that project, never one of another project; with none there it opens nowhere and names the project", () => {
  expect(designDoor({ operates: true, here, own: [] })).toEqual({ kind: "here" });
  expect(designDoor({ operates: false, here, own: [elsewhere, mira] })).toEqual({
    kind: "own",
    projectId: "p-mira",
    name: "Opal",
  });
  expect(designDoor({ operates: false, here, own: [elsewhere] })).toEqual({
    kind: "none",
    project: "Plant shop",
  });
});
