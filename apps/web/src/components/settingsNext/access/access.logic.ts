import {
  accessOperationWithdrawal,
  activeAccessChangeTargets,
  type AccessOperationRow,
  type ReadAccessRead,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { teamRoleOf, viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import type { ZeropsOrgRole } from "@t3tools/shared/zeropsRoles";

import { mergingLine } from "~/components/zerops/projectMerging/projectMerging.logic";
import {
  accessTable,
  CELL_WORDS,
  cellChoices,
  type AccessCell,
  type AccessRow,
  type AccessTableView,
  type columnPeople,
} from "~/components/zerops/projects/accessTable.logic";
import {
  changeConcerns,
  type ProjectPeopleInput,
} from "~/components/zerops/projects/projectPeople.logic";
import type { AppMergers } from "~/zerops/useAppMergers";

const SHOWN_GRANTS = 8;
const ROLE_ROWS = [
  {
    role: "owners-admins",
    title: "Owners and Admins",
    line: "Changes everything here and who reaches it",
  },
  {
    role: "BASIC_USER",
    title: "Works on every project",
    line: "Changes places and Mates, not access",
  },
  {
    role: "READ_ONLY",
    title: "Reads every project",
    line: "Reads places and Mates here",
  },
  {
    role: "mate-owner",
    title: "Mate owners",
    line: "Reaches the Mates they own here",
  },
] as const;

export interface AccessFacts {
  readonly appId: string;
  readonly availability: "reading" | "unavailable" | "known";
  readonly people: ProjectPeopleInput;
  readonly offers: SettingsAccessRead["projects"];
  readonly requests: ReadAccessRead;
  readonly changes: ReadonlyArray<AccessOperationRow>;
  readonly merging: Pick<AppMergers, "people" | "editable">;
}

export const addAccessKey = (projectId: string) => `add:${projectId}`;

/** An open request belongs to the project that holds its target place. */
export function projectReadRequests(projectIds: ReadonlyArray<string>, read: ReadAccessRead) {
  return read.state === "known"
    ? read.requests.filter(({ projectId }) => projectIds.includes(projectId))
    : [];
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

function offeredAdditions(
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

function byRole(role: ZeropsOrgRole, row: AccessRow | undefined, hasPlaces: boolean) {
  if (role === "OWNER" || role === "ADMIN") return "owners-admins";
  if (role !== "NO_ACCESS") return row !== undefined || !hasPlaces ? role : null;
  if (
    row !== undefined &&
    row.cells.every(({ level }) => level === "none" || level === "unknown" || level === "owner")
  )
    return "mate-owner";
  return null;
}

function accessPeople(
  table: Extract<AccessTableView, { readonly kind: "table" }>,
  members: ProjectPeopleInput["members"]["list"],
  offers: SettingsAccessRead["projects"],
  canOfferGrants: boolean,
) {
  const roster = new Map(members.map((member) => [member.id, member]));
  const roles = Map.groupBy(
    [...table.rows, ...table.candidates.map((person) => ({ ...person, key: person.clientUserId }))],
    (person) =>
      byRole(
        person.organizationRole,
        "cells" in person ? person : undefined,
        table.columns.length > 0,
      ),
  );
  const granted = (roles.get(null) ?? [])
    .flatMap((person) => {
      if (!("cells" in person)) return [];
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
        },
      ];
    })
    .toSorted((a, b) => a.person.name.localeCompare(b.person.name));
  const partial = table.columns.some(({ unread }) => unread);
  const additions = canOfferGrants ? offeredAdditions(table, offers) : [];
  const empty = granted.length === 0 && !partial;
  const rolesShown = ROLE_ROWS.flatMap(({ role, title, line }) => {
    const people = roles.get(role);
    if (people === undefined) return [];
    return [
      {
        role,
        title: role === "mate-owner" && people.length === 1 ? "Mate owner" : title,
        line,
        people,
      },
    ];
  });
  const joined = (people: ReadonlyArray<{ readonly pending?: boolean }>) =>
    people.filter(({ pending }) => pending !== true).length;
  const everyone = [
    ...rolesShown.flatMap((row) => row.people),
    ...granted.map((row) => row.person),
  ];
  return {
    kind: "ready" as const,
    // People are those who joined; someone invited is said apart, as the organization's Team says.
    count: joined(everyone),
    invited: everyone.length - joined(everyone),
    roles: rolesShown.map((row) => ({ ...row, joined: joined(row.people) })),
    grants: granted.slice(0, SHOWN_GRANTS),
    more: granted.slice(SHOWN_GRANTS),
    grantCount: granted.length,
    canOpenMore: canOfferGrants,
    partial,
    empty,
    developersWithoutGrants: table.candidates.filter(
      ({ clientUserId, pending }) =>
        !pending && teamRoleOf(roster.get(clientUserId) ?? {}) === "developer",
    ).length,
    additions,
    giveAccessAt: additions.length === 0 ? null : empty ? "slot" : "header",
    grantFailures: table.columns.flatMap(({ projectId, label }) => {
      const offer = offers[projectId];
      return offer?.state === "failed" ? [{ projectId, cause: `${label} · ${offer.words}` }] : [];
    }),
  };
}

/** The tab's facts and presses, scoped to this project. HQ owns every write offer. */
export function projectAccessPanel(
  facts: AccessFacts,
  actions: { readonly grants: boolean; readonly requests: boolean; readonly merging: boolean },
) {
  const { people, appId, availability, offers, changes, requests, merging } = facts;
  const viewer = viewerOffers({ activeOrganization: people.viewer ?? null });
  const mayManage = viewer.roleKnown ? viewer.editAccess : undefined;
  const mayOffer = mayManage === true && availability === "known";
  const canOfferGrants = mayOffer && actions.grants;
  const canOfferRequests = mayOffer && actions.requests;
  const scope = { appId, projectIds: people.projects.map(({ projectId }) => projectId) };
  const relevantChanges = changes.filter(
    (change) =>
      (change.appId !== undefined || change.projectIds !== undefined) &&
      changeConcerns(change, scope),
  );
  const table: AccessTableView =
    availability === "reading"
      ? { kind: "reading" }
      : availability === "unavailable"
        ? { kind: "unreadable", line: "This project is unavailable." }
        : accessTable({ ...people, viewer: undefined });
  const knownPeople = new Map(
    table.kind === "table"
      ? [...table.rows, ...table.candidates].map((person) => [person.userId, person])
      : [],
  );
  const requestRows =
    mayManage === true
      ? projectReadRequests(scope.projectIds, requests).map((request) => ({
          request,
          person: knownPeople.get(request.userId),
          place:
            table.kind === "table"
              ? table.columns.find(({ projectId }) => request.projectId === projectId)?.label
              : undefined,
          canGrant: canOfferRequests && request.may.grant,
          canDecline: canOfferRequests && request.may.decline,
          granting: relevantChanges.some(
            ({ kind, userId, projectIds }) =>
              kind === "readAccess" &&
              userId === request.userId &&
              projectIds?.includes(request.projectId) === true,
          ),
        }))
      : [];
  const peopleView =
    table.kind === "table"
      ? accessPeople(table, people.members.list, offers, canOfferGrants)
      : table;
  const canChangeMerging =
    mayOffer && actions.merging && merging.editable === true && merging.people !== undefined;
  const canRecover =
    canOfferGrants &&
    relevantChanges.some((operation) => accessOperationWithdrawal(operation) !== null);
  const canChange =
    canChangeMerging ||
    canRecover ||
    requestRows.some(({ canGrant, canDecline }) => canGrant || canDecline) ||
    (peopleView.kind === "ready" &&
      (peopleView.giveAccessAt !== null ||
        peopleView.grants.some(({ editable }) => editable) ||
        peopleView.more.some(({ editable }) => editable)));
  const readingDecision =
    mayManage === undefined ||
    availability === "reading" ||
    (canOfferGrants &&
      (table.kind === "reading" ||
        (table.kind === "table" &&
          table.columns.some(({ projectId }) => {
            const offer = offers[projectId];
            return offer === undefined || offer.state === "reading";
          })))) ||
    (canOfferRequests && requests.state === "unread") ||
    (mayOffer && actions.merging && merging.editable === undefined);
  const lineWithoutPresses =
    mayManage === false
      ? "Only an Owner or Admin changes who reaches this project."
      : readingDecision
        ? "Reading who may change access…"
        : "Access changes are unavailable here.";
  return {
    people: peopleView,
    canChange,
    readOnlyLine: canChange ? undefined : lineWithoutPresses,
    requests: requestRows,
    requestFailure: mayManage === true && requests.state === "failed" ? requests.words : undefined,
    changes: relevantChanges.map((operation) => ({
      operation,
      person: operation.userId === null ? undefined : knownPeople.get(operation.userId),
    })),
    activeChanges: activeAccessChangeTargets(changes),
    canRecover,
    merging: {
      line: merging.people === undefined ? undefined : mergingLine(merging.people),
      canChange: canChangeMerging,
    },
  };
}

export type AccessPanel = ReturnType<typeof projectAccessPanel>;

/** What the place's known grants let the people who joined do there. */
export function placeReachLine(
  view: AccessTableView,
  projectId: string,
  summary: ReturnType<typeof columnPeople>,
) {
  if (view.kind === "reading") return "Reading who reaches it";
  if (
    view.kind !== "table" ||
    summary === null ||
    view.columns.some((column) => column.projectId === projectId && column.unread)
  )
    return "Couldn't read who reaches it";
  const people = summary.people.filter(({ pending }) => !pending);
  const editors = people.filter(({ level }) => level !== "read");
  const readers = people.filter(({ level }) => level === "read");
  const editorsByRole = editors.every(({ role }) => role === "Owner" || role === "Admin");
  const readerLine = readers.every(({ role }) => role === "Developer")
    ? readers.length === 1
      ? "1 Developer reads"
      : `${readers.length} Developers read`
    : `${readers.length} can read it`;
  return (
    [
      editors.length === 0
        ? undefined
        : editorsByRole
          ? "Owners and Admins change it"
          : `${editors.length} can change it`,
      readers.length === 0 ? undefined : readerLine,
    ]
      .filter(Boolean)
      .join(" · ") || "No one reaches it yet"
  );
}

/** Git-only Stages inherit who reads their repositories from the host. */
export function gitPlaceReachLine(read: SettingsAccessRead["stages"][string]) {
  if (read === undefined || read.state === "reading") return "Reading who reaches it";
  if (read.state === "failed") return read.words;
  if (read.state !== "known") return "Couldn't read who reaches it";
  if (read.repositories.length === 0) return "No repositories attached";
  return read.repositories
    .map(({ repo, access, readers }) => {
      switch (access) {
        case "public":
          return `${repo}: Anyone can read it`;
        case "listed":
          return `${repo}: ${readers.length === 1 ? "1 listed reader" : `${readers.length} listed readers`}`;
        case "internal":
          return `${repo}: Internal to the Git host's organization`;
        case "too_many":
          return `${repo}: Too many readers to list`;
        case "unsupported":
        case "unavailable":
          return `${repo}: Readers couldn't be listed`;
      }
    })
    .join(" · ");
}
