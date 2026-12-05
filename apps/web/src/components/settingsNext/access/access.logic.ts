import type {
  AccessOperationRow,
  ReadAccessRead,
  SettingsAccessRead,
} from "@t3tools/client-runtime/data";

import {
  cellChoices,
  type AccessCell,
  type AccessRow,
  type AccessTableView,
} from "~/components/zerops/projects/accessTable.logic";
import { changeConcerns } from "~/components/zerops/projects/projectPeople.logic";

export const addAccessKey = (projectId: string) => `add:${projectId}`;

export function offeredGrantCell(
  row: AccessRow,
  cell: AccessCell,
  offer: SettingsAccessRead["projects"][string],
): AccessCell | null {
  if (
    offer?.state !== "known" ||
    row.userId === undefined ||
    offer.members[row.userId]?.changeGrant !== true
  )
    return null;
  // HQ accepts Full, Read and removal of the explicit grant (the organization default).
  return {
    ...cell,
    choices: cellChoices(row.organizationRole, cell.level)
      .filter(({ choice }) => choice !== "none")
      .map((entry) => (entry.choice === "default" ? { ...entry, checked: cell.byDefault } : entry)),
    fixed: null,
  };
}

export function offeredAdditions(
  grants: Extract<AccessTableView, { readonly kind: "table" }>,
  projects: SettingsAccessRead["projects"],
) {
  const people = [
    ...grants.candidates,
    ...grants.rows.map((row) => ({ ...row, clientUserId: row.key })),
  ];
  return grants.columns.flatMap((column) => {
    const offer = projects[column.projectId];
    if (offer?.state !== "known" || !offer.may.addMember) return [];
    return [
      {
        column,
        candidates: people.filter(
          ({ userId }) => userId !== undefined && offer.members[userId]?.addMember === true,
        ),
      },
    ];
  });
}

/** Organization reads carry other projects too. Only named targets belong in this section. */
export function accessActivity(
  scope: { readonly appId: string; readonly projectIds: ReadonlyArray<string> },
  requests: ReadAccessRead,
  changes: ReadonlyArray<AccessOperationRow>,
) {
  return {
    requests:
      requests.state === "known"
        ? requests.requests.filter(({ projectId }) => scope.projectIds.includes(projectId))
        : [],
    changes: changes.filter(
      (change) =>
        (change.appId !== undefined || change.projectIds !== undefined) &&
        changeConcerns(change, scope),
    ),
  };
}
