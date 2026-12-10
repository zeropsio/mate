import { expect, it } from "vite-plus/test";

import { harbor, otherProject, owner, waiting } from "./project/__fixtures__/projectAccess.ts";
import { projectAccessOf, type ProjectAccessFacts } from "./project/projectAccess.ts";

const presses = { grants: true, requests: true, merging: true, invite: true };
const harborRequests = harbor.requests;

function openRequests() {
  if (harborRequests.state !== "known") throw new Error("Harbor has two open requests");
  return harborRequests.requests;
}

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | return name === undefined ? [] : [name]; → return [];
it("PJ332: Who merges and releases names the people HQ limits it to, and says everyone where HQ limits nobody; breaks: a limit reads as a count nobody can check, or as everyone", () => {
  const words = (people: ProjectAccessFacts["merging"]["people"]) =>
    projectAccessOf({ ...owner, merging: { people, editable: true } }, presses).merging.words;
  expect(words(["bo", "eli"])).toBe("Only Bo and Eli merge and release");
  expect(words(["bo", "nobody-listed"])).toBe("Only Bo and 1 other person merge and release");
  expect(words(null)).toBe("Everyone working here can merge and release");
  expect(words(undefined)).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | + granted.length, → + granted.reduce((sum, { places }) => sum + places.filter(({ reached }) => reached).length, 0),
it("PJ333: The people count counts each person once, whether a role or grants on several places reach them; breaks: a person given two places is counted twice", () => {
  const access = projectAccessOf(harbor, presses);
  expect(access.people.kind).toBe("ready");
  if (access.people.kind !== "ready") return;
  // Rosa and seven Admins by role, and the 24 people given the Stage (some also Production and Finch).
  expect(access.people.count).toBe(32);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | faces: [...list.groups.flatMap(({ people }) => people), ...granted.map(({ person }) => person)], → faces: list.groups.find(({ role }) => role === "owners-admins")?.people ?? [],
it("PJ360: The Access card draws a face for each person its count counts, by role and then by a grant; breaks: the card says 3 with access and draws one face", () => {
  const access = projectAccessOf(harbor, presses);
  if (access.people.kind !== "ready") throw new Error("Harbor's people are read");
  expect(access.people.faces).toHaveLength(access.people.count);
  expect(new Set(access.people.faces.map(({ key }) => key)).size).toBe(access.people.count);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | const SHOWN_GRANTS = 8; → const SHOWN_GRANTS = 9;
it("PJ334: Access caps the grant list and offers its changes to Owners and Admins only; breaks: a long grant list pushes the page, or a Developer is offered a change HQ refuses", () => {
  const scenarios = [
    { roleCode: "OWNER", manage: true },
    { roleCode: "ADMIN", manage: true },
    { roleCode: "NO_ACCESS", manage: false },
    { roleCode: "READ_ONLY", manage: false },
  ];
  const lengths = [
    { count: 0, shown: 0, more: 0 },
    { count: 3, shown: 3, more: 0 },
    { count: 12, shown: 8, more: 4 },
  ];
  for (const { roleCode, manage } of scenarios) {
    for (const { count, shown, more } of lengths) {
      for (const requestsOpen of [false, true]) {
        const input = harbor.people;
        const selected = input.grants.stage?.grants?.slice(0, count) ?? [];
        const ids = new Set(selected.map(({ clientUserId }) => clientUserId));
        const grants: ProjectAccessFacts["people"]["grants"] = Object.fromEntries(
          Object.entries(input.grants).map(([id, read]) => [
            id,
            { ...read, grants: read.grants?.filter(({ clientUserId }) => ids.has(clientUserId)) },
          ]),
        );
        const access = projectAccessOf(
          {
            ...harbor,
            people: { ...input, grants, viewer: { membershipId: "viewer", roleCode } },
            editAccess: manage,
            requests: { state: "known", requests: requestsOpen ? openRequests() : [] },
          },
          presses,
        );
        const scenario = `${roleCode}, ${count} grants, requests ${requestsOpen ? "open" : "closed"}`;
        expect(access.requests, scenario).toHaveLength(manage && requestsOpen ? 2 : 0);
        expect(access.merging.canChange, scenario).toBe(manage);
        expect(access.people.kind, scenario).toBe("ready");
        if (access.people.kind !== "ready") continue;
        expect(access.people.additions.length > 0, scenario).toBe(manage);
        expect(access.people.empty, scenario).toBe(count === 0);
        expect(access.people.grants, scenario).toHaveLength(shown);
        expect(access.people.more, scenario).toHaveLength(more);
      }
    }
  }
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | changeConcerns(change, scope), → (changeConcerns(change, scope) || change.state === "waiting"),
it("PJ335: Access offers the recovery presses HQ offers on access changes of this project only; breaks: another project's waiting change is pressed from here", () => {
  const access = projectAccessOf({ ...harbor, changes: [waiting, otherProject] }, presses);
  expect(access.changes.map(({ operation }) => operation.id)).toEqual([waiting.id]);
  expect(access.canRecover).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | canGrant: request.may.grant, → canGrant: !request.may.grant,
it("PJ336: Access offers to grant a read request exactly where HQ offers grant on that row; breaks: a request HQ refuses to grant is offered Let them read", () => {
  const requests = openRequests().map((request, index) => ({
    ...request,
    may: { grant: index === 0, decline: false },
  }));
  const access = projectAccessOf({ ...harbor, requests: { state: "known", requests } }, presses);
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
  const access = projectAccessOf({ ...harbor, requests: { state: "known", requests } }, presses);
  expect(
    access.requests.filter(({ canDecline }) => canDecline).map(({ request }) => request.id),
  ).toEqual(["request-sara"]);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | ?.changeGrant !== true → ?.changeGrant === true
it("PJ338: Access offers to change a grant only for the person and place HQ names; breaks: a grant HQ keeps is offered Change…", () => {
  const access = projectAccessOf(
    {
      ...owner,
      offers: {
        ...owner.offers,
        production: {
          state: "known",
          may: { addMember: false },
          members: { "horejsi-prsi": { changeGrant: false, addMember: false } },
        },
      },
    },
    presses,
  );
  expect(access.people.kind).toBe("ready");
  if (access.people.kind !== "ready") return;
  expect(
    access.people.grants.map(({ person, places }) => ({
      person: person.key,
      places: places.filter(({ edit }) => edit !== null).map(({ column }) => column.projectId),
    })),
  ).toEqual([{ person: "horejsi-prsi", places: ["amos"] }]);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | || !offer.may.addMember → || offer.may.addMember
it("PJ339: Access offers to give access to a place exactly where HQ offers to add a member there; breaks: Give access… lists a place HQ refuses", () => {
  const access = projectAccessOf(harbor, presses);
  expect(access.people.kind).toBe("ready");
  if (access.people.kind !== "ready") return;
  expect(
    access.people.additions.map(({ column, candidates }) => ({
      projectId: column.projectId,
      people: candidates.map(({ clientUserId }) => clientUserId),
    })),
  ).toEqual([
    { projectId: "production", people: ["sara"] },
    { projectId: "stage", people: ["sara"] },
  ]);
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
      facts: { ...harbor, requests: { state: "known", requests: [] } },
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
    { grants: false, requests: false, merging: false, invite: false },
  );
  expect(unnamed.people.kind).toBe("reading");
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | }) !== null; → }) === null;
it("PJ372: Access offers Change role… on a person a role reaches exactly where the viewer may give them another role, as their Team page does; breaks: an Owner sees the Owners and Admins listed and cannot change anyone's role from Who has access", () => {
  const roleChanges = (roleCode: string, membershipId: string) => {
    const access = projectAccessOf(
      { ...harbor, people: { ...harbor.people, viewer: { membershipId, roleCode } } },
      presses,
    );
    if (access.people.kind !== "ready") throw new Error("Harbor's people are read");
    return access.people.roles.flatMap(({ people }) =>
      people.flatMap((person) => (person.roleChange ? [person.key] : [])),
    );
  };
  // An Owner changes everyone's role but their own; an Admin no Owner's or Admin's.
  expect(roleChanges("OWNER", "rosa")).toEqual(["eli", "jo", "jules", "kim", "leo", "mia", "noa"]);
  expect(roleChanges("ADMIN", "eli")).toEqual([]);
  expect(roleChanges("READ_ONLY", "rosa")).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/project/projectAccess.ts | roleChange: roleChange(person), → roleChange: false,
it("PJ373: Access offers Change role… on a person a grant reaches exactly where the viewer may give them another role, as their Team page does; breaks: an Owner sees a Developer's grants and cannot change their role from Who has access", () => {
  const roleChanges = (roleCode: string, membershipId: string) => {
    const access = projectAccessOf(
      { ...harbor, people: { ...harbor.people, viewer: { membershipId, roleCode } } },
      presses,
    );
    if (access.people.kind !== "ready") throw new Error("Harbor's people are read");
    return [...access.people.grants, ...access.people.more].flatMap(({ person, roleChange }) =>
      roleChange ? [person.key] : [],
    );
  };
  const granted = [
    "kofi",
    "lea",
    "marek",
    "nina",
    "oskar",
    "pavla",
    "quinn",
    "radek",
    "ruben",
    "sacha",
    "stella",
    "tai",
    "tara",
    "uma",
    "uri",
    "val",
    "vera",
    "wendy",
    "wes",
    "xena",
    "xia",
    "yuri",
    "zara",
    "zoya",
  ];
  // Everyone a grant reaches is a Developer: an Owner or an Admin changes their role, a reader nobody's.
  expect(roleChanges("OWNER", "rosa")).toEqual(granted);
  expect(roleChanges("ADMIN", "eli")).toEqual(granted);
  expect(roleChanges("READ_ONLY", "rosa")).toEqual([]);
});
