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
  expect(others).toEqual({ names: expect.any(Array), kept: true });
  const { names } = others as { names: ReadonlyArray<string> };
  expect(names.toSorted()).toEqual(["Adam A.", "Beth B.", "Olga O."]);
});

// witness: packages/client-runtime/src/zerops/projectPeople.ts | input.owned.includes(projectId) → input.owned.includes(projectId) || was === "OWNER"
it("ZV-OWNERGRANT: Only their own Mate stays out of an access change once HQ names each owner; breaks: a former owner keeps full access after a handover", () => {
  const grant = (roleCode: string) => ({
    status: "ready" as const,
    grants: [{ clientUserId: "dev", roleCode }],
  });
  const read = (
    owners: Record<string, string | null | undefined>,
    role: string | null = "OWNER",
    mate = true,
    roleCode = "NO_ACCESS",
  ) => {
    const projects = Object.keys(owners).map((projectId) => ({
      projectId,
      kind: mate ? ("mate" as const) : ("stage" as const),
      mate,
    }));
    const grants = Object.fromEntries(
      projects.map(({ projectId }) => [
        projectId,
        role === null ? { status: "ready" as const, grants: [] } : grant(role),
      ]),
    );
    const view = projectPeople({
      members: {
        known: true,
        status: "ready",
        refused: false,
        list: [
          {
            id: "dev",
            roleCode,
            canCreateProjects: true,
            status: "ACTIVE",
            user: { id: "user-dev", fullName: "Developer", email: "dev@example.com" },
          },
        ],
      },
      projects,
      grants,
      owners,
      pictures: {},
      viewerUserId: "user-admin",
      viewer: { membershipId: "admin", roleCode: "ADMIN" },
    });
    return view.kind === "people" ? view.people[0]?.change : undefined;
  };
  for (const owner of ["other", null])
    for (const mate of [true, false])
      expect(read({ former: owner }, "OWNER", mate)).toMatchObject({
        levels: ["full", "read"],
        end: "remove",
      });
  for (const role of ["OWNER", "ADMIN", "BASIC_USER"])
    expect(read({ own: "user-dev" }, role)).toBeNull();
  expect(read({ own: "user-dev" }, null, true, "BASIC_USER")).toBeNull();
  expect(read({ own: "user-dev" }, null)).toMatchObject({ owned: [], levels: ["full", "read"] });
  for (const [held, inherited] of [
    [null, "READ_ONLY"],
    ["READ_ONLY", "BASIC_USER"],
  ] as const)
    expect(read({ own: "user-dev" }, held, true, inherited)).toMatchObject({
      level: "read",
      owned: [],
      actions: expect.arrayContaining([expect.objectContaining({ choice: "full" })]),
    });
  expect(read({ waiting: undefined })).toBeNull();
  const change = read({ own: "user-dev", former: "other", waiting: undefined });
  const choose = (choice: "read" | "remove" | "full") =>
    accessChanges({
      clientUserId: "dev",
      projectIds: ["own", "former", "waiting"],
      owned: change!.owned,
      choice,
      grants: { own: grant("OWNER"), former: grant("OWNER"), waiting: grant("OWNER") },
    });
  const former = { clientUserId: "dev", projectId: "former", was: "OWNER" };
  expect(choose("read")).toEqual([{ ...former, roleCode: "READ_ONLY" }]);
  expect(choose("remove")).toEqual([{ ...former, roleCode: null }]);
  expect(choose("full")).toEqual([]);
});
