import type { ZeropsOrganizationMember } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";
import { handOverCandidates, isLiveChief, mateKeyRefused } from "~/zerops/mateHandOver.logic";

const members: ReadonlyArray<ZeropsOrganizationMember> = [
  {
    id: "m-nia",
    userId: "u-nia",
    status: "ACTIVE",
    roleCode: "ADMIN",
    user: { email: "nia@shop.example" },
  },
  {
    id: "m-ada-1",
    userId: "u-ada-1",
    status: "ACTIVE",
    roleCode: "OWNER",
    user: { fullName: "Ada Lane", email: " ada@shop.example " },
  },
  {
    id: "m-ada-2",
    status: "ACTIVE",
    roleCode: "BASIC_USER",
    user: { id: "u-ada-2", fullName: "Ada Lane", email: "ada@mill.example" },
  },
  {
    id: "m-ben",
    userId: "u-ben",
    status: "ACTIVE",
    user: { fullName: "Ben Holt", email: "ben@shop.example" },
  },
  { id: "m-cy", userId: "u-cy", user: { fullName: "Cy Marsh" } },
  {
    id: "m-dee",
    userId: "u-dee",
    status: "WAITING_AUTHORIZATION",
    roleCode: "ADMIN",
    user: { fullName: "Dee Pending", email: "dee@shop.example" },
  },
  {
    id: "m-eve",
    status: "ACTIVE",
    roleCode: "ADMIN",
    user: { fullName: "Eve Unnamed", email: "eve@shop.example" },
  },
];

// witness: apps/web/src/zerops/mateHandOver.logic.ts | const facts = [email === name ? undefined : email, role].filter(Boolean); → const facts = [role].filter(Boolean);
it("MN258: Hand over tells each person apart by their address and organization role under the name; breaks: two members of one name are two identical rows", () => {
  expect(handOverCandidates(members)).toEqual([
    { userId: "u-ada-1", name: "Ada Lane", detail: "ada@shop.example · Owner" },
    {
      userId: "u-ada-2",
      name: "Ada Lane",
      detail: "ada@mill.example · Works on every project",
    },
    { userId: "u-ben", name: "Ben Holt", detail: "ben@shop.example" },
    { userId: "u-cy", name: "Cy Marsh", detail: null },
    { userId: "u-nia", name: "nia@shop.example", detail: "Admin" },
  ]);
});

// witness: apps/web/src/zerops/mateHandOver.logic.ts | const role = reach === null ? zeropsRoleWords(member) : projectRoleWords[reach]; → const role = zeropsRoleWords(member);
it("MN263: A hand-over candidate's project grant is shown ahead of their organization role", () => {
  const candidates = handOverCandidates(members, {
    grants: [{ clientUserId: "m-ada-2", roleCode: "ADMIN" }],
  });
  expect(candidates.find((candidate) => candidate.userId === "u-ada-2")?.detail).toBe(
    "ada@mill.example · Full access to this project",
  );
});

// witness: apps/web/src/zerops/mateHandOver.logic.ts | return reach === "none" || reach === "read" ? cannotOpenWords[reach] : undefined; → return reach === "none" ? cannotOpenWords[reach] : undefined;
it("MN-HANDOVER-REACH: Hand over keeps a person who could not open the Mate in the list, after the others and with the reason, by their grant on the project ahead of their organization role, and refuses nobody whose role is unread; breaks: a Mate is handed to a person who cannot open it, or a missing person looks like a fault", () => {
  const guest = (id: string, roleCode: string): ZeropsOrganizationMember => ({
    id: `m-${id}`,
    userId: id,
    status: "ACTIVE",
    roleCode,
    user: { fullName: id, email: `${id}@shop.example` },
  });
  const people = [
    guest("a-outsider", "NO_ACCESS"),
    guest("b-reader", "NO_ACCESS"),
    guest("c-shut-out", "BASIC_USER"),
    guest("d-worker", "NO_ACCESS"),
    guest("e-unknown", "SOMETHING_NEW"),
  ];
  const grants = [
    { clientUserId: "m-b-reader", roleCode: "READ_ONLY" },
    { clientUserId: "m-c-shut-out", roleCode: "NO_ACCESS" },
    { clientUserId: "m-d-worker", roleCode: "BASIC_USER" },
  ];
  expect(
    handOverCandidates(people, { grants }).map(({ userId, refused }) => [userId, refused]),
  ).toEqual([
    ["d-worker", undefined],
    ["e-unknown", undefined],
    ["a-outsider", "Can't open this Mate: no access to its project"],
    ["b-reader", "Can't open this Mate: only read access to its project"],
    ["c-shut-out", "Can't open this Mate: no access to its project"],
  ]);
  expect(handOverCandidates(people).every(({ refused }) => refused === undefined)).toBe(true);
});

