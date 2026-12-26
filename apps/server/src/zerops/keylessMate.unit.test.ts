import { expect, it } from "@effect/vitest";

import { mateStage, type MateStage } from "./mateStage.ts";
import type { HqStanding } from "./ZeropsHqLink.ts";
import { gitAccessOf, setupDocument, standUpWaitOf } from "./zeropsSetupSteps.ts";

// witness: apps/server/src/zerops/mateStage.ts | if (!input.keyHeld) return "unclaimed"; → if (input.keyHeld) return "unclaimed";
it("RH21: A Mate whose container holds no key stands unclaimed, waiting for its owner, until a link HQ welcomed is up; with a key it is linking, or refused once HQ refused that key; breaks: a pooled Mate waiting for its owner reads as linking or refused, or a claimed one as still waiting", () => {
  const notLinked: HqStanding = { kind: "not-linked" };
  const refused: HqStanding = { kind: "not-linked", refusal: "key_refused" };
  const linked: HqStanding = { kind: "linked" };
  const cases: ReadonlyArray<readonly [boolean, HqStanding, MateStage]> = [
    [false, notLinked, "unclaimed"],
    [false, refused, "unclaimed"],
    [true, notLinked, "linking"],
    [true, refused, "refused"],
    [true, linked, "mate"],
  ];
  for (const [keyHeld, standing, stage] of cases) {
    expect(mateStage({ keyHeld, standing }), `${keyHeld} ${standing.kind}`).toBe(stage);
  }
});

// witness: apps/server/src/zerops/zeropsSetupSteps.ts | if (hq.kind === "linked") return undefined; → if (hq.kind !== "linked") return undefined;
it("RH22: A Mate made to stand itself up whose container holds no key yet says its stand-up waits, not linked, with HQ's refusal as the code once HQ refused its key; breaks: a pooled Mate waiting for its owner says nothing of why its stand-up has not started", () => {
  const standUpOf = (standing: HqStanding) =>
    setupDocument({
      now: "2026-12-08T12:00:00Z",
      startedAt: "2026-12-08T11:59:00Z",
      git: { state: "waiting" },
      status: undefined,
      requestedBy: undefined,
      standUpWait: standUpWaitOf(standing),
      signinAt: undefined,
      record: undefined,
      standUpTurn: undefined,
      standUpProcessGone: false,
      sectionTurn: undefined,
    }).steps.find((step) => step.id === "standup");
  expect(standUpOf({ kind: "not-linked" })).toEqual({
    id: "standup",
    state: "waiting",
    at: "",
    reason: "not_linked",
  });
  expect(standUpOf({ kind: "not-linked", refusal: "key_refused" })).toEqual({
    id: "standup",
    state: "waiting",
    at: "",
    reason: "not_linked",
    code: "key_refused",
  });
});

// witness: apps/server/src/zerops/zeropsSetupSteps.ts | if (at !== undefined) return { state: "done", at }; → if (at !== undefined && standing.kind === "linked") return { state: "done", at };
it("RH-GITLINK: The setup's Git step is done from the Mate's first link to HQ and stays done when the link drops; before it, it waits, says refused with HQ's reason once HQ refused the key, and not linked after 30 seconds; breaks: a new Mate's page waits for a Git access it already has, or takes it back at a dropped link", () => {
  const at = "2026-12-26T22:00:00Z";
  const linked: HqStanding = { kind: "linked" };
  const dropped: HqStanding = { kind: "not-linked" };
  const refused: HqStanding = { kind: "not-linked", refusal: "key_refused" };
  expect(gitAccessOf(linked, at, 1_000)).toEqual({ state: "done", at });
  expect(gitAccessOf(dropped, at, 60_000)).toEqual({ state: "done", at });
  expect(gitAccessOf(dropped, undefined, 1_000)).toEqual({ state: "waiting" });
  expect(gitAccessOf(refused, undefined, 1_000)).toEqual({
    state: "failed",
    reason: "refused",
    code: "key_refused",
  });
  expect(gitAccessOf(dropped, undefined, 30_000)).toEqual({
    state: "failed",
    reason: "not_linked",
  });
});

// witness: apps/server/src/zerops/zeropsSetupSteps.ts | if (facts.record === "unread") return { id: "standup", state: "unknown", at: "" }; → if (facts.record === "unread") return { id: "standup", state: "waiting", at: "" };
it("RH-STANDUPUNREAD: A Mate that cannot read its stand-up record now says its stand-up is unknown, not waiting, and says waiting again once the record reads as none; breaks: a Mate whose database read failed shows its stand-up as pending, as if nobody had started it", () => {
  const standUpOf = (record: "unread" | undefined) =>
    setupDocument({
      now: "2026-12-11T12:00:00Z",
      startedAt: "2026-12-11T11:59:00Z",
      git: { state: "waiting" },
      status: undefined,
      requestedBy: undefined,
      standUpWait: undefined,
      signinAt: undefined,
      record,
      standUpTurn: undefined,
      standUpProcessGone: false,
      sectionTurn: undefined,
    }).steps.find((step) => step.id === "standup");
  expect(standUpOf("unread")).toEqual({ id: "standup", state: "unknown", at: "" });
  expect(standUpOf(undefined)).toEqual({ id: "standup", state: "waiting", at: "" });
});
