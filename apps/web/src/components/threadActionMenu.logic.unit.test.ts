import { expect, it } from "vite-plus/test";

import { buildThreadActionMenuItems, type ThreadActionMenuState } from "./threadActionMenu.logic";

// A conversation is named by its latest ask: a title typed for it would change nothing anyone reads.
// witness: apps/web/src/components/threadActionMenu.logic.ts | { id: "mark-unread", label: "Mark unread", → { id: "rename" as never, label: "Rename thread",
it("RPB-MENU-ACTS: the menu of a conversation holds no act that changes nothing", () => {
  const states: ReadonlyArray<ThreadActionMenuState> = [null, "f/porch-lamp"].flatMap((branch) =>
    [null, { label: "Porch", isActive: false }, { label: "Porch", isActive: true }].flatMap(
      (projectFilter) =>
        [false, true].map((automatedMate) => ({ branch, projectFilter, automatedMate })),
    ),
  );
  const offered = states.flatMap((state) =>
    buildThreadActionMenuItems(state).map(({ id }): string => id),
  );
  expect([...new Set(offered)].toSorted()).toEqual([
    "archive",
    "copy",
    "filter-by-project",
    "mark-unread",
    "new-thread-on-branch",
  ]);
});
