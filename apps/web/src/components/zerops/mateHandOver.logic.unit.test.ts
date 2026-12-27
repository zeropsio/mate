import type { ZeropsOrganizationMember } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";
import { handOverCandidates, mateKeyRefused } from "~/zerops/mateHandOver.logic";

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
    grants: [{ clientUserId: "m-ada-2", roleCode: "READ_ONLY" }],
  });
  expect(candidates.find((candidate) => candidate.userId === "u-ada-2")?.detail).toBe(
    "ada@mill.example · Read access to this project",
  );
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
