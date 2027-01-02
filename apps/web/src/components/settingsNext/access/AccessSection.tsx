import { projectAccessOf } from "@t3tools/client-runtime/data/projectAccess";
import { PlusIcon } from "lucide-react";
import { useMemo } from "react";

import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PageBody } from "~/components/ui/page";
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
import { ACCESS_TITLE, AccessHelp } from "~/components/zerops/project/projectHelp";
import type { useAccessChanges } from "~/components/zerops/projects/ProjectPeople";
import type { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { backToProject, PageTop } from "../PageTop";

import { placeKey } from "./access.logic";
import { AccessPeople, AccessView } from "./AccessView";
import { useProjectInvite } from "./useProjectInvite";
import { useProjectAccessReads } from "./useProjectAccess";

/**
 * The project's access as `projectAccess` answers it, with the presses that change it (a level or
 * the way out for one person on one place, people added to a place) for who may: the access page's
 * and a place's settings' one source.
 */
function useAccessAnswer(
  groupId: string,
  { accessChanges, requests }: AccessReads,
  /** What the surface offers beside its people: nothing it does not draw is waited for. */
  { asks, invites }: { readonly asks: boolean; readonly invites: boolean },
) {
  const { base, places, availability, editAccess } = useProjectAccessReads(groupId);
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

  const access = useMemo(
    () =>
      projectAccessOf(
        {
          appId: groupId,
          availability,
          changes,
          sending: [...sending, ...requests.sending],
          editAccess,
          people: { ...base, projects: places },
          requests: requests.read,
          refused: requests.refused,
        },
        { grants: writable, requests: asks, invite: invites },
      ),
    [
      asks,
      availability,
      base,
      changes,
      editAccess,
      groupId,
      invites,
      places,
      requests.read,
      requests.refused,
      requests.sending,
      sending,
      writable,
    ],
  );
  const grantActions = writable
    ? { onChoose, onAdd, onContinue, onDelete, saving, troubles }
    : undefined;
  return { access, grantActions };
}

/** What the project's access is read from: its changes under way and its asks. */
type AccessReads = Pick<Parameters<typeof AccessSection>[0], "accessChanges" | "requests">;

/** Who has access, a page under the project (`?tab=access`): its one press is Invite. */
export function AccessSection({
  accessChanges,
  groupId,
  requests,
}: {
  readonly accessChanges: ReturnType<typeof useAccessChanges>;
  readonly groupId: string;
  readonly requests: ReturnType<typeof useReadAccessRequests>;
}) {
  const invitation = useProjectInvite(groupId, accessChanges.writable);
  const { access, grantActions } = useAccessAnswer(
    groupId,
    { accessChanges, requests },
    { asks: requests.available, invites: invitation.open !== undefined },
  );
  return (
    <PageBody className="group/section" data-zerops-surface="project-access-page">
      <PageTop
        back={backToProject(groupId)}
        help={<AccessHelp />}
        name={ACCESS_TITLE}
        press={
          access.canInvite && access.people.kind !== "reading" ? (
            <Button onClick={invitation.open} size="sm" variant="secondary">
              <PlusIcon aria-hidden="true" />
              Invite
            </Button>
          ) : undefined
        }
      />
      <AccessView
        access={access}
        {...(requests.available ? { requestActions: requests } : {})}
        {...(grantActions === undefined ? {} : { grantActions })}
      />
      {invitation.dialog}
    </PageBody>
  );
}

/**
 * Who has access to one place of the project, on its settings: the access page's chips for that
 * place alone, a word only where somebody's level differs; a chip opens their level here, changed
 * as on the access page, and Add gives somebody access to it.
 */
export function PlaceAccessPeople({
  groupId,
  projectId,
  reads,
}: {
  readonly groupId: string;
  readonly projectId: string;
  /** The project's access changes and asks, read once for every page under it. */
  readonly reads: AccessReads;
}) {
  const { access, grantActions } = useAccessAnswer(groupId, reads, { asks: false, invites: false });
  const { people } = access;
  if (people.kind === "reading")
    return <Loading className="h-20" label="Reading who has access" shape="area" />;
  if (people.kind === "unreadable") return <Failure cause={people.line} size="line" />;
  return (
    <AccessPeople
      actions={grantActions}
      activeChanges={access.activeChanges}
      people={{ ...people, places: people.places.filter((place) => place.projectId === projectId) }}
    />
  );
}
