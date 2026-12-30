/**
 * Who reaches a project and how, in the access page's words: who opens each of its places, as one
 * chip editor per place, how many people that is, the read requests that wait, and the access changes HQ runs here. HQ owns every write offer: a press is
 * offered only where its offer stands (`projectOffers.editAccess`, `readAccess`); a
 * write still checks its maker at HQ.
 *
 * Pure: the member list, the places' grants, the offers, the requests and the changes arrive read.
 *
 * @module data/projections/project/projectAccess
 */
import { accessTable, reachedPeople, type AccessTableView } from "../../../zerops/accessTable.ts";
import type { ReadAccessRequest } from "@t3tools/contracts";
import {
  changeConcerns,
  projectPeople,
  type ProjectPeopleInput,
  type ProjectPeopleView,
} from "../../../zerops/projectPeople.ts";
import {
  accessOperationWithdrawal,
  activeAccessChangeTargets,
  type AccessOperationRow,
} from "../accessOperations.ts";
import type { ReadAccessRead } from "../readAccess.ts";

export interface ProjectAccessFacts {
  readonly appId: string;
  readonly availability: "reading" | "unavailable" | "known";
  readonly people: ProjectPeopleInput;
  readonly requests: ReadAccessRead;
  /** The requests this tab answered and HQ refused the answer to. */
  readonly refused?: ReadonlyArray<ReadAccessRequest>;
  readonly changes: ReadonlyArray<AccessOperationRow>;
  /** The people whose change this tab is sending, before HQ holds it. */
  readonly sending?: ReadonlyArray<string>;
  /** HQ offers the reader to decide who reaches the project (`projectOffers`); unread: `undefined`. */
  readonly editAccess: boolean | undefined;
}

/** Which presses the surface carries: a reader's surface carries none. */
export interface ProjectAccessPresses {
  readonly grants: boolean;
  readonly requests: boolean;
  readonly invite: boolean;
}

/** An open request belongs to the project that holds its target place. */
function projectReadRequests(projectIds: ReadonlyArray<string>, read: ReadAccessRead) {
  return read.state === "known"
    ? read.requests.filter(({ projectId }) => projectIds.includes(projectId))
    : [];
}

/**
 * An ask another Admin answered before the reader's own answer came: whose, for which place, and
 * that it was granted once the place's people name them. HQ does not say what the other answered,
 * so until then, and after a "not now", it was answered.
 */
function lateAnswer(table: AccessTable, { id, userId, projectId }: ReadAccessRequest) {
  const row = table.rows.find((person) => person.userId === userId);
  const person = row ?? table.candidates.find((candidate) => candidate.userId === userId);
  const place = table.columns.find((column) => column.projectId === projectId)?.label;
  const level = row?.cells.find((cell) => cell.projectId === projectId)?.level;
  const granted = level !== undefined && level !== "none" && level !== "unknown";
  return {
    id,
    words: `${person === undefined ? "Someone" : person.name}'s ask to read ${place ?? "a place in this project"} was already ${granted ? "granted" : "answered"}`,
  };
}

type AccessTable = Extract<AccessTableView, { readonly kind: "table" }>;

/**
 * Who opens each place of the app, as one chip editor per place (`projectPeople`), the same the
 * Stage's *Who can open it* draws: everyone who reaches it, by their role or by its own grant, each
 * with the level they have there. Menus stand only where the viewer may change access here
 * (`editor`); an owner or admin's chip offers Read as Zerops allows and never offers Hidden.
 */
function accessPlaces(
  table: AccessTable,
  people: ProjectPeopleInput,
  editor: ProjectPeopleInput["viewer"],
) {
  const places = table.columns.map((column) => {
    const project = people.projects.find(({ projectId }) => projectId === column.projectId);
    const view: ProjectPeopleView =
      project === undefined || project.hidden === true
        ? { kind: "unreadable", line: `Zerops doesn’t show you who reaches ${column.label}.` }
        : projectPeople({ ...people, projects: [project], viewer: editor });
    return { projectId: column.projectId, kind: column.kind, label: column.label, view };
  });
  const { count, atLeast } = reachedPeople(table);
  return {
    kind: "ready" as const,
    /** Everybody who reaches one of its places, each once. */
    count,
    /** Who reaches one of its places is not known, so `count` is a lower bound. */
    atLeast,
    places,
  };
}

/** The project's access as its tab and the Overview say it, scoped to this project. */
export function projectAccessOf(facts: ProjectAccessFacts, presses: ProjectAccessPresses) {
  const { people, appId, availability, changes, requests, editAccess } = facts;
  const mayOffer = editAccess === true && availability === "known";
  const canOfferGrants = mayOffer && presses.grants;
  const canOfferRequests = mayOffer && presses.requests;
  const scope = { appId, projectIds: people.projects.map(({ projectId }) => projectId) };
  const activeChanges = activeAccessChangeTargets(changes, facts.sending);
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
          grantHeld: activeChanges.has(request.userId),
          granting: activeChanges.granting(request),
        }))
      : [];
  const lateAnswers =
    canOfferRequests && !reading && table.kind === "table" && requests.state === "known"
      ? (facts.refused ?? []).flatMap((request) =>
          scope.projectIds.includes(request.projectId) &&
          !requests.requests.some(({ id }) => id === request.id)
            ? [lateAnswer(table, request)]
            : [],
        )
      : [];
  const peopleView = reading
    ? ({ kind: "reading" } as const)
    : table.kind === "table"
      ? accessPlaces(table, people, canOfferGrants ? people.viewer : undefined)
      : table;
  const canRecover =
    canOfferGrants &&
    relevantChanges.some((operation) => accessOperationWithdrawal(operation) !== null);
  return {
    people: peopleView,
    canInvite: availability === "known" && presses.invite,
    requests: requestRows,
    lateAnswers,
    requestFailure:
      canOfferRequests && !reading && requests.state === "failed" ? requests.words : undefined,
    changes: relevantChanges.map((operation) => ({
      operation,
      person: operation.userId === null ? undefined : knownPeople.get(operation.userId),
    })),
    activeChanges,
    canRecover,
  };
}

export type ProjectAccessRead = ReturnType<typeof projectAccessOf>;
