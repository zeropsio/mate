import { expect, it } from "vite-plus/test";

import { defaultAccessMenu } from "./projectPeople.ts";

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
