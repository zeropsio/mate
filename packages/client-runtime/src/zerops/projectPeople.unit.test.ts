import { expect, it } from "vite-plus/test";

import { defaultAccessMenu, tellApart, type PersonFace } from "./projectPeople.ts";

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
