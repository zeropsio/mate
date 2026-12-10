/**
 * Who reaches Zerops projects, as people chips (`ProjectAccessChips`), read through the account's
 * data layer: the organization's members, each project's own row — the only read naming everybody's
 * grants, held while it is shown — and whose each Mate is, as HQ names its owner.
 *
 * Three ways in. An app's page shows its People: one chip per person who reaches any of its
 * projects, every change made to all of them at once. A project's own page (an environment, or a
 * Mate's *Project access…*) shows that one project's. A creation dialog edits a draft the creation
 * sends with the project (`accessDraft.logic.ts`).
 *
 * An organization owner or admin changes access from a person's ⋮ and adds people already in the
 * organization from *Add access*. Each press is one start at HQ (`start-access-changes`), one change
 * per person it names, which HQ runs whatever becomes of this tab: a chip or row says it is saving
 * until HQ took the start and while that person's change runs, HQ's refusal of the start is said
 * under the people, and each changed person's change that waits or failed is said there with its
 * *Continue* or *Delete* (`AccessOperationRow`).
 */
import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { accessMates, type AccessMate } from "@t3tools/client-runtime/data/projections/mate";
import {
  accessOperations,
  accountReadsAtom,
  initialStream,
  NO_ACCESS_OPERATIONS,
  organizationMembers,
  projectsGrants,
  shownHqProjectPeopleAtom,
  shownProjectsAtom,
  type AccessOperationRow as AccessOperation,
  type MembersRead,
  type ProjectGrantsRead,
} from "@t3tools/client-runtime/data";
import type { HqAccessChange } from "@t3tools/client-runtime/zerops/hq";
import type { RoleProjectKind } from "@t3tools/shared/zeropsRoles";
import type {
  ProjectAccessChange,
  ProjectGrant,
} from "@t3tools/client-runtime/zerops/projectAccess";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { randomUUID } from "~/lib/utils";
import {
  useAccountDataOptional,
  useAccountOrgId,
  useDetailDemand,
  useDetailReadAsOpened,
  useProjection,
} from "~/zerops/accountData";
import { captureAccountLifetime } from "~/zerops/accountLifetime";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useZeropsRegistry } from "~/zerops/useZeropsRegistry";
import { writeTrouble } from "~/zerops/zeropsWrite";

import { AccessOperationRow } from "../../settings/AccessOperationRow";
import { NO_ACCOUNT_LINE } from "../../settings/teamSettings.logic";

import {
  draftChoose,
  draftPeople,
  draftPrefill,
  draftSpeaks,
  draftSummary,
  draftView,
  type DraftPeople,
} from "./accessDraft.logic";
import {
  ADD_TROUBLE,
  AccessDraftFold,
  ProjectAccessChips,
  type AccessChoice,
  type AccessPick,
} from "./ProjectAccessChips";
import { NewProjectAccess } from "./NewProjectAccess";
import { useHiddenEnvironments } from "./ReadAccessRequests";
import {
  accessChanges,
  changeConcerns,
  hqProjectsChanges,
  projectPeople,
  type AccessCandidate,
  type ProjectPeopleInput,
  type ProjectPerson,
} from "@t3tools/client-runtime/zerops/projectPeople";
import { appAccessProjects } from "./accessView";
import {
  accessTable,
  columnPeople,
  projectPeopleList,
} from "@t3tools/client-runtime/zerops/accessTable";
import { AccessUnread, PlaceAccessSummary } from "./ProjectAccessTable";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";
import { InlineButton } from "../../ui/button";
import { Skeleton } from "../../ui/skeleton";
import { PersonAvatarStack } from "../primitives";

const NO_ACCESS_MATES = Atom.make<ReadonlyArray<AccessMate>>([]);

/** Outside an account nothing is read: every project's grants are still to come. */
const UNREAD_GRANTS = Atom.make<Readonly<Record<string, ProjectGrantsRead>>>({});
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

type AccessProjects = ProjectPeopleInput["projects"];

/** A draft with nothing chosen and nothing to start from: one list, so a render changes nothing. */
const NO_GRANTS: ReadonlyArray<ProjectGrant> = [];

/**
 * What access to `projects` is drawn from, as the data layer holds it now: the members, each
 * project's grants (its own row held while this is mounted), whose each Mate is, and who looks.
 */
