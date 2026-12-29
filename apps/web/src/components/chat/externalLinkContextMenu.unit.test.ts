import { expect, it } from "vite-plus/test";

import { showExternalLinkContextMenu } from "./externalLinkContextMenu";

// Tying a pull request to a conversation is refused on every Mate, so its link never offers it.
// witness: apps/web/src/components/chat/externalLinkContextMenu.ts | { id: "copy-link", label: "Copy Link" }, → { id: "copy-link", label: "Copy Link" }, { id: "link-to-thread" as never, label: "Link to thread" },
it("CS-LINK-ACTS: a pull request's link offers nothing that is always refused", async () => {
  const offered: Array<string> = [];
  const link = {
    href: "https://github.com/ada/porch/pull/7",
    position: { x: 0, y: 0 },
    // What the conversation's page handed over for a pull request while the menu offered the tie.
    threadLinkAction: "link-to-thread",
    updateThreadLink: () => Promise.resolve(),
    showContextMenu: (items: ReadonlyArray<{ readonly id: string }>) => {
      offered.push(...items.map(({ id }) => id));
      return Promise.resolve(null);
    },
    openExternal: () => Promise.resolve(),
    copyLink: () => Promise.resolve(),
    reportFailure: () => undefined,
  };
  await showExternalLinkContextMenu(link);
  expect(offered).toEqual(["open-external", "copy-link"]);
});
