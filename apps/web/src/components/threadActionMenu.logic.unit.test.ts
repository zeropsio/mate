import { expect, it } from "vite-plus/test";

import { buildThreadActionMenuItems, type ThreadActionMenuState } from "./threadActionMenu.logic";

// A conversation is named by its latest ask: a title typed for it would change nothing anyone reads.
// witness: apps/web/src/components/threadActionMenu.logic.ts | id: "mark-unread" as const, → id: "rename" as never,
it("RPB-MENU-ACTS: the menu of a conversation holds no act that changes nothing", () => {
  const states: ReadonlyArray<ThreadActionMenuState> = [null, "f/porch-lamp"].flatMap((branch) =>
    [null, { label: "Porch", isActive: false }, { label: "Porch", isActive: true }].flatMap(
      (projectFilter) =>
        [false, true].map((automatedMate) => ({
          branch,
          completedAt: "2026-12-29T10:00:00.000Z",
          projectFilter,
          automatedMate,
        })),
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

// witness: apps/web/src/components/threadActionMenu.logic.ts | ...(state.completedAt === null → ...(state.completedAt === "never"
it("RPB-MENU-UNREAD: a conversation is marked unread only once a turn of it has finished", () => {
  const offered = (completedAt: string | null) =>
    buildThreadActionMenuItems({ branch: null, completedAt, projectFilter: null }).map(
      ({ id }): string => id,
    );
  expect(offered(null)).not.toContain("mark-unread");
  expect(offered("2026-12-29T10:00:00.000Z")).toContain("mark-unread");
});