function useAccessReads(projects: AccessProjects) {
  const session = useZeropsSessionOptional();
  const orgId = useAccountOrgId();
  const projectIds = useMemo(() => projects.map(({ projectId }) => projectId), [projects]);
  const projectKey = projectIds.join(",");

  // Each project's own row, held while the chips are drawn: everybody's grants come only with it.
  const demandDetail = useAtomValue(accountReadsAtom)?.demandDetail;
  useEffect(() => {
    if (demandDetail === undefined || projectKey === "") return;
    const releases = projectKey
      .split(",")
      .map((ownerId) => demandDetail({ family: "project", listing: "project", ownerId }));
    return () => {
      for (const release of releases) release();
    };
  }, [demandDetail, projectKey]);

  // The organization's members: who they are, their role, whether they joined. Displayed here,
  // never a gate: what anyone may do is Zerops' and HQ's to decide.
  const clientId = session?.activeOrganization?.id ?? null;
  useDetailDemand("organizationMembers", undefined, clientId);
  const members = useProjection(
    organizationMembers,
    orgId === null || clientId === null ? null : { orgId, clientId },
    UNREAD_MEMBERS,
  );
  const grants = useProjection(
    projectsGrants,
    orgId === null ? null : { orgId, projectIds },
    UNREAD_GRANTS,
  );
  const hqProjectPeople = useAtomValue(shownHqProjectPeopleAtom);
  const viewerUserId = session?.user?.id ?? null;
  const viewer = useAccountDataOptional()?.viewer;

  const base = useMemo(
    () => ({
      members: {
        known: members.fact.kind === "known",
        status: members.status,
        refused: members.refused,
        list: members.members,
      },
      grants,
      owners: Object.fromEntries(
        projects.map(({ projectId }) => [projectId, hqProjectPeople[projectId]?.owner?.userId]),
      ),
      // The pictures the menu's faces draw owners with, as HQ names them.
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
              ...(viewer.roleCode === undefined ? {} : { roleCode: viewer.roleCode }),
            },
    }),
    [grants, hqProjectPeople, members, projects, viewer, viewerUserId],
  );
  return { base, clientId };
}

/**
 * The group `groupId`'s access view (`appAccessProjects`): its Mates as the Mate door lists them,
 * named by their rows, then its places as HQ's structure holds them, each with its own name.
 */
function useGroupProjects(groupId: string | null): AccessProjects {
  const { registry } = useZeropsRegistry();
  const roster = useAtomValue(shownProjectsAtom).projects;
  const orgId = useAccountOrgId();
  const mates = useProjection(
    accessMates,
    orgId === null || groupId === null ? null : { orgId, groupId },
    NO_ACCESS_MATES,
  );
  return useMemo(
    () =>
      appAccessProjects({
        mates,
        places: (registry.groups.find((one) => one.groupId === groupId)?.projects ?? []).map(
          ({ projectId, kind }) => {
            const name = roster.find(({ id }) => id === projectId)?.name;
            return { projectId, kind, ...(name === undefined ? {} : { name }) };
          },
        ),
      }),
    [groupId, mates, registry, roster],
  );
}

/**
 * The group's stages and productions Zerops does not list to the viewer, by id and tier alone as
 * HQ names them (`hiddenEnvironments`): columns they can ask read access for, never read.
 */
function useHiddenPlaces(groupId: string): AccessProjects {
  const hidden = useHiddenEnvironments(groupId);
  // HQ leaves the list out where the viewer reaches every place: none is hidden.
  return useMemo(
    () =>
      hidden === undefined
        ? NO_HIDDEN_PLACES
        : hidden.map(({ id, tier }) => ({ projectId: id, kind: tier, mate: false, hidden: true })),
    [hidden],
  );
}

/** No hidden place: one list, so a render changes nothing. */
const NO_HIDDEN_PLACES: AccessProjects = [];

/** A person a change names: their membership, Zerops account, name and address. */
interface ChangedPerson {
  readonly key: string;
  readonly userId: string | undefined;
  readonly name: string;
  readonly email: string | null;
}

/**
 * Whom a change here can name: the people drawn, and the members *Add access* offers — someone
 * just added reaches none of these places until HQ's change for them ends.
 */
function changedPeople(
  people: ReadonlyArray<ChangedPerson>,
  candidates: ReadonlyArray<AccessCandidate>,
): ReadonlyArray<ChangedPerson> {
  if (candidates.length === 0) return people;
  return [
    ...people,
    ...candidates.map(({ clientUserId, userId, name, email }) => ({
      key: clientUserId,
      userId,
      name,
      email,
    })),
  ];
}

