import { expect, it } from "vite-plus/test";

import { releasePressState, valueRowWords } from "./releaseSheet.logic.ts";

const free = {
  running: false,
  reading: false,
  gate: { allowed: true } as const,
  versionError: undefined,
  lacking: [],
};
const kindOf = (over: Partial<Parameters<typeof releasePressState>[0]>) =>
  releasePressState({ ...free, ...over }).kind;

// witness: apps/web/src/zerops/releaseSheet.logic.ts |   if (input.reading) return { kind: "awaits-review" }; →   if (input.reading) return { kind: "held", why: "Checking what can be released…" };
it("CDS-RELEASE-WAITS: A release pressed while its candidate's review or HQ's plan is still read waits for them and goes, and one the review refuses is held with HQ's reason; breaks: Release slid seconds after its sheet opened, held while the plan was read, and lost", () => {
  expect([
    kindOf({}),
    kindOf({ reading: true }),
    kindOf({ gate: { allowed: false, reason: "HQ's review of the release blocks it." } }),
  ]).toEqual(["ready", "awaits-review", "held"]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |   if (input.running) return { kind: "on-its-way" }; →   if (input.running && input.reading) return { kind: "on-its-way" };
it("CDS-RELEASE-ONCE: While a release of the review is on its way no other can be pressed; breaks: a second slide sends a second release and replaces the running one's state", () => {
  expect(kindOf({ running: true })).toBe("on-its-way");
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | step.readers.filter((reader) => reader !== step.holder) → []
it("CDS-RELEASE-VALUE-VAULT: A value Production lacks says whose vault it goes in, and which other service reads it there; breaks: a value meant for one app is saved where another reads it", () => {
  const vaultOf = (holder: string | null, readers: ReadonlyArray<string>) =>
    valueRowWords({ id: "x", key: "KEY", holder, readers, write: { kind: "none" } }).vault;
  expect([
    vaultOf(null, ["web", "api"]),
    vaultOf("api", ["api"]),
    vaultOf("api", ["api", "web"]),
  ]).toEqual(["Shared vault", "api vault", "api vault, web reads it too"]);
});
