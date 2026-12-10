/**
 * Who reaches a project and how, in the Access tab's words: the organization's people by role and
 * those given a place one by one, how many people that is, who merges and releases, the read
 * requests that wait, and the access changes HQ runs here. HQ owns every write offer: a press is
 * offered only where its offer stands (`projectOffers.editAccess`, `settingsAccess`,
 * `readAccess`). The Overview's Access card and the Access tab read this one answer.
 *
 * Pure: the member list, the places' grants, the offers, the requests, the changes and who merges
 * arrive read.
 *
 * @module data/projections/project/projectAccess
 */
import {
  accessTable,
  CELL_WORDS,
  projectPeopleList,
  cellChoices,
  type AccessCell,
  type AccessRow,
  type AccessTableView,
} from "../../../zerops/accessTable.ts";
import { changeConcerns, type ProjectPeopleInput } from "../../../zerops/projectPeople.ts";
import { teamActions } from "../../../zerops/teamRoles.ts";
import type { MergersPeople } from "../../operations/hqMergers.ts";
import {
  accessOperationWithdrawal,
  activeAccessChangeTargets,
  type AccessOperationRow,
} from "../accessOperations.ts";
import type { ReadAccessRead } from "../readAccess.ts";
import type { SettingsAccessRead } from "../settingsAccess.ts";
import { peopleOfMembers } from "../zeropsPeople.ts";

/** Grants listed before `All grants` folds the rest away. */
const SHOWN_GRANTS = 8;

export interface ProjectAccessFacts {
  readonly appId: string;
  readonly availability: "reading" | "unavailable" | "known";
  readonly people: ProjectPeopleInput;
  readonly offers: SettingsAccessRead["projects"];
  readonly requests: ReadAccessRead;
  readonly changes: ReadonlyArray<AccessOperationRow>;
  /** Who merges, as HQ limits it: `people` `undefined` while unread, `null` for everyone. */
  readonly merging: {
    readonly people: MergersPeople | undefined;
    readonly editable: boolean | undefined;
  };
  /** HQ offers the reader to decide who reaches the project (`projectOffers`); unread: `undefined`. */
  readonly editAccess: boolean | undefined;
}

/** Which presses the surface carries: a reader's surface carries none. */
export interface ProjectAccessPresses {
  readonly grants: boolean;
  readonly requests: boolean;
  readonly merging: boolean;
  readonly invite: boolean;
}

/** An open request belongs to the project that holds its target place. */
function projectReadRequests(projectIds: ReadonlyArray<string>, read: ReadAccessRead) {
  return read.state === "known"
    ? read.requests.filter(({ projectId }) => projectIds.includes(projectId))
    : [];
}

