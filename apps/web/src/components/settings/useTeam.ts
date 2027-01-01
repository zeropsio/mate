/**
 * The team as the account's data layer holds it, for the Team page, a person's page and the
 * invitation: the member list and the grants of whoever the page names, held while it is drawn;
 * the projects the organization can give, by their Mate names; who is looking; the viewer's access
 * changes HQ runs; and each write as the account's operation, resolving once its owner answered —
 * or rejecting with what to tell the person.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  accessOperations,
  accountReadsAtom,
  initialStream,
  membersProjectRoles,
  NO_ACCESS_OPERATIONS,
  organizationMembers,
  shownHqProjectPeopleAtom,
  shownProjectsAtom,
  type MembersRead,
  type SampledRead,
} from "@t3tools/client-runtime/data";
import type { HqAccessChange } from "@t3tools/client-runtime/zerops/hq";
import { orgMateOwners, orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  useAccountDataOptional,
  useAccountOrgId,
  useDetailDemand,
  useProjection,
} from "~/zerops/accountData";
import { accessChangePress } from "~/zerops/accessChangePress";
import { useAccountOperationsOptional, type AccountOperations } from "~/zerops/accountOperations";
import { isChief } from "@t3tools/client-runtime/zerops/chief";
import { invitedNames } from "~/zerops/invitationMemory";
import { useGroupsHere } from "~/zerops/movedAway";
import { useOrgRight } from "~/zerops/useHqOffers";
import { accessRole } from "@t3tools/client-runtime/zerops/teamRoles";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useZeropsRegistry } from "~/zerops/useZeropsRegistry";
import { writeTrouble } from "~/zerops/zeropsWrite";

import { accessProjects, INVITE_UNCONFIRMED, inviteProjects } from "./teamMember.logic";
import {
  teamGrantIds,
  teamPeople,
  type TeamPerson,
  type TeamPlace,
  type TeamSendAgain,
} from "./teamSettings.logic";
import { failureWords } from "@t3tools/shared/failureWords";

const UNREAD_MEMBERS = Atom.make<MembersRead>({
  fact: { kind: "unknown" },
  coverage: "unknown",
  stream: initialStream({ parent: null, mode: "sampled" }),
  link: null,
  members: [],
  status: "loading",
  settled: false,
  refused: false,
});
const NO_OPERATIONS = Atom.make(NO_ACCESS_OPERATIONS);
const NO_MATE_OWNERS = Atom.make<ReturnType<typeof orgMateOwners.derive>>({});
const NO_MATE_ROWS = Atom.make<ReturnType<typeof orgMateRows.derive>>({});
const UNREAD_GRANTS = Atom.make<
  Readonly<Record<string, SampledRead<ReadonlyArray<{ projectId: string; roleCode: string }>>>>
>({});

type Intent = Parameters<AccountOperations["submit"]>[0];

/** Repeats an invitation after Zerops confirms the viewer, then follows HQ's access operation. */
export function useTeamResend({
  startAccessChange,
  sudoAhead,
}: Pick<ReturnType<typeof useTeam>, "startAccessChange" | "sudoAhead">) {
  const [presses, setPresses] = useState<Readonly<Record<string, TeamSendAgain>>>({});

  const sendAgain = (person: TeamPerson) => {
    const userId = person.userId;
    if (userId === undefined) return;
    const names = invitationNames(person);
    const held = (press: TeamSendAgain | null) =>
      setPresses(({ [person.key]: _left, ...rest }) =>
        press === null ? rest : { ...rest, [person.key]: press },
      );
    held({ state: "sending" });
    sudoAhead()
      .then((answer) => {
        if (answer === "cancelled") throw new Error(INVITE_UNCONFIRMED);
        return startAccessChange({
          kind: "resend",
          userId,
          ...(names === undefined ? {} : { names }),
        });
      })
      .then(
        () => held(null),
        (cause: unknown) =>
          held({
            state: "refused",
            trouble: failureWords(cause, "It didn't go through."),
          }),
      );
  };
  return { presses, sendAgain };
}

