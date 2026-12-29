import type { ContextMenuItem } from "@t3tools/contracts";

/** Ids for the per-thread action menu. */
export type ThreadActionMenuId =
  | "new-thread-on-branch"
  | "filter-by-project"
  | "mark-unread"
  | "copy"
  | "copy-path"
  | "copy-branch"
  | "copy-thread-id"
  | "archive";

export interface ThreadActionMenuState {
  readonly branch: string | null;
  /** When its latest turn finished: unread means that answer, so before the first there is none. */
  readonly completedAt: string | null;
  /**
   * Project scoping for the thread list. Null on surfaces with no scoped
   * list behind the menu (the chat header), where the item must not show.
   */
  readonly projectFilter: {
    readonly label: string;
    /** True when the list is already scoped to this thread's project. */
    readonly isActive: boolean;
  } | null;
  /** The thread is an automated Mate's: tasks start its turns, so no new thread is offered. */
  readonly automatedMate?: boolean | undefined;
}

/**
 * Single source for the per-thread action menu: the sidebar row's right-click
 * menu and the chat header menu share labels and ordering.
 * Each surface supplies state for the actions it supports.
 */
export function buildThreadActionMenuItems(
  state: ThreadActionMenuState,
): ReadonlyArray<ContextMenuItem<ThreadActionMenuId>> {
  return [
    ...(state.branch && state.automatedMate !== true
      ? [
          {
            id: "new-thread-on-branch" as const,
            label: `New thread on ${state.branch}`,
            icon: "message-square-plus",
          },
        ]
      : []),
    ...(state.completedAt === null
      ? []
      : [
          {
            id: "mark-unread" as const,
            label: "Mark unread",
            icon: "mail-open",
            separatorBefore: true,
          },
        ]),
    ...(state.projectFilter
      ? [
          {
            id: "filter-by-project" as const,
            label: state.projectFilter.isActive
              ? "Show all projects"
              : `Filter by ${state.projectFilter.label}`,
            icon: "folder-tree",
          },
        ]
      : []),
    {
      id: "copy",
      label: "Copy",
      icon: "copy",
      separatorBefore: true,
      children: [
        { id: "copy-path", label: "Path", icon: "folder" },
        ...(state.branch
          ? [{ id: "copy-branch" as const, label: "Branch", icon: "git-branch" }]
          : []),
        { id: "copy-thread-id", label: "Thread ID", icon: "hash" },
      ],
    },
    // Archive removes the thread from the sidebar while keeping its
    // conversation under Settings > Archived chats, where Restore brings it back.
    {
      id: "archive",
      label: "Archive chat",
      icon: "archive",
      separatorBefore: true,
    },
  ];
}