/** The viewer's changes of people's access to these places, a read access grant aside. */
function placeChanges(
  changes: ReadonlyArray<AccessOperation>,
  places: Parameters<typeof changeConcerns>[1],
): ReadonlyArray<AccessOperation> {
  const here = changes.filter(
    (change) => change.kind !== "readAccess" && changeConcerns(change, places),
  );
  return here.length === changes.length ? changes : here;
}

/**
 * Access presses, each one start at HQ under a key (`start-access-changes`): saving until HQ took
 * it, its refusal said by its key until the next press under it. HQ runs what it took whatever
 * becomes of this tab; how each person's change goes is the viewer's own `access:` keys
 * (`accessOperations`), each waiting one's *Continue* and each stopped one's *Delete* here too.
 */
export function useAccessChanges() {
  const operations = useAccountOperationsOptional();
  const session = useZeropsSessionOptional();
  const orgId = session?.activeOrganization?.id ?? null;
  const [saving, setSaving] = useState<ReadonlySet<string>>(() => new Set());
  const [troubles, setTroubles] = useState<Readonly<Record<string, string>>>({});

  const start = useCallback(
    (key: string, changes: ReadonlyArray<HqAccessChange> | null) => {
      if (operations === null || orgId === null) return;
      const isCurrent = captureAccountLifetime();
      const said = (trouble: string | null) =>
        setTroubles(({ [key]: _was, ...rest }) =>
          trouble === null ? rest : { ...rest, [key]: trouble },
        );
      if (changes === null) {
        said(NO_ACCOUNT_LINE);
        return;
      }
      if (changes.length === 0) return;
      setSaving((held) => new Set(held).add(key));
      said(null);
      // One id per change, chosen once per press: the same start sent again answers the same ones.
      void operations
        .submit({
          kind: "start-access-changes",
          orgId,
          changes: changes.map((change) => ({ id: randomUUID(), change })),
        })
        .then(
          ({ progress, evidence }) => {
            if (isCurrent()) said(writeTrouble(progress, evidence));
          },
          (cause: unknown) => {
            if (isCurrent()) said(zeropsErrorMessage(cause));
          },
        )
        .finally(() => {
          if (!isCurrent()) return;
          setSaving((held) => {
            const left = new Set(held);
            left.delete(key);
            return left;
          });
        });
    },
    [operations, orgId],
  );

  /** Continue or Delete on one change: resolves once HQ answered, rejects with what to say. */
  const press = useCallback(
    async (
      intent:
        | { readonly kind: "continue-operation"; readonly id: string }
        | { readonly kind: "delete-access-change"; readonly id: string },
    ) => {
      if (operations === null || orgId === null)
        throw new Error("Zerops isn't reachable from here.");
      const { progress, evidence } = await operations.submit({ ...intent, orgId });
      const trouble = writeTrouble(progress, evidence);
      if (trouble !== null) throw new Error(trouble);
    },
    [operations, orgId],
  );
  const onContinue = useCallback(
    (id: string) => press({ kind: "continue-operation", id }),
    [press],
  );
  const onDelete = useCallback(
    (id: string) => press({ kind: "delete-access-change", id }),
    [press],
  );

  const changes = useProjection(
    accessOperations,
    orgId === null ? null : { orgId, viewer: session?.user?.id ?? null },
    NO_OPERATIONS,
  );
  return {
    start,
    saving,
    troubles,
    changes,
    onContinue,
    onDelete,
    writable: operations !== null && orgId !== null,
  };
}

const NO_OPERATIONS = Atom.make(NO_ACCESS_OPERATIONS);

/**
 * What is saving now, by chip, row or added person's key: the presses HQ has not answered yet, and
 * each person whose change of these places (`placeChanges`) HQ still runs.
 */
function savingNow(
  saving: ReadonlySet<string>,
  people: ReadonlyArray<ChangedPerson>,
  changes: ReadonlyArray<AccessOperation>,
): ReadonlySet<string> {
  const running = new Set(
    changes.flatMap(({ state, userId }) =>
      state === "running" && userId !== null ? [userId] : [],
    ),
  );
  if (running.size === 0) return saving;
  const now = new Set(saving);
  for (const { key, userId } of people)
    if (userId !== undefined && running.has(userId)) now.add(key);
  return now;
}

