import { expect, it } from "vite-plus/test";

import { hqCardView } from "./ZeropsHqCard.logic";

const input = { admin: false, structure: null, online: undefined, time: () => "" } as const;

// witness: apps/web/src/components/zerops/ZeropsHqCard.logic.ts | standing.kind === "refused" && standing.reason === "expired-session" ? "sign-in-again" : null → null
it("MN-SIGNINAGAIN: HQ refusing the person's sign-in offers Sign in again on its row, and a refused access or a reload offers no press and does not read as a refused sign-in; breaks: a stale sign-in HQ refuses is a dead end with no way out", () => {
  const refused = (reason: "expired-session" | "forbidden" | "refused") =>
    hqCardView({ ...input, standing: { kind: "refused", reason } });
  expect(
    [refused("expired-session"), refused("forbidden"), refused("refused")].map((view) => [
      view.state?.word,
      view.press,
    ]),
  ).toEqual([
    ["Refused your sign-in", "sign-in-again"],
    ["Refused your access", null],
    ["Not read", null],
  ]);
  expect(hqCardView({ ...input, standing: { kind: "healthy" } }).press).toBeNull();
});

// witness: apps/web/src/components/zerops/ZeropsHqCard.logic.ts | parts.git === "opening" → parts.git === "open"
it("MN-HQGITOPENING: an admin reads HQ's repositories still opening as a trouble that needs attention, and open repositories add none; breaks: HQ serving while its Git can't be reached reads as Running", () => {
  const admin = (git: "open" | "opening") =>
    hqCardView({ ...input, admin: true, standing: { kind: "healthy", parts: { db: "up", git } } });
  expect(
    [admin("opening"), admin("open")].map((view) => [view.state?.word, view.troubles]),
  ).toEqual([
    [
      "Needs attention",
      ["HQ's repositories are still opening, so code can't be pushed or read yet."],
    ],
    ["Running", []],
  ]);
});
