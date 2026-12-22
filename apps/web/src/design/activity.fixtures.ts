import type { HqActivityEntry } from "@t3tools/shared/hqActivity";
import type { ComponentProps } from "react";
import type { ActivityPagesView } from "~/components/settings/ActivitySettings";
import type { ActivityPage } from "~/components/settings/activitySettings.logic";

import { minutesAgo } from "./time.fixtures";

function page(
  entries: ReadonlyArray<HqActivityEntry>,
  before: string | null = null,
  next: string | null = null,
): ActivityPage {
  return { before, read: { state: "known", stale: false, page: { entries, next } } };
}

const opened = {
  id: "opened",
  at: minutesAgo(18),
  action: "opened",
  outcome: "ok",
  actor: { kind: "person", userId: "avery-w" },
  appId: "sprig",
  repo: "web",
  number: 3,
  subjectId: null,
  subjectLabel: "Add a contact page",
  sha: null,
  endedAt: null,
} satisfies HqActivityEntry;

const members = new Map([
  ["avery-w", "Avery Park (avery@studio.example)"],
  ["avery-b", "Avery Park (87d135)"],
]);

export const sharedNameActivity = {
  names: {
    person: (id) => members.get(id),
    mate: () => undefined,
    project: () => undefined,
    listedByHq: null,
  },
  onOlder: () => {},
  again: () => {},
  pages: [
    page([
      {
        ...opened,
        id: "merged",
        at: minutesAgo(7),
        action: "merged",
        actor: { kind: "person", userId: "avery-b" },
      },
      opened,
    ]),
  ],
} satisfies ComponentProps<typeof ActivityPagesView>;

const refresh = {
  id: "latest-refresh",
  at: new Date(2026, 10, 29, 8).toISOString(),
  action: "mate_git_credential_issued",
  outcome: "ok",
  actor: { kind: "mate", mateProjectId: "mate-wren", forUserId: null },
  appId: null,
  repo: null,
  number: null,
  subjectId: null,
  subjectLabel: null,
  sha: null,
  endedAt: null,
} satisfies HqActivityEntry;

const mates = new Map([
  ["mate-wren", "Wren"],
  ["mate-mira", "Mira"],
]);
const projects = new Map([
  ["mate-wren", "Sprig - Wren"],
  ["mate-mira", "Sprig - Mira"],
]);

const namedActivity = {
  ...sharedNameActivity,
  names: {
    ...sharedNameActivity.names,
    mate: (id) => mates.get(id),
    project: (id) => projects.get(id),
    listedByHq: (id) => mates.has(id),
  },
  pages: [
    page(
      [
        refresh,
        {
          ...refresh,
          id: "revocation",
          action: "mate_git_credential_revoked",
          actor: { kind: "core" },
          subjectId: "b1c2d3e4f5g6h7i8j9k0l1",
        },
        {
          ...refresh,
          id: "mira-refresh",
          actor: { kind: "mate", mateProjectId: "mate-mira", forUserId: null },
        },
      ],
      null,
      "mira-refresh",
    ),
    page(
      [
        { ...refresh, id: "earlier-refresh", at: new Date(2026, 10, 29, 7).toISOString() },
        {
          ...refresh,
          id: "failed-refresh",
          at: new Date(2026, 10, 29, 6).toISOString(),
          outcome: "failed",
        },
        { ...refresh, id: "yesterday-refresh", at: new Date(2026, 10, 28, 22).toISOString() },
      ],
      "mira-refresh",
    ),
  ],
} satisfies ComponentProps<typeof ActivityPagesView>;

export const productNameActivity = {
  kind: "arrival",
  initial: {
    ...namedActivity,
    names: { ...sharedNameActivity.names, project: namedActivity.names.project },
  },
  props: namedActivity,
} as const;

const operatorCommand = {
  ...refresh,
  actor: { kind: "operator" },
  subjectId: "mate-wren",
} satisfies HqActivityEntry;

/** An operator's diagnostic sessions on a Mate between a restart, each one entry for its many reads. */
export const diagnosticActivity = {
  ...namedActivity,
  pages: [
    page([
      {
        ...operatorCommand,
        id: "session-short",
        at: minutesAgo(6),
        action: "diagnostic_session",
        subjectLabel: "journal",
        endedAt: minutesAgo(6),
      },
      {
        ...operatorCommand,
        id: "restart",
        at: minutesAgo(30),
        action: "mate_command_run",
        subjectLabel: "restart",
      },
      {
        ...operatorCommand,
        id: "session-long",
        at: minutesAgo(118),
        action: "diagnostic_session",
        subjectLabel: "conversations,directory,files,journal,state",
        endedAt: minutesAgo(31),
      },
    ]),
  ],
} satisfies ComponentProps<typeof ActivityPagesView>;
