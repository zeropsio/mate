import { expect, it } from "@effect/vitest";

import {
  abandonVerdict,
  answersStarting,
  cancelCommits,
  commitVerdict,
  exitVerdict,
  loaderReadiness,
  schemaGeneration,
} from "./mateLoaderSwitch.ts";

const facts = { own: "12.ab12cd34.a", asked: "12.ab12cd34.a", dark: true, abandoned: false };

// witness: apps/server/src/zerops/mateLoaderSwitch.ts | return input.dark ? { kind: "act" } : { kind: "done" }; → return { kind: "act" };
it("RH-COMMIT: The loader's commit acts once on its own dark candidate, answers again once committed, and is refused for another attempt or after an abandon; breaks: a repeated commit on recovery drops a snapshot or re-opens twice, or another attempt's commit opens this server", () => {
  expect(commitVerdict(facts)).toEqual({ kind: "act" });
  expect(commitVerdict({ ...facts, dark: false })).toEqual({ kind: "done" });
  expect(commitVerdict({ ...facts, asked: "13.ab12cd34.b" })).toMatchObject({ kind: "refuse" });
  expect(commitVerdict({ ...facts, abandoned: true })).toMatchObject({ kind: "refuse" });
  expect(commitVerdict({ ...facts, own: undefined })).toMatchObject({ kind: "refuse" });
});

// witness: apps/server/src/zerops/mateLoaderSwitch.ts | return input.dark ? { kind: "act" } : { kind: "refuse", why: "committed: its migration stands" }; → return { kind: "act" };
it("RH-ABANDON: An abandon acts only on its own attempt while dark and is refused once committed, so a committed migration is never restored away; breaks: a late abandon after the commit puts the old database back under written work", () => {
  expect(abandonVerdict(facts)).toEqual({ kind: "act" });
  expect(abandonVerdict({ ...facts, dark: false })).toMatchObject({ kind: "refuse" });
  expect(abandonVerdict({ ...facts, abandoned: true })).toEqual({ kind: "done" });
  expect(abandonVerdict({ ...facts, asked: "13.ab12cd34.b" })).toMatchObject({ kind: "refuse" });
});

const exit = {
  ownBootId: "boot-1",
  askedBootId: "boot-1",
  drainHeld: true,
  latched: undefined,
  askedAttempt: "14.ab12cd34.b",
};

// witness: apps/server/src/zerops/mateLoaderSwitch.ts | return input.latched === input.askedAttempt → return input.latched !== null
it("RH-EXITATTEMPT: Protocol 3's exit latches for the switch's attempt; the same attempt hears exiting again, another attempt or a stale boot is refused; breaks: a retried switch of another attempt believes this server exits for it", () => {
  expect(exitVerdict(exit)).toEqual({ exiting: true });
  expect(exitVerdict({ ...exit, latched: "14.ab12cd34.b" })).toEqual({ exiting: true });
  expect(exitVerdict({ ...exit, latched: "15.ab12cd34.a" })).toMatchObject({ exiting: false });
  expect(exitVerdict({ ...exit, latched: null })).toMatchObject({ exiting: false });
  expect(exitVerdict({ ...exit, askedBootId: "boot-0" })).toMatchObject({ exiting: false });
  expect(exitVerdict({ ...exit, drainHeld: false })).toMatchObject({ exiting: false });
});

// witness: apps/server/src/zerops/mateLoaderSwitch.ts | dark && !url.startsWith(UPDATE_ROUTE_PREFIX); → dark;
it("RH-DARK: A dark candidate answers starting to every request but the loader's own routes, and a committed server to none; breaks: the loader cannot judge or commit the candidate, or a person reaches a server nobody committed", () => {
  expect(answersStarting(true, "/api/mate/update/readiness")).toBe(false);
  expect(answersStarting(true, "/api/mate/update/commit")).toBe(false);
  expect(answersStarting(true, "/ws")).toBe(true);
  expect(answersStarting(true, "/")).toBe(true);
  expect(answersStarting(false, "/ws")).toBe(false);
});

// witness: apps/server/src/zerops/mateLoaderSwitch.ts | exit: typeof input.exitAttempt === "string" ? { attempt: input.exitAttempt } : null, → exit: null,
it("RH-READY3: Readiness under the loader names its phase, attempt, latched exit and one schema number that rises with either chain; breaks: the loader cannot tell a candidate from a committed server or which switch an exit belongs to", () => {
  expect(
    loaderReadiness({
      attempt: "12.ab12cd34.a",
      dark: true,
      exitAttempt: undefined,
      schema: 41007,
    }),
  ).toEqual({
    loader: 3,
    phase: "candidate",
    attempt: "12.ab12cd34.a",
    exit: null,
    schema: 41007,
  });
  expect(
    loaderReadiness({
      attempt: "12.ab12cd34.a",
      dark: false,
      exitAttempt: "14.ab12cd34.b",
      schema: 1,
    }),
  ).toMatchObject({ phase: "committed", exit: { attempt: "14.ab12cd34.b" } });
  expect(schemaGeneration({ main: 41, engine: 8 })).toBeGreaterThan(
    schemaGeneration({ main: 41, engine: 7 }),
  );
  expect(schemaGeneration({ main: 42, engine: 0 })).toBeGreaterThan(
    schemaGeneration({ main: 41, engine: 999 }),
  );
});

// witness: apps/server/src/zerops/mateLoaderSwitch.ts |   if (input.dark && input.committing === true) return { kind: "await" }; →   if (false) return { kind: "await" };
it("RH-COMMITDUP: A commit repeated while the first is under way awaits the first one's result instead of answering committed at once; breaks: the loader records a commit whose snapshot drop then failed, and the candidate stays dark under a committed record", () => {
  expect(commitVerdict({ ...facts, committing: true })).toEqual({ kind: "await" });
  expect(commitVerdict({ ...facts, dark: false, committing: true })).toEqual({ kind: "done" });
});

// witness: apps/server/src/zerops/mateLoaderSwitch.ts | }): boolean => input.candidate && input.attempt === undefined; → }): boolean => input.candidate;
it("RH-CANCELMANAGED: zcp's cancel commits only zcp's own candidate, never one the release loader started; breaks: an old zcp's cancel opens a candidate the loader has not judged, beside its pending abandon", () => {
  expect(cancelCommits({ candidate: true, attempt: undefined })).toBe(true);
  expect(cancelCommits({ candidate: true, attempt: "12.ab12cd34.a" })).toBe(false);
  expect(cancelCommits({ candidate: false, attempt: undefined })).toBe(false);
});
