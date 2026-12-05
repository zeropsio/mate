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
  organizationRole: "OWNER",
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
  organizationRole: "NO_ACCESS",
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

const noOffers = { may: { invite: false, addMember: false }, members: {} };
const noWrite = async () => {};

const base: Props = {
  access: {
    organization: { state: "known", ...noOffers },
    projects: {
      production: { state: "known", ...noOffers, projectId: "production" },
      juniper: { state: "known", ...noOffers, projectId: "juniper" },
    },
    stages: { "git-stage": { state: "withheld" } },
  },
  changes: [],
  faces: { juniper: { tint: "sky", shape: "hexagon" } },
  gitStages: [{ id: "git-stage", label: "Git Stage" }],
  grantActions: { saving: new Set(), troubles: {}, changeGrant: noWrite, addAccess: noWrite },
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
  may: { grant: false, decline: false },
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

export default defineFlow<(typeof states.states)[number], Props, Props["grants"]["kind"]>(states, {
  view: AccessView,
  frame: "page",
  states: {
    reader: {
      ...base,
      requestActions: { busy: new Set(), troubles: {}, grant: noWrite, decline: noWrite },
      requests: { state: "known", requests: [request] },
    },
    "reviewing-requests": {
      ...base,
      requestActions: { busy: new Set(), troubles: {}, grant: noWrite, decline: noWrite },
      requests: {
        state: "known",
        requests: [
          { ...request, may: { grant: true, decline: false } },
          { ...request, id: "lena-asks", userId: "lena", may: { grant: false, decline: true } },
        ],
      },
    },
    "changing-grants": {
      ...base,
      access: {
        organization: {
          state: "known",
          ...noOffers,
          may: { ...noOffers.may, invite: true },
        },
        projects: {
          production: {
            state: "known",
            projectId: "production",
            may: { invite: true, addMember: true },
            members: {
              lena: { changeGrant: false, addMember: false },
              rob: { changeGrant: false, addMember: true },
            },
          },
          juniper: {
            state: "known",
            projectId: "juniper",
            may: { invite: true, addMember: false },
            members: {
              lena: { changeGrant: false, addMember: false },
              rob: { changeGrant: true, addMember: false },
            },
          },
        },
        stages: {
          "git-stage": {
            state: "known",
            repositories: [{ repo: "orchard", access: "listed", readers: ["lena-git", "rob-git"] }],
          },
        },
      },
    },
    reading: {
      ...base,
      access: { organization: { state: "reading" }, projects: {}, stages: {} },
      grants: { kind: "reading" },
      requests: { state: "reading" },
      gitStages: [],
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
