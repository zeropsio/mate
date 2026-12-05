import type { AccessOperationRow } from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import { AccessView } from "~/components/settingsNext/access/AccessView";
import type { AccessColumn, AccessRow } from "~/components/zerops/projects/accessTable.logic";

import { defineFlow } from "./mount";
import states from "./settings-access.states";

type Props = ComponentProps<typeof AccessView>;

const columns: ReadonlyArray<AccessColumn> = [
  { projectId: "production", kind: "production", label: "Production", owner: null, unread: false },
  { projectId: "juniper", kind: "mate", label: "Juniper", owner: null, unread: false },
];

const row: AccessRow = {
  key: "membership-lena",
  userId: "lena",
  name: "Lena Marsh",
  short: "Lena M.",
  initials: "LM",
  avatarUrl: null,
  email: null,
  role: "Owner",
  roleCode: "OWNER",
  you: true,
  self: false,
  pending: false,
  cells: [
    { projectId: "production", level: "full", byDefault: true, choices: [], fixed: null },
    { projectId: "juniper", level: "owner", byDefault: false, choices: [], fixed: null },
  ],
  everywhere: [],
  withdraw: false,
};

const reader: AccessRow = {
  ...row,
  key: "membership-rob",
  userId: "rob",
  name: "Rob Chen",
  short: "Rob C.",
  initials: "RC",
  role: "Guest",
  roleCode: "NO_ACCESS",
  you: false,
  cells: [
    { projectId: "production", level: "none", byDefault: true, choices: [], fixed: null },
    { projectId: "juniper", level: "read", byDefault: false, choices: [], fixed: null },
  ],
};

const table = {
  kind: "table",
  columns,
  rows: [row, reader],
  editable: false,
  invite: false,
  candidates: [],
} satisfies Props["grants"];

const base: Props = {
  changes: [],
  faces: { juniper: { tint: "sky", shape: "hexagon" } },
  gitStage: true,
  grants: table,
  groupId: "orchard",
  projectIds: ["production", "juniper"],
  requests: { state: "known", requests: [] },
};

const request = {
  id: "ask-production",
  userId: "rob",
  projectId: "production",
  askedAt: "2026-12-05T16:30:00Z",
};

const waiting: AccessOperationRow = {
  id: "grant-production",
  kind: "readAccess",
  projectIds: ["production"],
  userId: "rob",
  state: "waiting",
  phase: "Giving the read access they asked for",
  failure: "HQ needs your Zerops account again.",
  press: "Continue",
  continueBy: "lena",
  mine: true,
};

const running: AccessOperationRow = {
  id: "saving-juniper",
  kind: "projects",
  projectIds: ["juniper"],
  userId: "lena",
  state: "running",
  phase: "Giving their project access",
  mine: false,
};

const otherMaker: AccessOperationRow = {
  id: "another-project",
  kind: "app",
  appId: "other",
  userId: "rob",
  state: "waiting",
  phase: "Giving their project access",
  press: "Continue",
  continueBy: "another-maker",
  mine: false,
  endable: true,
};

const noWrite = async () => {};

export default defineFlow<(typeof states.states)[number], Props, Props["grants"]["kind"]>(states, {
  view: AccessView,
  frame: "page",
  states: {
    reader: { ...base, requests: { state: "known", requests: [request] } },
    reading: {
      ...base,
      grants: { kind: "reading" },
      requests: { state: "reading" },
      gitStage: undefined,
    },
    partial: {
      ...base,
      grants: {
        ...table,
        columns: columns.map((column) => ({ ...column, unread: column.kind === "production" })),
        rows: table.rows.map((person) => ({
          ...person,
          cells: person.cells.map((cell) =>
            cell.projectId === "production" ? { ...cell, level: "unknown" } : cell,
          ),
        })),
      },
    },
    unreadable: {
      ...base,
      grants: { kind: "unreadable", line: "Zerops doesn’t show you the member list." },
      requests: { state: "withheld" },
    },
    empty: { ...base, grants: { ...table, rows: [] } },
    recovery: {
      ...base,
      requests: { state: "known", requests: [request] },
      changes: [waiting, running, otherMaker],
      onContinue: noWrite,
      onDelete: noWrite,
    },
  },
});