/**
 * Each changed person's change of these places (`placeChanges`) HQ runs, waits on or stopped, under
 * the people: their name, then the change as `AccessOperationRow` says it.
 */
function AccessChangeLines({
  people,
  changes,
  onContinue,
  onDelete,
}: {
  readonly people: ReadonlyArray<ChangedPerson>;
  readonly changes: ReadonlyArray<AccessOperation>;
  readonly onContinue?: (id: string) => Promise<void>;
  readonly onDelete?: (id: string) => Promise<void>;
}) {
  const lines = changes.flatMap((change) => {
    if (change.userId === null) return [];
    const person = people.find(({ userId }) => userId === change.userId);
    return person === undefined ? [] : [{ change, person }];
  });
  if (lines.length === 0) return null;
  return (
    <ul aria-label="Access changes" className="flex flex-col gap-1.5 px-1.5 pt-2">
      {lines.map(({ change, person }) => (
        <li
          className="flex flex-wrap items-baseline gap-x-2 text-body"
          data-person={person.key}
          key={change.id}
        >
          <span className="text-foreground">{person.name}:</span>
          <AccessOperationRow
            address={person.email}
            operation={change}
            {...(onContinue === undefined ? {} : { onContinue })}
            {...(onDelete === undefined ? {} : { onDelete })}
          />
        </li>
      ))}
    </ul>
  );
}

/** People added from *Add access*: each at their level on every project here but their own Mates. */
function useAddPeople(
  projects: AccessProjects,
  owners: Readonly<Record<string, string | null | undefined>>,
  members: MembersRead["members"],
  start: (key: string, changes: ReadonlyArray<HqAccessChange> | null) => void,
) {
  return useCallback(
    (picks: ReadonlyArray<AccessPick>) => {
      const projectIds = projects.map(({ projectId }) => projectId);
      const changes = picks.flatMap(({ candidate, level }): ReadonlyArray<ProjectAccessChange> =>
        accessChanges({
          clientUserId: candidate.clientUserId,
          projectIds,
          // A Mate of their own stays theirs, as HQ names its owner.
          owned: projects.flatMap(({ projectId }) =>
            candidate.userId !== undefined && owners[projectId] === candidate.userId
              ? [projectId]
              : [],
          ),
          choice: level,
        }),
      );
      start(ADD_TROUBLE, hqProjectsChanges(changes, members));
    },
    [members, owners, projects, start],
  );
}

/**
 * Who reaches `projects` — one Mate outside any app — and the changes the viewer makes to it: a
 * choice applies to every one of them but the Mates the person owns.
 */
function useProjectAccess(projects: AccessProjects) {
  const { base, clientId } = useAccessReads(projects);
  const view = useMemo(() => projectPeople({ ...base, projects }), [base, projects]);
  const { start, saving, troubles, changes, onContinue, onDelete, writable } = useAccessChanges();
  const projectIds = useMemo(() => projects.map(({ projectId }) => projectId), [projects]);
  const members = base.members.list;

  const choose = useCallback(
    (person: ProjectPerson, choice: AccessChoice) => {
      const change = person.change;
      if (change === null) return;
      // HQ withdraws an invitation from an app (`app`); a Mate outside any has none, so an
      // invitation's access ends as any grant here does: dropped.
      start(
        person.key,
        hqProjectsChanges(
          accessChanges({
            clientUserId: change.clientUserId,
            projectIds,
            owned: change.owned,
            choice: choice === "withdraw" ? "remove" : choice,
          }),
          members,
        ),
      );
    },
    [members, projectIds, start],
  );
  const add = useAddPeople(projects, base.owners, members, start);
  const people = useMemo(
    () => (view.kind === "people" ? changedPeople(view.people, view.candidates) : NO_PEOPLE),
    [view],
  );
  const here = useMemo(() => placeChanges(changes, { projectIds }), [changes, projectIds]);
  const busy = useMemo(() => savingNow(saving, people, here), [here, people, saving]);

  return {
    access: {
      view,
      saving: busy,
      troubles,
      adding: addingNow(busy, view.kind === "people" ? view.candidates : NO_CANDIDATES),
      // An owner or admin opens a person's own Team page from their chip.
      ...(view.kind === "people" && view.invite ? { personPage: LINKED } : {}),
      ...(writable && clientId !== null ? { onChoose: choose, onAdd: add } : {}),
    },
    lines: {
      people,
      changes: here,
      ...(writable ? { onContinue, onDelete } : {}),
    },
  };
}