// witness: apps/web/src/zerops/mateHandOver.logic.ts | const another = chief === true && userId !== ownerUserId; → const another = false;
it("MN-HANDOVER-CHIEF: A person's live Chief is offered to nobody but them, and only for a new key, while their other Mates are no Chief; breaks: a Chief is recorded as another person's and refuses them", () => {
  const ownerUserId = "u-ada-1";
  const offered = (keyRefused: boolean) =>
    handOverCandidates(members, { ownerUserId, keyRefused, chief: true }).map(
      ({ userId }) => userId,
    );
  expect([offered(false), offered(true)]).toEqual([[], [ownerUserId]]);
  const own = { owned: true, owner: null, mine: true, chief: { projectId: "p-chief" } };
  const people = { "p-chief": own, "p-other": own };
  expect([isLiveChief(people, "p-chief"), isLiveChief(people, "p-other")]).toEqual([true, false]);
});

// witness: apps/web/src/zerops/mateHandOver.logic.ts | const choosingOwner = userId === ownerUserId && keyRefused !== true; → const choosingOwner = userId === ownerUserId && keyRefused === true;
it("MN264: A hand-over picker offers the current owner only when the Mate's key was refused", () => {
  const ownerUserId = "u-ada-1";
  expect(handOverCandidates(members, { ownerUserId }).map(({ userId }) => userId)).not.toContain(
    ownerUserId,
  );
  expect(
    handOverCandidates(members, { ownerUserId, keyRefused: true }).map(({ userId }) => userId),
  ).toContain(ownerUserId);
});

// witness: apps/web/src/zerops/mateHandOver.logic.ts | if (automated) → if (automated && !handOver)
it("MN-AUTOKEY: An automated Mate whose key was refused offers no hand-over, also to an admin; breaks: its page shows a grey button nobody can press", () => {
  const refused = { owned: false, owner: null, mine: false, keyRefused: true } as const;
  expect(mateKeyRefused(refused, "Cyra", true, false)?.handOver).toBe(true);
  const automated = mateKeyRefused(refused, "Cyra", true, true);
  expect(automated?.handOver).toBe(false);
  expect(automated?.sentence).toContain("delete it in its settings");
});

// witness: apps/web/src/zerops/mateHandOver.logic.ts | or once an owner or admin of the organization hands it over." → or once its owner hands it over."
it("MN-KEYWHO: A refused key names only who can hand the Mate over: an owner or admin of the organization; breaks: a Mate's owner is told to do what HQ refuses them", () => {
  const refused = { owned: true, owner: null, mine: true, keyRefused: true } as const;
  const told = mateKeyRefused(refused, "Cyra", false, false);
  expect(told?.handOver).toBe(false);
  expect(told?.sentence).toContain("an owner or admin of the organization hands it over");
});

// witness: apps/web/src/zerops/mateHandOver.logic.ts | handOver: handOver && !automated, → handOver: false,
it("MN-KEYPROJECT: A key without its project says first to give it back, and the hand-over second, to whoever may press it; breaks: a deleted key has no way back on the Mate's page", () => {
  const refused = { keyRefused: true, keyWithoutProject: true } as const;
  const give =
    "Give its key access to this project in Zerops again and the Mate reconnects on its own.";
  const told = (handOver: boolean, automated: boolean) =>
    mateKeyRefused(refused, "Test Mate", handOver, automated);
  expect(told(true, false)).toEqual({
    headline: "This Mate's key has no access to its project.",
    sentence: `${give} If the key is gone, hand the Mate over: it gets a new one.`,
    handOver: true,
    second: true,
  });
  expect(told(false, false)).toMatchObject({
    sentence: `${give} If the key is gone, an owner or admin of the organization hands the Mate over: it gets a new one.`,
    handOver: false,
  });
  expect(told(true, true)).toMatchObject({
    sentence: `${give} If the key is gone, delete the Mate in its settings and add another automated Mate.`,
    handOver: false,
  });
  expect(mateKeyRefused({ keyRefused: true }, "", true, false)?.second).toBeUndefined();
});
