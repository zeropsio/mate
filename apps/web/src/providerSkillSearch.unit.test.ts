import type { ServerProviderSkill } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { searchProviderSkills } from "./providerSkillSearch";

const skill = (name: string): ServerProviderSkill => ({
  name,
  path: `/skills/${name}/SKILL.md`,
  enabled: true,
});

// witness: packages/client-runtime/src/providerSkills.ts | return value.toLowerCase().normalize("NFC"); → return value.toLowerCase();
it("RP-SKILLACCENT: A skill search finds a skill however its accented letters are composed, and two skills whose names differ only in that are offered once; breaks: typing `café` misses a skill whose `é` is stored as `e` plus an accent, and the menu lists it twice", () => {
  // The same name, `é` as one character and as `e` with a combining accent.
  const composed = skill("caf\u00e9-notes");
  const decomposed = skill("cafe\u0301-notes");

  expect({
    typedDecomposed: searchProviderSkills([composed], "cafe\u0301").map((found) => found.name),
    typedComposed: searchProviderSkills([decomposed], "caf\u00e9").map((found) => found.name),
    both: searchProviderSkills([composed, decomposed], "notes").map((found) => found.name),
  }).toEqual({
    typedDecomposed: ["caf\u00e9-notes"],
    typedComposed: ["cafe\u0301-notes"],
    both: ["caf\u00e9-notes"],
  });
});
