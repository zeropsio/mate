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