/** The name an invitation was typed with, as Zerops takes it. */
function invitationNames(person: TeamPerson) {
  if (person.name === person.email) return undefined;
  const [firstName = "", ...rest] = person.name.trim().split(/\s+/u);
  return { firstName, lastName: rest.join(" ") };
}

/** The team, and the grants of `grantsOf` too: every developer and guest, else these people. */
export function useTeam(grantsOf?: ReadonlyArray<string>) {
  const session = useZeropsSessionOptional();
  const orgId = useAccountOrgId();
  const clientId = session?.activeOrganization?.id ?? null;
  const organizationName = session?.activeOrganization?.name ?? "this organization";
  const { registry } = useZeropsRegistry();
  const here = useGroupsHere(registry.groups);

  useDetailDemand("organizationMembers", undefined, clientId);
  const members = useProjection(
    organizationMembers,
    orgId === null || clientId === null ? null : { orgId, clientId },
    UNREAD_MEMBERS,
  );

  // The grants a page names, held while it is drawn.
  const listed = useMemo(() => teamGrantIds(members.members), [members.members]);
  const grantIds = grantsOf ?? listed;
  const grantKey = grantIds.join(",");
  const demandDetail = useAtomValue(accountReadsAtom)?.demandDetail;
  useEffect(() => {
    if (demandDetail === undefined || grantKey === "") return;
    const releases = grantKey
      .split(",")
      .map((ownerId) => demandDetail({ family: "memberProjectRoles", ownerId }));
    return () => {
      for (const release of releases) release();
    };
  }, [demandDetail, grantKey]);
  const ids = useMemo(() => (grantKey === "" ? [] : grantKey.split(",")), [grantKey]);
  const grants = useProjection(
    membersProjectRoles,
    orgId === null ? null : { orgId, clientUserIds: ids },
    UNREAD_GRANTS,
  );

  const roster = useAtomValue(shownProjectsAtom).projects;
  const hqProjectPeople = useAtomValue(shownHqProjectPeopleAtom);
  const viewerUserId = session?.user?.id ?? null;
  const account = useAccountDataOptional();
  const viewer = account?.viewer;
  const viewerRole = accessRole(viewer?.roleCode, useOrgRight("access"));
  const retryDetail = account?.retryDetail;
  /** The person's *Try again* on one person's grants, once that read failed. */
  const retryGrants = useCallback(
    (clientUserId: string) =>
      retryDetail?.({ family: "memberProjectRoles", ownerId: clientUserId }),
    [retryDetail],
  );
  /** The person's *Try again* on the team, once reading it failed. */
  const retryMembers = useCallback(() => {
    if (clientId !== null) retryDetail?.({ family: "organizationMembers", ownerId: clientId });
  }, [clientId, retryDetail]);

  // Where each project belongs: its Mate project, or itself outside any.
  const places = useMemo(() => {
    const byProject: Record<string, TeamPlace> = {};
    for (const { id, name } of roster) byProject[id] = { key: id, name, groupId: null };
    for (const group of registry.groups)
      for (const { projectId } of group.projects)
        byProject[projectId] = { key: group.groupId, name: group.name, groupId: group.groupId };
    return byProject;
  }, [registry, roster]);

  const view = useMemo(
    () =>
      teamPeople({
        // The names typed for invitations here, read again as the member list changes.
        invitedNames: clientId === null ? {} : invitedNames(clientId),
        members: {
          known: members.fact.kind === "known",
          status: members.status,
          refused: members.refused,
          list: members.members,
        },
        grants,
        places,
        pictures: Object.fromEntries(
          Object.values(hqProjectPeople).flatMap(({ owner }) =>
            owner === null ? [] : [[owner.userId, owner.avatarUrl]],
          ),
        ),
        viewerUserId,
        viewer:
          viewer === undefined
            ? undefined
            : {
                membershipId: viewer.membershipId,
                ...(viewerRole === undefined ? {} : { roleCode: viewerRole }),
              },
      }),
    [clientId, grants, hqProjectPeople, members, places, viewer, viewerRole, viewerUserId],
  );

  const owners = useProjection(orgMateOwners, orgId, NO_MATE_OWNERS);
  const mates = useProjection(orgMateRows, orgId, NO_MATE_ROWS);
  const projects = useMemo(
    () =>
      accessProjects({
        groups: here,
        roster,
        chiefs: new Set(roster.filter((project) => isChief(project)).map(({ id }) => id)),
        mates,
        owners,
      }),
    [here, roster, mates, owners],
  );

  // What an invitation gives: each Mate project whole, as its People section gives it.
  const invitable = useMemo(
    () =>
      inviteProjects({
        groups: here,
        roster,
        chiefs: new Set(roster.filter((project) => isChief(project)).map(({ id }) => id)),
      }),
    [here, roster],
  );

  const operations = useAccountOperationsOptional();
  type Operations = NonNullable<typeof operations>;
  /** Sends one change; resolves once it was answered, rejects with what to tell the person. */
  const answered = useCallback(
    async (send: (to: Operations) => ReturnType<Operations["press"]>) => {
      if (operations === null) throw new Error("Zerops isn't reachable from here.");
      const { progress, evidence } = await send(operations);
      const trouble = writeTrouble(progress, evidence);
      if (trouble !== null) throw new Error(trouble);
    },
    [operations],
  );
  const write = useCallback(
    (intent: Intent): Promise<void> => answered((to) => to.submit(intent)),
    [answered],
  );

  /**
   * Starts one person's access change at HQ (`accessChangePress`): resolves once HQ took it,
   * rejects with HQ's refusal in words; pressed again after a lost answer it is the same change.
   * HQ runs it whatever becomes of this tab; its row reads how it goes (`accessOperations`).
   */
  const startAccessChange = useCallback(
    async (change: HqAccessChange): Promise<void> => {
      if (clientId === null) throw new Error("Zerops isn't reachable from here.");
      await answered((to) => to.press(accessChangePress(clientId, [change])));
    },
    [answered, clientId],
  );
  /** Continue on a change waiting for the viewer's fresh sign-in; Delete on one that stopped. */
  const continueAccessChange = useCallback(
    (id: string) =>
      clientId === null
        ? Promise.reject(new Error("Zerops isn't reachable from here."))
        : write({ kind: "continue-operation", orgId: clientId, id }),
    [clientId, write],
  );
  /**
   * Zerops sends an invitation only from a session in sudo: HQ's prompt first, from the press, where
   * the session is not known to be in it (`zeropsHq.ts`).
   */
  const prompts = session?.zeropsHq ?? null;
  const sudoAhead = useCallback(
    () =>
      prompts === null
        ? Promise.reject(new Error("Zerops isn't reachable from here."))
        : prompts.sudoAhead(),
    [prompts],
  );
  const deleteAccessChange = useCallback(
    (id: string) =>
      clientId === null
        ? Promise.reject(new Error("Zerops isn't reachable from here."))
        : write({ kind: "delete-access-change", orgId: clientId, id }),
    [clientId, write],
  );

  // The access changes HQ shows the viewer: their own, and what a colleague is changing now.
  const operationsOf = useProjection(
    accessOperations,
    clientId === null ? null : { orgId: clientId, viewer: viewerUserId },
    NO_OPERATIONS,
  );

  return {
    view,
    members: members.members,
    grants,
    clientId,
    organizationName,
    viewerRole,
    projects,
    invitable,
    viewerUserId,
    writable:
      operations !== null && clientId !== null && viewerUserId !== null && orgId === clientId,
    write,
    startAccessChange,
    sudoAhead,
    continueAccessChange,
    deleteAccessChange,
    operations: operationsOf,
    retryGrants,
    retryMembers,
  };
}
