import { expect, it } from "vite-plus/test";

import {
  accessChanges,
  defaultAccessMenu,
  othersAtWork,
  projectPeople,
  tellApart,
  type PersonFace,
} from "./projectPeople.ts";

const menu = (
  memberRole: "ADMIN" | "BASIC_USER" | "READ_ONLY",
  held: "full" | "basic" | "read",
  self = false,
) => defaultAccessMenu({ viewerRole: "OWNER", memberRole, self, held, override: true });

// witness: packages/client-runtime/src/zerops/projectPeople.ts | label: `Back to ${BADGE_WORDS[base]} (${input.self ? "your" : "their"} role)`, → label: "Remove override",
it("ZV-BACKTOROLE: Dropping the grant of someone whose role reaches every project says the level they go back to and that their role gives it, never that their access is removed", () => {
  expect(menu("BASIC_USER", "full")).toContainEqual({
    choice: "remove",
    label: "Back to Edit (their role)",
  });
  expect(menu("ADMIN", "read")).toContainEqual({
    choice: "remove",
    label: "Back to Full (their role)",
  });
  expect(menu("READ_ONLY", "full")).toContainEqual({
    choice: "remove",
    label: "Back to Read (their role)",
  });
  expect(menu("BASIC_USER", "read", true)).toContainEqual({
    choice: "remove",
    label: "Back to Edit (your role)",
  });
});

// witness: packages/client-runtime/src/zerops/projectPeople.ts |     if (counts.get(face.short) === 1) return face; →     return face;
it("ZV-TELLAPART: Two people of one list whose short names are the same read whole, and by e-mail where the whole name is another's too, while everyone else keeps the short one; breaks: two rows read Jan N. and a person takes away the wrong one's access", () => {
  const face = (name: string, short: string, email: string): PersonFace => ({
    userId: undefined,
    name,
    short,
    email,
    initials: "",
    avatarUrl: null,
    role: "Developer",
  });
  const people = [
    face("Jan Novak", "Jan N.", "novak@example.com"),
    face("Jan Novy", "Jan N.", "novy@example.com"),
    face("Ada Lovelace", "Ada L.", "ada@example.com"),
    face("Eva Berg", "Eva B.", "eva@example.com"),
    face("eva berg", "Eva B.", "berg@example.com"),
  ];
  expect(tellApart(people).map(({ short }) => short)).toEqual([
    "Jan Novak",
    "Jan Novy",
    "Ada L.",
    "eva@example.com",
    "berg@example.com",
  ]);
});

// witness: packages/client-runtime/src/zerops/projectPeople.ts | level === "basic" || admins.has(key) → level === "basic"
it("ZV-OTHERSATWORK: Whoever can work in a Mate's project is named, an organization owner or admin also with Read only there, while anyone else with Read only is not; breaks: a person connects a computer and is not told of an admin who can reach it", () => {
  const member = (id: string, fullName: string, roleCode: string, status = "ACTIVE") => ({
    id,
    roleCode,
    status,
    user: { id: `user-${id}`, fullName, email: `${id}@example.com` },
  });
  const readOnly = (clientUserId: string) => ({ clientUserId, roleCode: "READ_ONLY" });
  const others = othersAtWork(
    {
      members: {
        known: true,
        status: "ready",
        refused: false,
        list: [
          member("me", "Mia Moss", "OWNER"),
          member("owner", "Olga Oak", "OWNER"),
          member("admin", "Adam Ash", "ADMIN"),
          member("basic", "Beth Birch", "BASIC_USER"),
          member("lowered", "Rex Rowan", "BASIC_USER"),
          member("invited", "Ivy Inn", "ADMIN", "WAITING_AUTHORIZATION"),
        ],
      },
      projects: [{ projectId: "mate", kind: "mate", mate: true }],
      grants: {
        mate: {
          status: "ready",
          grants: [readOnly("owner"), readOnly("admin"), readOnly("lowered")],
        },
      },
      owners: { mate: "user-me" },
      pictures: {},
      viewerUserId: "user-me",
    },
    "mate",
  );
  expect(others?.toString().split(",").toSorted()).toEqual(["Adam A.", "Beth B.", "Olga O."]);
});

// witness: packages/client-runtime/src/zerops/projectPeople.ts | input.owned.includes(projectId) || was(projectId) === "OWNER" → input.owned.includes(projectId)
it("ZV-OWNERGRANT: A project whose owner in Zerops the person is offers no change of their access, and no change of theirs carries it; breaks: an admin's press ends as a refusal, or takes a project from its owner", () => {
  const read = (grants: Readonly<Record<string, string>>, projects = Object.keys(grants)) =>
    projectPeople({
      members: {
        known: true,
        status: "ready",
        refused: false,
        list: [
          {
            id: "dev",
            roleCode: "NO_ACCESS",
            canCreateProjects: true,
            status: "ACTIVE",
            user: { id: "user-dev", fullName: "Dana Dell", email: "dana@example.com" },
          },
        ],
      },
      projects: projects.map((projectId) => ({ projectId, kind: "stage" as const, mate: false })),
      grants: Object.fromEntries(
        projects.map((projectId) => [
          projectId,
          {
            status: "ready" as const,
            grants: [{ clientUserId: "dev", roleCode: grants[projectId]! }],
          },
        ]),
      ),
      owners: {},
      pictures: {},
      viewerUserId: "user-admin",
      viewer: { membershipId: "admin", roleCode: "ADMIN" },
    });
  const change = (view: ReturnType<typeof projectPeople>) =>
    view.kind === "people" ? view.people.map((person) => person.change?.end) : view.kind;

  expect(change(read({ own: "OWNER" }))).toEqual([undefined]);
  expect(change(read({ given: "ADMIN" }))).toEqual(["remove"]);
  expect(change(read({ own: "OWNER", given: "ADMIN" }))).toEqual(["remove"]);

  const grant = (roleCode: string) => ({ grants: [{ clientUserId: "dev", roleCode }] });
  for (const choice of ["remove", "read"] as const)
    expect(
      accessChanges({
        clientUserId: "dev",
        projectIds: ["own", "given"],
        owned: [],
        choice,
        grants: { own: grant("OWNER"), given: grant("ADMIN") },
      }).map(({ projectId }) => projectId),
    ).toEqual(["given"]);
});
