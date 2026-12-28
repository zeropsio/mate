import { expect, it } from "vite-plus/test";

import { fixMateChoice } from "./fixRequest";

// witness: apps/web/src/zerops/fixRequest.ts |   return mates.filter((mate) => mate.mine).toSorted((a, b) => visited(b) - visited(a)); →   return mates.toSorted((a, b) => visited(b) - visited(a));
it("CDS-OWNMATEFIRST: What opens on the person's Mate (a fix asked, a project's design) goes to their own Mate in the project, the one they opened last first, one never opened after the rest, and to none where they have none of their own; breaks: Ben presses Juno's design on the project's page and it opens on Mira's Mate, his colleague's, because he looked at hers last", () => {
  const mates = [
    { mateProjectId: "mira", mine: false, lastVisitedAt: "2026-12-27T12:00:00Z" },
    { mateProjectId: "juno", mine: true, lastVisitedAt: "2026-12-26T12:00:00Z" },
    { mateProjectId: "ben", mine: true },
    { mateProjectId: "ana", mine: true, lastVisitedAt: "2026-12-27T08:00:00Z" },
  ];
  expect(fixMateChoice(mates).map((mate) => mate.mateProjectId)).toEqual(["ana", "juno", "ben"]);
  expect(fixMateChoice(mates.slice(0, 1))).toEqual([]);
});
