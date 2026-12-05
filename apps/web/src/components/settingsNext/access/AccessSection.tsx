import {
  appEnvironments,
  settingsAccess,
  type AppEnvironmentsRead,
  type SettingsAccessKey,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { readMateFace } from "@t3tools/shared/mateFaces";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import {
  accessTable,
  cellChange,
  type AccessRow,
  type CellChoice,
} from "~/components/zerops/projects/accessTable.logic";
import type { AccessPick } from "~/components/zerops/projects/ProjectAccessChips";
import { cellKey } from "~/components/zerops/projects/ProjectAccessTable";
import { hqProjectsChanges } from "~/components/zerops/projects/projectPeople.logic";
import {
  useAccessChanges,
  useProjectAccessFacts,
} from "~/components/zerops/projects/ProjectPeople";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { useHqStructure } from "~/zerops/useHqOffers";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { addAccessKey } from "./access.logic";
import { AccessView } from "./AccessView";

const UNREAD_ENVIRONMENTS = Atom.make<AppEnvironmentsRead>({ environments: undefined, unread: [] });
const UNREAD_ACCESS = Atom.make<SettingsAccessRead>({
  organization: { state: "reading" },
  projects: {},
  stages: {},
});

export function AccessSection({ groupId }: { readonly groupId: string }) {
  const { base, projects, hidden } = useProjectAccessFacts(groupId);
  const { changes, onContinue, onDelete, saving, start, troubles, writable } = useAccessChanges();
  const requests = useReadAccessRequests(true, changes);
  const orgId = useAccountOrgId();
  const structure = useHqStructure();
  const app = structure?.apps.find(({ id }) => id === groupId);
  const { environments } = useProjection(
    appEnvironments,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_ENVIRONMENTS,
  );
  const places = useMemo(() => [...projects, ...hidden], [hidden, projects]);
  const projectIds = useMemo(() => places.map(({ projectId }) => projectId), [places]);
  const gitStages = useMemo(
    () =>
      environments?.flatMap(({ id, name, tier, target }) =>
        tier === "stage" && target.kind === "git"
          ? [{ id, label: environmentTitle(tier, name) }]
          : [],
      ) ?? [],
    [environments],
  );
  // Hold the same reads when a place is renamed or HQ publishes new job progress.
  const identity =
    orgId === null || app === undefined
      ? null
      : JSON.stringify({
          orgId,
          appId: groupId,
          projectIds,
          stageIds: gitStages.map(({ id }) => id),
        } satisfies SettingsAccessKey);
  const accessKey = useMemo(
    () => (identity === null ? null : (JSON.parse(identity) as SettingsAccessKey)),
    [identity],
  );
  const access = useProjection(settingsAccess, accessKey, UNREAD_ACCESS);
  const host = useSettingsReadHost("access");
  useEffect(() => {
    if (accessKey !== null && host !== null) return host.demand(accessKey);
  }, [accessKey, host]);

  const grants = useMemo(() => {
    if (structure === null) return { kind: "reading" } as const;
    if (app === undefined)
      return { kind: "unreadable", line: "This project is unavailable." } as const;
    return accessTable({ ...base, projects: places, viewer: undefined });
  }, [app, base, places, structure]);
  const faces = useMemo(
    () =>
      Object.fromEntries(
        app?.projects.flatMap(({ projectId, mate }) =>
          mate?.face === undefined ? [] : [[projectId, readMateFace(mate.face)]],
        ) ?? [],
      ),
    [app?.projects],
  );
  const changeGrant = (row: AccessRow, projectId: string, choice: CellChoice) =>
    start(
      cellKey(row, projectId),
      hqProjectsChanges(
        [
          cellChange({
            clientUserId: row.key,
            memberRole: row.organizationRole,
            projectId,
            choice,
          }),
        ],
        base.members.list,
      ),
    );
  const addAccess = (projectId: string, picks: ReadonlyArray<AccessPick>) =>
    start(
      addAccessKey(projectId),
      hqProjectsChanges(
        picks.map(({ candidate, level }) =>
          cellChange({
            clientUserId: candidate.clientUserId,
            memberRole: undefined,
            projectId,
            choice: level,
          }),
        ),
        base.members.list,
      ),
    );

  return (
    <AccessView
      access={access}
      changes={changes}
      faces={faces}
      gitStages={gitStages}
      grants={grants}
      groupId={groupId}
      projectIds={projectIds}
      requests={requests.read}
      {...(requests.available ? { requestActions: requests } : {})}
      {...(writable
        ? { onContinue, onDelete, grantActions: { changeGrant, addAccess, saving, troubles } }
        : {})}
    />
  );
}