const NO_PEOPLE: ReadonlyArray<ChangedPerson> = [];
const NO_CANDIDATES: ReadonlyArray<AccessCandidate> = [];

/** *Add access* is under way until HQ took it and while a person it added is still being given access. */
const addingNow = (busy: ReadonlySet<string>, candidates: ReadonlyArray<AccessCandidate>) =>
  busy.has(ADD_TROUBLE) || candidates.some(({ clientUserId }) => busy.has(clientUserId));

const LINKED = () => true;

/** The link from a place to its column: to change it, or — for whoever can't — to see the rest. */
const placeLinkWords = (groupName: string | undefined, editable: boolean): string => {
  const page = groupName === undefined ? "the project’s page" : `${groupName}’s page`;
  return editable ? `Change on ${page}` : `Every place’s access on ${page}`;
};

/** The group's places, member list, grants and Mate ownership for both access surfaces. */
export function useProjectAccessFacts(groupId: string) {
  const projects = useGroupProjects(groupId);
  const hidden = useHiddenPlaces(groupId);
  const { base, clientId } = useAccessReads(projects);
  return { projects, hidden, base, clientId };
}

/** The Overview and Access tab read the same project grants (`overviewPeople`). */
export function useOverviewAccess(groupId: string) {
  const { projects, hidden, base } = useProjectAccessFacts(groupId);
  const { loading } = useZeropsRegistry();
  return useMemo(
    () => overviewPeople({ ...base, places: loading ? undefined : [...projects, ...hidden] }),
    [base, hidden, loading, projects],
  );
}

export function OverviewAccessView({
  groupId,
  people,
  status,
  merging,
}: {
  readonly groupId: string;
  readonly people:
    | ReadonlyArray<{
        readonly key: string;
        readonly name: string;
        readonly avatarUrl: string | null;
        readonly byGrant: boolean;
      }>
    | undefined;
  readonly status?: string | undefined;
  readonly merging: string | undefined;
}) {
  const byGrant = people?.filter((person) => person.byGrant).length ?? 0;
  return (
    <Card
      className="min-w-0"
      data-zerops-surface="overview-access"
      pressable
      render={
        <Link params={{ groupId }} search={{ tab: "access" }} to="/group/$groupId/settings" />
      }
      size="md"
    >
      {people === undefined ? (
        status === undefined ? (
          <Skeleton className="h-8 w-full" surface="card" />
        ) : (
          <Text render={<p />} variant="remark">
            {status}
          </Text>
        )
      ) : (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {people.length > 0 ? <PersonAvatarStack people={people} shown={4} /> : null}
          <div className="min-w-0">
            <Text render={<p />} variant="label">
              {people.length} {people.length === 1 ? "person" : "people"}
            </Text>
            <Text render={<p />} variant="meta">
              {byGrant === 0 && people.length > 0
                ? "All by their role"
                : `${people.length - byGrant} by role · ${byGrant} by grant`}
            </Text>
          </div>
        </div>
      )}
      {merging === undefined ? null : (
        <div className="grid gap-1 border-t border-border pt-2">
          <Text render={<p />} variant="meta">
            Merging
          </Text>
          <Text render={<p />} variant="remark">
            {merging}
          </Text>
        </div>
      )}
    </Card>
  );
}

/**
 * Who reaches the project, for its Overview: each person once. `places` is `undefined` while HQ
 * has not named the project's places: nobody is counted then, since the organization's roles alone
 * would be a count their grants take back.
 */
function overviewPeople(
  input: Omit<ProjectPeopleInput, "projects"> & {
    readonly places: ProjectPeopleInput["projects"] | undefined;
  },
) {
  const { places, ...base } = input;
  if (places === undefined) return { kind: "reading" } as const;
  const table = accessTable({ ...base, projects: places, viewer: undefined });
  if (table.kind !== "table") return table;
  const list = projectPeopleList(table, base.viewerUserId);
  const people = [
    ...list.groups
      .flatMap((group) => group.people)
      .map((person) => ({ ...person, byGrant: false })),
    ...list.granted.map((person) => ({ ...person, byGrant: true })),
  ];
  return { kind: "people", people } as const;
}