/** Names in a sentence: "Ada", "Ada and Sam", "Ada, Sam and Bo". */
function listed(names: ReadonlyArray<string>): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`;
}

/**
 * Who merges and releases, in one sentence: everyone, or the people HQ limits it to by name (a
 * person the member list does not name is counted, not named).
 */
function mergingWords(people: MergersPeople, names: ReadonlyMap<string, string>): string {
  if (people === null) return "Everyone working here can merge and release";
  if (people.length === 0) return "Only the Owner and Admins merge and release";
  const named = people.flatMap((userId) => {
    const name = names.get(userId);
    return name === undefined ? [] : [name];
  });
  const others = people.length - named.length;
  const rest =
    others === 0 ? [] : [`${String(others)} ${others === 1 ? "other person" : "other people"}`];
  return `Only ${listed([...named, ...rest])} merge and release`;
}

function offeredGrantCell(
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

type AccessTable = Extract<AccessTableView, { readonly kind: "table" }>;

function offeredAdditions(grants: AccessTable, projects: SettingsAccessRead["projects"]) {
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

function accessPeople(
  table: AccessTable,
  offers: SettingsAccessRead["projects"],
  canOfferGrants: boolean,
  viewerUserId: string | null,
  /** Who changes roles: the viewer where this surface offers it, else nobody. */
  roleChanger: ProjectPeopleInput["viewer"],
) {
  const list = projectPeopleList(table, viewerUserId);
  // Each person a role reaches says whether the viewer may give them another role: the rule their
  // Team page, where the role is changed, holds (`teamActions`).
  const roleChange = (person: {
    readonly key: string;
    readonly organizationRole: (typeof list.granted)[number]["organizationRole"];
    readonly pending: boolean;
  }) =>
    teamActions({
      viewer: roleChanger,
      member: { id: person.key, roleCode: person.organizationRole, pending: person.pending },
    }) !== null;
  const roles = list.groups.map((group) => ({
    ...group,
    people: group.people.map((person) => ({ ...person, roleChange: roleChange(person) })),
  }));
  const granted = list.granted
    .flatMap((person) => {
      const places = table.columns.flatMap((column, index) => {
        const cell = person.cells[index]!;
        const reached = cell.level !== "none" && cell.level !== "unknown";
        const edit = canOfferGrants
          ? offeredGrantCell(person, cell, offers[column.projectId])
          : null;
        if (!reached && edit === null) return [];
        const level =
          column.kind === "mate" && (cell.level === "full" || cell.level === "basic")
            ? "Edit"
            : CELL_WORDS[cell.level];
        return [{ column, level, reached, edit }];
      });
      return [
        {
          person,
          places,
          line: places
            .filter(({ reached }) => reached)
            .map(({ column, level }) => `${column.label}: ${level}`)
            .join(" · "),
          editable: places.some(({ edit }) => edit !== null),
          roleChange: roleChange(person),
        },
      ];
    })
    .slice()
    .sort((a, b) => a.person.name.localeCompare(b.person.name));
  const partial = table.columns.some(({ unread }) => unread);
  const additions = canOfferGrants ? offeredAdditions(table, offers) : [];
  return {
    kind: "ready" as const,
    /** Everybody who reaches the project, each once: by a role or by a grant. */
    count: list.groups.reduce((sum, { people }) => sum + people.length, 0) + granted.length,
    roles,
    /** Everybody `count` counts, as faces, in its order: by role, then by a grant. */
    faces: [...list.groups.flatMap(({ people }) => people), ...granted.map(({ person }) => person)],
    granted: granted.length,
    grants: granted.slice(0, SHOWN_GRANTS),
    more: granted.slice(SHOWN_GRANTS),
    partial,
    empty: granted.length === 0 && !partial,
    additions,
    grantFailures: table.columns.flatMap(({ projectId, label }) => {
      const offer = offers[projectId];
      return offer?.state === "failed" ? [{ projectId, cause: `${label} · ${offer.words}` }] : [];
    }),
  };
}

/** The project's access as its tab and the Overview say it, scoped to this project. */
export function projectAccessOf(facts: ProjectAccessFacts, presses: ProjectAccessPresses) {
  const { people, appId, availability, offers, changes, requests, merging, editAccess } = facts;
  const mayOffer = editAccess === true && availability === "known";
  const canOfferGrants = mayOffer && presses.grants;
  const canOfferRequests = mayOffer && presses.requests;
  const scope = { appId, projectIds: people.projects.map(({ projectId }) => projectId) };
  const relevantChanges = changes.filter(
    (change) =>
      (change.appId !== undefined || change.projectIds !== undefined) &&
      changeConcerns(change, scope),
  );
  const table: AccessTableView =
    availability === "reading"
      ? { kind: "reading" as const }
      : availability === "unavailable"
        ? { kind: "unreadable", line: "This project is unavailable." }
        : accessTable({ ...people, viewer: undefined });
  // The requests card takes space above the roles. Its first answer and the roster paint together.
  const waitingForRequests =
    availability === "known" &&
    presses.requests &&
    (editAccess === undefined ||
      (canOfferRequests && (requests.state === "unread" || requests.state === "reading")));
  const reading = table.kind === "reading" || waitingForRequests;
  const knownPeople = new Map(
    table.kind === "table"
      ? [...table.rows, ...table.candidates].map((person) => [person.userId, person])
      : [],
  );
  const requestRows =
    canOfferRequests && !reading
      ? projectReadRequests(scope.projectIds, requests).map((request) => ({
          request,
          person: knownPeople.get(request.userId),
          place:
            table.kind === "table"
              ? table.columns.find(({ projectId }) => request.projectId === projectId)?.label
              : undefined,
          canGrant: request.may.grant,
          canDecline: request.may.decline,
          granting: relevantChanges.some(
            ({ kind, userId, projectIds }) =>
              kind === "readAccess" &&
              userId === request.userId &&
              projectIds?.includes(request.projectId) === true,
          ),
        }))
      : [];
  const peopleView = reading
    ? ({ kind: "reading" } as const)
    : table.kind === "table"
      ? accessPeople(
          table,
          offers,
          canOfferGrants,
          people.viewerUserId,
          mayOffer && presses.invite ? people.viewer : undefined,
        )
      : table;
  const canChangeMerging =
    mayOffer && presses.merging && merging.editable === true && merging.people !== undefined;
  const canRecover =
    canOfferGrants &&
    relevantChanges.some((operation) => accessOperationWithdrawal(operation) !== null);
  const names = new Map(
    [...peopleOfMembers(people.members.list)].map(([userId, { called }]) => [userId, called]),
  );
  return {
    people: peopleView,
    canInvite: availability === "known" && presses.invite,
    requests: requestRows,
    requestFailure:
      canOfferRequests && !reading && requests.state === "failed" ? requests.words : undefined,
    changes: relevantChanges.map((operation) => ({
      operation,
      person: operation.userId === null ? undefined : knownPeople.get(operation.userId),
    })),
    activeChanges: activeAccessChangeTargets(changes),
    canRecover,
    merging: {
      /** `undefined` while HQ has not said who merges. */
      words: merging.people === undefined ? undefined : mergingWords(merging.people, names),
      /** Only the people HQ names merge; `undefined` while HQ has not said. */
      limited: merging.people === undefined ? undefined : merging.people !== null,
      canChange: canChangeMerging,
    },
  };
}

export type ProjectAccessRead = ReturnType<typeof projectAccessOf>;
