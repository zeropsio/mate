import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { projectAccessOf } from "@t3tools/client-runtime/data/projectAccess";
import {
  settingsAccess,
  type SettingsAccessKey,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";

import { TeamInvitation } from "~/components/settings/TeamInvitePage";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { ProjectMergingLimit } from "~/components/zerops/projectMerging/ProjectMerging";
import { openMains } from "~/components/zerops/projectMerging/projectMerging.logic";
import {
  cellChange,
  type AccessRow,
  type CellChoice,
} from "@t3tools/client-runtime/zerops/accessTable";
import type { AccessPick } from "~/components/zerops/projects/ProjectAccessChips";
import { cellKey } from "~/components/zerops/projects/ProjectAccessTable";
import { hqProjectsChanges } from "@t3tools/client-runtime/zerops/projectPeople";
import type { useAccessChanges } from "~/components/zerops/projects/ProjectPeople";
import { useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { useTeamOffers } from "~/zerops/usePlatformCapabilities";
import type { AppMergers } from "~/zerops/useAppMergers";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import type { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { addAccessKey } from "./access.logic";
import { AccessView } from "./AccessView";
import { useProjectAccessReads } from "./useProjectAccess";

const UNREAD_ACCESS = Atom.make<SettingsAccessRead>({
  projects: {},
  stages: {},
});

export function AccessSection({
  accessChanges,
  groupId,
  requests,
  repos,
}: {
  readonly accessChanges: ReturnType<typeof useAccessChanges>;
  readonly groupId: string;
  readonly requests: ReturnType<typeof useReadAccessRequests>;
  readonly repos: ProjectRepositories["shown"];
}) {
  const { orgId, merging, base, places, availability, editAccess } = useProjectAccessReads(groupId);
  const { invite } = useTeamOffers();
  const [inviting, setInviting] = useState(false);
  const { changes, onContinue, onDelete, saving, start, troubles, writable } = accessChanges;
  const projectIds = useMemo(() => places.map(({ projectId }) => projectId), [places]);
  // Hold the same reads when a place is renamed or HQ publishes new job progress.
  const identity =
    orgId === null || availability !== "known"
      ? null
      : JSON.stringify({
          orgId,
          appId: groupId,
          projectIds,
          stageIds: [],
        } satisfies SettingsAccessKey);
  const accessKey = useMemo(
    () => (identity === null ? null : (JSON.parse(identity) as SettingsAccessKey)),
    [identity],
  );
  const { projects: offers } = useProjection(settingsAccess, accessKey, UNREAD_ACCESS);
  const host = useSettingsReadHost("access");
  useEffect(() => {
    if (accessKey !== null && host !== null) return host.demand(accessKey);
  }, [accessKey, host]);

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

  const asks = requests.available;
  const limits = merging.save !== undefined;
  const invites = invite && writable;
  const mergers = merging.people;
  const mergingEditable = merging.editable;
  const access = useMemo(
    () =>
      projectAccessOf(
        {
          appId: groupId,
          availability,
          changes,
          editAccess,
          merging: { people: mergers, editable: mergingEditable },
          offers,
          people: { ...base, projects: places },
          requests: requests.read,
        },
        { grants: writable, requests: asks, merging: limits, invite: invites },
      ),
    [
      asks,
      availability,
      base,
      changes,
      editAccess,
      groupId,
      invites,
      limits,
      mergers,
      mergingEditable,
      offers,
      places,
      requests.read,
      writable,
    ],
  );

  return (
    <>
      <AccessView
        access={access}
        {...(merging.save === undefined
          ? {}
          : { merging: <MergingChoices groupId={groupId} merging={merging} repos={repos} /> })}
        {...(requests.available ? { requestActions: requests } : {})}
        {...(invite && writable ? { onInvite: () => setInviting(true) } : {})}
        {...(writable
          ? { grantActions: { changeGrant, addAccess, onContinue, onDelete, saving, troubles } }
          : {})}
      />
      {inviting ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setInviting(false);
          }}
        >
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>Invite a person</DialogTitle>
            </DialogHeader>
            <DialogPanel>
              <TeamInvitation embedded from={groupId} onSent={() => setInviting(false)} />
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      ) : null}
    </>
  );
}

function MergingChoices({
  groupId,
  merging,
  repos,
}: {
  readonly groupId: string;
  readonly merging: AppMergers;
  readonly repos: ProjectRepositories["shown"];
}) {
  const rules = useRepoGovernance(groupId).of;
  return <ProjectMergingLimit merging={merging} open={openMains(repos, rules)} />;
}