/** The app a project is part of, as HQ's structure places it; `undefined` for one on its own. */
export function useProjectGroup(
  projectId: string,
): { readonly groupId: string; readonly name: string } | undefined {
  const { registry } = useZeropsRegistry();
  return useMemo(() => {
    const group = registry.groups.find((one) =>
      one.projects.some((project) => project.projectId === projectId),
    );
    return group === undefined ? undefined : { groupId: group.groupId, name: group.name };
  }, [projectId, registry]);
}

/**
 * Who reaches one place of an app, read only, and the link to its column on the app's page,
 * where it is changed: a place's own page, a grouped Mate's *Access*.
 */
export function PlaceAccess({
  groupId,
  groupName,
  projectId,
  kind,
  name,
  onLeave,
}: {
  readonly groupId: string;
  /** The app's name, for the link: "Change on kite.works’s page". */
  readonly groupName: string | undefined;
  readonly projectId: string;
  readonly kind: RoleProjectKind;
  readonly name?: string;
  /** Called as the link is followed: a dialog closes. */
  readonly onLeave?: () => void;
}) {
  const { view, summary } = usePlaceAccessPeople({ projectId, kind, name });
  return (
    <PlaceAccessSummary
      change={
        <span className="justify-self-start text-body">
          <InlineButton
            render={
              <Link
                hash={`access-${projectId}`}
                onClick={onLeave}
                params={{ groupId }}
                search={{ tab: "access" }}
                to="/group/$groupId/settings"
              />
            }
          >
            {placeLinkWords(groupName, view.kind === "table" && view.editable)}
          </InlineButton>
        </span>
      }
      unread={<AccessUnread view={view} />}
      summary={summary}
    />
  );
}

/**
 * Who reaches one place of an app, read only: its people with their level there (`columnPeople`),
 * or what stands for them while they are read or can't be. A place's page draws them as its own
 * access card.
 */
export function usePlaceAccessPeople({
  projectId,
  kind,
  name,
}: {
  readonly projectId: string;
  readonly kind: RoleProjectKind;
  readonly name?: string | undefined;
}) {
  const projects = useMemo(
    () => [{ projectId, kind, mate: false, ...(name === undefined ? {} : { name }) }],
    [kind, name, projectId],
  );
  const { base } = useAccessReads(projects);
  const view = useMemo(() => accessTable({ ...base, projects }), [base, projects]);
  const summary = useMemo(() => columnPeople(view, projectId), [projectId, view]);
  return { view, summary };
}

/** A Mate on its own's access, changed here: its *Project access…*. */
export function ProjectAccess({
  projectId,
  name,
  heading = true,
}: {
  readonly projectId: string;
  readonly name?: string;
  /** Drawn with its own heading; `false` where the host names the section. */
  readonly heading?: boolean;
}) {
  const projects = useMemo(
    () => [
      { projectId, kind: "mate" as const, mate: true, ...(name === undefined ? {} : { name }) },
    ],
    [name, projectId],
  );
  const { access, lines } = useProjectAccess(projects);
  return (
    <>
      <ProjectAccessChips heading={heading} {...access} />
      <AccessChangeLines {...lines} />
    </>
  );
}

/**
 * What a new project of the app starts from: the app's places (or its Mates, where it has none),
 * their grants and the organization's members — read again as it opens, so whoever joined since
 * this session first read them is counted.
 */
function useDraftInput(groupId: string | null, kind: RoleProjectKind) {
  const app = useGroupProjects(groupId);
  const read = useMemo(() => {
    const places = app.filter(({ mate }) => !mate);
    return places.length > 0 ? places : app;
  }, [app]);
  const { base } = useAccessReads(read);
  useDetailReadAsOpened(
    "organizationMembers",
    useZeropsSessionOptional()?.activeOrganization?.id ?? null,
  );
  const input = useMemo(
    () => ({
      members: base.members,
      kind,
      app: { projects: read, grants: base.grants, owners: base.owners },
      pictures: base.pictures,
      creator:
        base.viewer === undefined
          ? undefined
          : { membershipId: base.viewer.membershipId, userId: base.viewerUserId },
      list: [],
    }),
    [base, kind, read],
  );
  return { base, input };
}

/**
 * The people a new environment of the app gets without asking: everyone who reaches the app now,
 * at their level there (`draftPeople`) — what a creation that asks nothing sends.
 */
