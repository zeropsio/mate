import { expect, it } from "vite-plus/test";

import { ringingMateName } from "~/zerops/bellSettings";

const mira = {
  name: "Mira",
  application: { id: "tea", name: "Tea" },
} as unknown as Parameters<typeof ringingMateName>[0];

// witness: apps/web/src/zerops/bellSettings.ts | if (chief) return CHIEF_NAME; → if (chief && row === undefined) return CHIEF_NAME;
it("CDS-RINGNAME: A Mate in Notifications is called what its menu row calls it, the person's own Chief by its name alone, and one of an organization that is not open by HQ's name for it; breaks: Settings calls a Chief by its project and itself, or a Mate of another organization goes unnamed", () => {
  expect([
    ringingMateName(mira, false, "Tea - Mira"),
    ringingMateName(mira, true, "Tea - Mira"),
    ringingMateName(undefined, false, "Coffee - Nell"),
    ringingMateName(undefined, false, ""),
  ]).toEqual(["Tea · Mira", "Chief", "Coffee - Nell", "Unnamed Mate"]);
});
