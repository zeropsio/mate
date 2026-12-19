import { expect, it } from "vite-plus/test";

import { makeWorkspaceFileDropHandlers } from "./workspaceFileDrop";

// witness: apps/web/src/components/chat/workspaceFileDrop.ts | if (item.kind === "file" && item.type.startsWith("image/") && item.getAsFile() === null) { → if (item.kind === "file" && item.type.startsWith("image/") && item.getAsFile() !== null) {
it("CS-PICTURE-NOT-READY: A photo dropped before it has arrived from the phone tells the person to try again, while one that has arrived attaches without that word; breaks: the drop does nothing and says nothing", () => {
  const said: string[] = [];
  const attached: string[] = [];
  const drop = makeWorkspaceFileDropHandlers({
    setDragActive: () => undefined,
    addFiles: (files) => attached.push(...files.map((file) => file.name)),
    addFolders: () => undefined,
    pictureNotReady: () => said.push("not ready"),
  });
  const dropOf = (file: File | null) => ({
    dataTransfer: {
      types: ["Files"],
      files: file === null ? [] : [file],
      items: [
        {
          kind: "file",
          type: "image/png",
          getAsFile: () => file,
          webkitGetAsEntry: () => ({ isDirectory: false }),
        },
      ],
      dropEffect: "none",
    },
    relatedTarget: null,
    currentTarget: { contains: () => false },
    preventDefault: () => undefined,
  });

  drop.onDrop(dropOf(null));
  expect(said).toEqual(["not ready"]);
  expect(attached).toEqual([]);

  drop.onDrop(dropOf(new File(["png"], "photo.png", { type: "image/png" })));
  expect(said).toEqual(["not ready"]);
  expect(attached).toEqual(["photo.png"]);
});
