import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { projectAccessOf } from "@t3tools/client-runtime/data/projectAccess";
import { useMemo, useState } from "react";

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
  ADD_TROUBLE,
  type AccessChoice,
  type AccessPick,
} from "~/components/zerops/projects/ProjectAccessChips";
import {
  accessChanges as placeChanges,
  hqProjectsChanges,
  type ProjectPerson,
} from "@t3tools/client-runtime/zerops/projectPeople";
import type { useAccessChanges } from "~/components/zerops/projects/ProjectPeople";
import { useTeamOffers } from "~/zerops/usePlatformCapabilities";
import type { AppMergers } from "~/zerops/useAppMergers";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import type { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { placeKey } from "./access.logic";
import { AccessView } from "./AccessView";
import { useProjectAccessReads } from "./useProjectAccess";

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
  const { merging, base, places, availability, editAccess } = useProjectAccessReads(groupId);
  const { invite } = useTeamOffers();
  const [inviting, setInviting] = useState(false);
  const { changes, onContinue, onDelete, saving, sending, start, troubles, writable } =
    accessChanges;
  const members = base.members.list;
  // A Mate of their own stays theirs, as HQ names its owner: no change here touches it.
  const ownedBy = (userId: string | undefined, projectId: string) =>
    userId !== undefined && base.owners[projectId] === userId ? [projectId] : [];

  const onChoose = (projectId: string, person: ProjectPerson, choice: AccessChoice) => {
    const change = person.change;
    if (change === null) return;
    // An invitation's access to this place ends as any grant here does: dropped.
    start(
      placeKey(projectId, person.key),
      hqProjectsChanges(
        placeChanges({
          clientUserId: change.clientUserId,
          projectIds: [projectId],
          owned: change.owned,
          choice: choice === "withdraw" ? "remove" : choice,
          grants: base.grants,
        }),
        members,
      ),
    );
  };
  const onAdd = (projectId: string, picks: ReadonlyArray<AccessPick>) =>
    start(
      placeKey(projectId, ADD_TROUBLE),
      hqProjectsChanges(
        picks.flatMap(({ candidate, level }) =>
          placeChanges({
            clientUserId: candidate.clientUserId,
            projectIds: [projectId],
            owned: ownedBy(candidate.userId, projectId),
            choice: level,
            grants: base.grants,
          }),
        ),
        members,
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
          sending: [...sending, ...requests.sending],
          editAccess,
          merging: { people: mergers, editable: mergingEditable },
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
      places,
      requests.read,
      requests.sending,
      sending,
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
          ? { grantActions: { onChoose, onAdd, onContinue, onDelete, saving, troubles } }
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