export function useDraftPeople(groupId: string, kind: RoleProjectKind): DraftPeople {
  const { input } = useDraftInput(groupId, kind);
  const retryDetail = useAccountDataOptional()?.retryDetail;
  const clientId = useZeropsSessionOptional()?.activeOrganization?.id ?? null;
  return useMemo(() => {
    const people = draftPeople(input);
    if (people.kind !== "failed" || retryDetail === undefined) return people;
    // Only the reads that failed are asked again: the members, and each project whose grants did.
    const again = () => {
      if (!input.members.known && clientId !== null)
        retryDetail({ family: "organizationMembers", ownerId: clientId });
      for (const { projectId } of input.app.projects)
        if (input.app.grants[projectId]?.status === "failed")
          retryDetail({ family: "project", listing: "project", ownerId: projectId });
    };
    return { kind: "failed", again };
  }, [clientId, input, retryDetail]);
}

/** Hands what `useDraftPeople` reads to a creation form drawn without data of its own. */
export function WithDraftPeople({
  groupId,
  kind,
  children,
}: {
  readonly groupId: string;
  readonly kind: RoleProjectKind;
  readonly children: (people: DraftPeople) => ReactNode;
}) {
  return children(useDraftPeople(groupId, kind));
}

/**
 * A new project's access, before it exists: its creator pinned, then everyone it will reach, the
 * app's people prefilled, under the form's name for it — drawn only where someone besides the
 * creator is in it or can be added (`draftSpeaks`). Says each change to `onChange` as the list the
 * creation sends.
 */
export function ProjectAccessDraft({
  groupId,
  kind,
  onChange,
  label,
  look = "fold",
  addLabel,
}: {
  /** The app it is made in; `null` for a brand new app. */
  readonly groupId: string | null;
  readonly kind: RoleProjectKind;
  readonly onChange: (userRoles: ReadonlyArray<ProjectGrant>) => void;
  /** What the creation form names the section: "Project access", "Who can work with this Mate". */
  readonly label: string;
  /** `fold`: one line opening the chips (a creation dialog); `page`: the New project page's
   * section, its people listed and *Add people* in place (`NewProjectAccess`). */
  readonly look?: "fold" | "page";
  /** The page look's *Add people* words (`NewProjectAccess`). */
  readonly addLabel?: string;
}) {
  const { base, input } = useDraftInput(groupId, kind);
  const organization = useZeropsSessionOptional()?.activeOrganization?.name ?? null;
  const [chosen, setChosen] = useState<ReadonlyArray<ProjectGrant> | null>(null);
  const prefill = useMemo(() => draftPrefill(input), [input]);
  const list = chosen ?? prefill ?? NO_GRANTS;
  const view = useMemo(() => draftView({ ...input, list }), [input, list]);

  useEffect(() => {
    onChange(list);
  }, [list, onChange]);

  const choose = useCallback(
    (person: ProjectPerson, choice: AccessChoice) => {
      const change = person.change;
      if (change === null) return;
      setChosen(
        draftChoose(
          list,
          base.members.list,
          change.clientUserId,
          choice === "withdraw" ? "remove" : choice,
        ),
      );
    },
    [base.members.list, list],
  );
  const add = useCallback(
    (picks: ReadonlyArray<AccessPick>) =>
      setChosen(
        picks.reduce(
          (next, { candidate, level }) =>
            draftChoose(next, base.members.list, candidate.clientUserId, level),
          list,
        ),
      ),
    [base.members.list, list],
  );
  // Someone alone in the organization is asked nothing: the creator's own chip says nothing new.
  if (!draftSpeaks(view)) return null;
  // Said in one line, the chips opened only to change it (`AccessDraftFold`); drawn open only
  // while the people are still read or unreadable.
  const summary = draftSummary({ view, organization, prefill, list });
  if (look === "page")
    return (
      <NewProjectAccess
        {...(addLabel === undefined ? {} : { addLabel })}
        label={label}
        onAdd={add}
        onChoose={choose}
        summary={summary}
        view={view}
      />
    );
  if (summary !== null)
    return (
      <AccessDraftFold label={label} summary={summary}>
        <ProjectAccessChips
          heading={false}
          label={label}
          onAdd={add}
          onChoose={choose}
          view={view}
        />
      </AccessDraftFold>
    );
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-body">{label}</span>
      <ProjectAccessChips heading={false} label={label} onAdd={add} onChoose={choose} view={view} />
    </div>
  );
}

/** What a creation role makes, as the access draft names the project. */
export const roleProjectKind = (role: "dev" | "devstage" | "stage" | "prod"): RoleProjectKind =>
  role === "dev" ? "mate" : role === "prod" ? "production" : role;
