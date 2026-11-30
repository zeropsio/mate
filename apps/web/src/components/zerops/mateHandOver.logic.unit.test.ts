import type { ZeropsOrganizationMember } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";
import { handOverCandidates } from "~/zerops/mateHandOver.logic";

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

// witness: apps/web/src/zerops/mateHandOver.logic.ts | const facts = [email === name ? undefined : email, zeropsRoleWords(member)].filter(Boolean); → const facts = [zeropsRoleWords(member)].filter(Boolean);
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
