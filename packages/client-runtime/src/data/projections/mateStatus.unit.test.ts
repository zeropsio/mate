import { expect, it } from "vite-plus/test";
import { mateStands, type MateStandsInput } from "./mate/mateStands.ts";
import { ThreadId, TurnId } from "@t3tools/contracts";

import { UNKNOWN_MATE_SIGN_IN } from "../../zerops/mateSignIn.ts";
import { mateStateChip, mateStoppedLine } from "./mate/mateStatus.ts";

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | words: words === error ? "its conversation holds the error" : words, → words,
it("PJ230: A Mate whose run broke off says one line on its menu row and its card, a spent provider budget apart from other errors and never a provider's raw error; breaks: the menu shows Payment Required: … where the card says out of credit", () => {
  const spent =
    "Payment Required: You have exhausted your budget. Please add funds to continue using the API.";
  const unknown = "The requested model is unavailable for this account.";
  for (const error of [spent, unknown, undefined]) {
    const line = mateStoppedLine({ errorLine: error }, "Mate");
    expect(line).toContain(failedChip({ errorLine: error }).detail);
    if (error !== undefined) expect(line).not.toContain(error);
  }
  expect(mateStoppedLine({ errorLine: spent }, "Mate")).not.toBe(
    mateStoppedLine({ errorLine: unknown }, "Mate"),
  );
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (interruption != null) { → if (interruption != null && error === undefined) {
it("PJ248: A Mate whose run a restart cut says that restart on its menu row and its card, apart from the error line the cut left and from a run that broke off with no reason told; breaks: the card says its conversation holds the error, or no reason reported, while HQ holds the restart (2026-12-08)", () => {
  const errorLine = "The Mate restarted. The run was cut and not continued.";
  const interruption = {
    turnId: TurnId.make("conversation/r/2"),
    restart: { cause: "restarted", at: "2026-11-16T22:16:57.620Z" },
    continuation: "manual",
  } as const;
  const cut = mateStoppedLine({ errorLine, interruption }, "Mate");
  expect(cut).toContain(failedChip({ errorLine, interruption }).detail);
  expect(cut).not.toBe(mateStoppedLine({ errorLine }, "Mate"));
  expect(cut).not.toBe(mateStoppedLine({ errorLine: undefined }, "Mate"));
});

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | input.automated ? ["stop"] : ["hand-over", "stop"] → keyRefused && !input.automated ? ["hand-over", "stop"] : ["stop"]
it("PJ-KEYDETAIL: The card and Settings name both ways back of a key without its project, the hand-over only where a person can be handed the Mate", () => {
  const standing = currentStanding({
    link: "key_refused",
    keyRefused: true,
    keyWithoutProject: true,
    allowed: ["hand-over", "stop"],
  });
  expect(standing.actions).toEqual(["hand-over", "stop"]);
  const chip = mateStateChip(standing, "Mate");
  expect(chip).toMatchObject({ label: "Can't connect", kind: undefined, cannotWork: true });
  expect(chip.detail).toBe(
    "This Mate's key has no access to its project. Give its key access to this project in Zerops again and the Mate reconnects on its own. If the key is gone, hand the Mate over: it gets a new one.",
  );
  const automated = mateStateChip(
    currentStanding({ link: "key_refused", keyWithoutProject: true, automated: true }),
    "Mate",
  );
  expect(automated.detail).toContain("delete the Mate in its settings");
  expect(automated.detail).not.toContain("hand the Mate over");
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | !(word === "stopped" && beside.automated) → true
it("PJ-KEYSTOPPED: A stopped Mate with a refused key offers its Start where nobody can be handed it, and its hand-over else; breaks: Settings says to start an automated Mate and offers nothing", () => {
  const chip = (automated: boolean) =>
    mateStateChip(currentStanding({ link: "key_refused", computer: "stopped", automated }), "Mate")
      .kind;
  expect([chip(true), chip(false)]).toEqual(["stopped", "zerops-key-refused"]);
});

const restart = { kind: "mate_restart", id: "op", phase: "accepted", at: "now", acceptedAt: "now" };
function failedChip(failedRun: NonNullable<ReturnType<typeof mateStands>["failedRun"]>) {
  return mateStateChip(currentStanding({}, failedRun), "Mate");
}

function currentStanding(
  change: Partial<MateStandsInput>,
  failedRun: ReturnType<typeof mateStands>["failedRun"] = null,
) {
  return mateStands({
    name: "Mate",
    act: null,
    link: "up",
    current: true,
    computer: "running",
    fresh: false,
    allowed: ["open", "restart", "stop", "update"],
    conversation: {
      known: true,
      signIn: UNKNOWN_MATE_SIGN_IN,
      asks: [],
      asksComplete: true,
      working: { line: null },
      main: { threadId: ThreadId.make("main"), pause: null, failedRun },
    },
    ...change,
  });
}

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | held && power.has(action) → false
it("PJ-RETURNED: A returned server ends Starting or Restarting while the open operation still holds power presses.", () => {
  for (const kind of ["mate_start", "mate_restart"]) {
    const returned = currentStanding({ operation: { ...restart, kind } });
    expect(mateStateChip(returned, "Mate").label).toBe("Working");
    expect(returned.actions).toEqual(["open"]);
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | failedUpdate: input.failedUpdate → failedUpdate: undefined
it("PJ-BESIDE: A failed update remains beside the current work.", () => {
  const failures = { failedUpdate: "mate 1.2" } as const;
  const standing = currentStanding(failures);
  expect(standing.beside).toMatchObject(failures);
  expect(mateStateChip(standing, "Mate")).toMatchObject({
    label: "Working",
    detail: expect.stringContaining("mate 1.2"),
    cannotWork: false,
  });
});

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | link === "down" || link === "never" → link === "never"
it("PJ-RELINK: During grace the Mate keeps working until HQ says its link is down.", () => {
  expect(
    (["up", "down"] as const).map((link) => mateStateChip(currentStanding({ link }), "Mate").label),
  ).toEqual(["Working", "Not answering"]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | (word === "key_refused" || word === "stopped") && beside.keyRefused → word === "key_refused"
it("PJ-KEYSTOP: A stopped computer with a refused key needs a hand-over before Start.", () => {
  for (const computer of ["running", "stopped"] as const) {
    const standing = currentStanding({ link: "key_refused", computer });
    expect(mateStateChip(standing, "Mate")).toMatchObject({
      kind: "zerops-key-refused",
      label: computer === "stopped" ? "Stopped" : "Can't connect",
      detail: expect.stringContaining("Zerops refused its key"),
    });
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | actor: input.actor, → actor: undefined,
it("PJ-ACTMAKER: A failed restart names the person who asked for it beside the current work.", () => {
  const operation = {
    ...restart,
    failure: { step: "restart", code: "process_failed", at: "now", origin: "hq" },
  } as const;
  const standing = currentStanding({ operation, actor: "Operator" });
  const chip = mateStateChip(standing, "Mate", { kind: "restart-failed", text: "Restart failed." });
  expect(chip.detail).toContain("Operator");
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | return "moved-away"; → return undefined;
it("PJ-AWAYCHIP: A Mate whose project another organization has now carries that reason on its row, so no row offers a repair.", () => {
  expect(mateStateChip(currentStanding({ link: "elsewhere" }), "Mate")).toMatchObject({
    label: "Moved away",
    kind: "moved-away",
    cannotWork: true,
  });
});
