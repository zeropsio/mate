import { expect, it } from "vite-plus/test";

import { harbor, otherProject, owner, waiting } from "./project/__fixtures__/projectAccess.ts";
import { projectAccessOf, type ProjectAccessFacts } from "./project/projectAccess.ts";

const presses = { grants: true, requests: true, invite: true };
const harborRequests = harbor.requests;

function openRequests() {
  if (harborRequests.state !== "known") throw new Error("Harbor has two open requests");
  return harborRequests.requests;
}

// witness: packages/client-runtime/src/zerops/accessTable.ts | count: view.rows.length, → count: view.rows.flatMap(({ cells }) => cells.filter(({ level }) => level !== "none")).length,
it("PJ333: The people count counts each person once, whether a role or grants on several places reach them; breaks: a person given two places is counted twice", () => {
  const access = projectAccessOf(harbor, presses);
  expect(access.people.kind).toBe("ready");
  if (access.people.kind !== "ready") return;
  // Rosa and seven Admins by role, and the 24 people given the Stage (some also Production and Finch).
  expect(access.people.count).toBe(32);
});

// witness: packages/client-runtime/src/zerops/accessTable.ts | atLeast: view.columns.some(({ unread }) => unread), → atLeast: false,
it("PJ-PEOPLEATLEAST: The people count says it is a lower bound while who reaches one of the places is not known; breaks: a project whose production the reader cannot see says fewer people than reach it, as the whole count", () => {
  const { people } = harbor;
  const [first] = people.projects;
  if (first === undefined) throw new Error("Harbor has places");
  const cases = [
    { people, atLeast: false },
    {
      people: {
        ...people,
        projects: people.projects.map((one) => (one === first ? { ...one, hidden: true } : one)),
      },
      atLeast: true,
    },
    {
      people: {
        ...people,
        grants: {
          ...people.grants,
          [first.projectId]: { grants: undefined, status: "failed" as const },
        },
      },
      atLeast: true,
    },
  ];
  for (const one of cases) {
    const access = projectAccessOf({ ...harbor, people: one.people }, presses);
    expect(access.people).toMatchObject({ kind: "ready", atLeast: one.atLeast });
  }
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | changeConcerns(change, scope), → (changeConcerns(change, scope) || change.state === "waiting"),
it("PJ335: Access offers the recovery presses HQ offers on access changes of this project only; breaks: another project's waiting change is pressed from here", () => {
  const access = projectAccessOf({ ...harbor, changes: [waiting, otherProject] }, presses);
  expect(access.changes.map(({ operation }) => operation.id)).toEqual([waiting.id]);
  expect(access.canRecover).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | activeAccessChangeTargets(changes, facts.sending) → activeAccessChangeTargets(changes)
it("PJ-ACCESS-SENDING: Before HQ answers a batch, each recipient waits across projects and other people stay editable.", () => {
  const sending = ["quinn", "lea"];
  for (const changes of [[], [waiting]]) {
    const access = projectAccessOf({ ...harbor, sending, changes }, presses);
    expect(access.activeChanges.has("lea")).toBe(true);
    expect(access.requests.map(({ grantHeld }) => grantHeld)).toEqual([true, false]);
  }
  expect(projectAccessOf(harbor, presses).activeChanges.has("lea")).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | canGrant: request.may.grant, → canGrant: !request.may.grant,
it("PJ336: Access offers to grant a read request exactly where HQ offers grant on that row; breaks: a request HQ refuses to grant is offered Let them read", () => {
  const requests = openRequests().map((request, index) => ({
    ...request,
    may: { grant: index === 0, decline: false },
  }));
  const access = projectAccessOf(
    { ...harbor, requests: { state: "known", answered: [], requests } },
    presses,
  );
  expect(
    access.requests.filter(({ canGrant }) => canGrant).map(({ request }) => request.id),
  ).toEqual(["request-quinn"]);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | canDecline: request.may.decline, → canDecline: !request.may.decline,
it("PJ337: Access offers to decline a read request exactly where HQ offers decline on that row; breaks: a request HQ refuses to decline is offered Decline", () => {
  const requests = openRequests().map((request, index) => ({
    ...request,
    may: { grant: false, decline: index === 1 },
  }));
  const access = projectAccessOf(
    { ...harbor, requests: { state: "known", answered: [], requests } },
    presses,
  );
  expect(
    access.requests.filter(({ canDecline }) => canDecline).map(({ request }) => request.id),
  ).toEqual(["request-sara"]);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | requests.state === "unread" || requests.state === "reading" → requests.state === "unread"
it("PJ340: Access waits for the request read and the people together, so a request cannot insert a card above a drawn roster; breaks: the roster jumps down as requests arrive", () => {
  const cases = [
    { facts: { ...harbor, requests: { state: "reading" } }, people: false, requests: [] },
    {
      facts: {
        ...harbor,
        people: {
          ...harbor.people,
          members: { known: false, status: "loading", refused: false, list: [] },
        },
      },
      people: false,
      requests: [],
    },
    { facts: harbor, people: true, requests: ["request-quinn", "request-sara"] },
    {
      facts: { ...harbor, requests: { state: "known", answered: [], requests: [] } },
      people: true,
      requests: [],
    },
    {
      facts: {
        ...harbor,
        people: { ...harbor.people, viewer: { membershipId: "viewer", roleCode: "READ_ONLY" } },
        editAccess: false,
        requests: { state: "reading" },
      },
      people: true,
      requests: [],
    },
  ] as const satisfies ReadonlyArray<{
    readonly facts: ProjectAccessFacts;
    readonly people: boolean;
    readonly requests: ReadonlyArray<string>;
  }>;
  for (const scenario of cases) {
    const access = projectAccessOf(scenario.facts, presses);
    expect(access.people.kind === "ready").toBe(scenario.people);
    expect(access.requests.map(({ request }) => request.id)).toEqual(scenario.requests);
  }
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | ? { kind: "reading" as const } → ? accessTable({ ...people, viewer: undefined })
it("PJ341: A project's access counts nobody while HQ has not named its places, so the people its grants bring in are counted in the first count it shows; breaks: the Access card shows the organization's people by role, then takes them back", () => {
  const unnamed = projectAccessOf(
    { ...owner, availability: "reading" },
    { grants: false, requests: false, invite: false },
  );
  expect(unnamed.people.kind).toBe("reading");
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | const places = table.columns.map((column) => { → const places = table.columns.slice(0, 1).map((column) => {
it("PJ-PLACES: The Access tab draws each place of the app as its own chip editor, Production, each Stage, then each Mate; breaks: a Stage or a Mate is changed nowhere on the app's page", () => {
  const access = projectAccessOf(harbor, presses);
  if (access.people.kind !== "ready") throw new Error("Harbor's people are read");
  expect(access.people.places.map(({ projectId }) => projectId)).toEqual([
    "production",
    "stage",
    "finch",
  ]);
  for (const { view } of access.people.places) expect(view.kind).toBe("people");
});

const chipOn = (access: ReturnType<typeof projectAccessOf>, projectId: string, key: string) => {
  if (access.people.kind !== "ready") throw new Error("The people are read");
  const view = access.people.places.find((place) => place.projectId === projectId)?.view;
  if (view?.kind !== "people") throw new Error(`${projectId}'s people are read`);
  return view.people.find((person) => person.key === key);
};

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | : projectPeople({ ...people, projects: [project], viewer: editor }); → : projectPeople({ ...people, projects: [project], viewer: undefined });
it("PJ-ADMINREAD: An Owner can make an Admin read only on one place, and an Admin kept to reading shows Read there; breaks: an Admin can only be read as Owners and Admins, never set read only", () => {
  const access = projectAccessOf(owner, presses);
  const eli = chipOn(access, "production", "eli");
  expect(eli?.level).toBe("read");
  expect(eli?.change?.actions.map(({ choice }) => choice)).toEqual(["remove"]);
  const jo = chipOn(access, "production", "jo");
  expect(jo?.level).toBe("full");
  // Zerops keeps every project visible to an Owner or Admin: Read, never Hidden.
  expect(jo?.change?.actions.map(({ choice }) => choice)).toEqual(["read"]);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | accessPlaces(table, people, canOfferGrants ? people.viewer : undefined) → accessPlaces(table, people, people.viewer)
it("PJ-OFFERED: A chip offers a change only where HQ offers this reader to change access here and the surface writes; breaks: a Developer is offered Make read only HQ refuses", () => {
  const changes = (access: ReturnType<typeof projectAccessOf>) =>
    access.people.kind === "ready"
      ? access.people.places.flatMap(({ view }) =>
          view.kind === "people" ? view.people.filter(({ change }) => change !== null) : [],
        )
      : [];
  expect(changes(projectAccessOf(owner, presses)).length).toBeGreaterThan(0);
  expect(changes(projectAccessOf({ ...owner, editAccess: false }, presses))).toEqual([]);
  expect(changes(projectAccessOf(owner, { ...presses, grants: false }))).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | project === undefined || project.hidden === true → project === undefined
it("PJ-HIDDEN: A place Zerops does not show the reader says so in its own section, and never reads as nobody reaching it; breaks: a hidden Stage reads empty or loads for ever", () => {
  const access = projectAccessOf(
    {
      ...harbor,
      people: {
        ...harbor.people,
        projects: [
          ...harbor.people.projects,
          { projectId: "kept", kind: "stage", mate: false, name: "Kept", hidden: true },
        ],
      },
    },
    presses,
  );
  if (access.people.kind !== "ready") throw new Error("Harbor's people are read");
  const kept = access.people.places.find(({ projectId }) => projectId === "kept");
  expect(kept?.view.kind).toBe("unreadable");
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | granted ? "granted" : "answered" → "answered"
it("PJ-ACCESS-LATE: An answer refused after another Admin's names the ask it was for once that ask has left the list, and says granted only where its asker now reads the place; breaks: the Admin takes it for another ask, or for their own grant", () => {
  const [quinn] = openRequests();
  if (quinn === undefined) throw new Error("Harbor has an open request");
  const kofi = { ...quinn, id: "request-kofi", userId: "kofi" };
  const late = (
    refused: ProjectAccessFacts["refused"],
    requests: ProjectAccessFacts["requests"] = { state: "known", requests: [], answered: [] },
  ) =>
    projectAccessOf({ ...harbor, requests, ...(refused && { refused }) }, presses).lateAnswers.map(
      ({ words }) => words,
    );
  expect(late([kofi, quinn])).toEqual([
    "Kofi Mensah's ask to read Production was already granted",
    "Quinn Murphy's ask to read Production was already answered",
  ]);
  expect(late([{ ...quinn, userId: "gone" }])).toEqual([
    "Someone's ask to read Production was already answered",
  ]);
  expect(late([{ ...quinn, projectId: "elsewhere" }])).toEqual([]);
  expect(late([quinn], harborRequests)).toEqual([]);
  expect(late([quinn], { state: "failed", words: "HQ did not answer" })).toEqual([]);
  expect(late(undefined)).toEqual([]);
});
