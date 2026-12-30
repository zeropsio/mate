import { expect, it } from "vite-plus/test";
import { mateStands, type MateStandsInput } from "./mate/mateStands.ts";
import { ThreadId, TurnId } from "@t3tools/contracts";

import { UNKNOWN_MATE_SIGN_IN } from "../../zerops/mateSignIn.ts";
import { NO_CONTAINER_LINE } from "../../zerops/candidates.ts";
import { mateKeyRefusedLine } from "../../zerops/candidates.ts";
import { mateStateChip, mateStoppedLine } from "./mate/mateStatus.ts";

const auto = {
  name: "Auto",
  operation: undefined,
  stop: undefined,
  running: true,
  working: false,
  needsInput: false,
  signIn: UNKNOWN_MATE_SIGN_IN,
} as const;

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | words: words === error ? "its conversation holds the error" : words, → words,
it("PJ230: A Mate whose run broke off says one line on its menu row and its card, a spent provider budget apart from other errors and never a provider's raw error; breaks: the menu shows Payment Required: … where the card says out of credit", () => {
  const spent =
    "Payment Required: You have exhausted your budget. Please add funds to continue using the API.";
  const unknown = "The requested model is unavailable for this account.";
  for (const error of [spent, unknown, undefined]) {
    const line = mateStoppedLine({ errorLine: error }, auto.name);
    expect(mateStateChip({ ...auto, failedRun: { errorLine: error } }).row?.text).toBe(line);
    if (error !== undefined) expect(line).not.toContain(error);
  }
  expect(mateStoppedLine({ errorLine: spent }, auto.name)).not.toBe(
    mateStoppedLine({ errorLine: unknown }, auto.name),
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
  const cut = mateStoppedLine({ errorLine, interruption }, auto.name);
  expect(mateStateChip({ ...auto, failedRun: { errorLine, interruption } }).row?.text).toBe(cut);
  expect(cut).not.toBe(mateStoppedLine({ errorLine }, auto.name));
  expect(cut).not.toBe(mateStoppedLine({ errorLine: undefined }, auto.name));
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | operation.label ?? OPERATION_LABELS → OPERATION_LABELS
it("PJ-MATECHANGEWORD: A Mate HQ stops, starts or renames says that work on its page, as its menu row does, and a failed one which it was; breaks: the page of a Mate being stopped says Updating settings", () => {
  const chip = (operation: { kind: string; label: string; text: string }) =>
    mateStateChip({ ...auto, operation });
  expect([
    chip({ kind: "mate-changing", label: "Stopping…", text: "Stopping…" }).label,
    chip({ kind: "mate-change-failed", label: "Stop failed", text: "Stop failed · why" }).label,
  ]).toEqual(["Stopping…", "Stop failed"]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (updateFailed === true) { → if (updateFailed === true && connection === "updating") {
it("PJ254: A running Mate whose last automatic update failed says Update failed and asks for attention, and a stopped one says it is stopped; breaks: a Mate HQ records a failed update reads calm", () => {
  const failed = mateStateChip({ ...auto, updateFailed: true });
  expect([failed.label, failed.needsAttention]).toEqual(["Update failed", true]);
  expect(
    mateStateChip({ ...auto, running: false, stop: "stopped", updateFailed: true }).label,
  ).not.toBe("Update failed");
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | "setting-up": "Coming up…", → "setting-up": undefined,
it("PJ-SETTINGUP: A Mate whose computer Set up Mate is making says Coming up on its page, as its menu row does, not Not answering or No computer; breaks: the page reads Not answering while its menu row counts Coming up (Karel 12-21)", () => {
  const chip = mateStateChip({
    ...auto,
    running: false,
    connection: "not-answering",
    noContainer: true,
    operation: { kind: "setting-up", text: "Starting Gone's computer…" },
  });
  expect([chip.label, chip.row?.text]).toEqual(["Coming up…", "Starting Gone's computer…"]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (keyRefused === true) { → if (keyRefused === true && updateFailed === undefined) {
it("PJ-KEYREFUSED: A Mate whose key Zerops refused says Can't connect and that Zerops refused its key on its menu row and its page; breaks: it says Needs sign-in or Update failed where only a new key helps", () => {
  const chip = mateStateChip({ ...auto, keyRefused: true, updateFailed: true });
  expect([chip.label, chip.kind, chip.row?.text, chip.needsAttention]).toEqual([
    "Can't connect",
    "zerops-key-refused",
    mateKeyRefusedLine(),
    true,
  ]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (noContainer === true) { → if (noContainer === true && connection === undefined && stop === undefined) {
it("PJ-NOCOMPUTER: A Mate with no computer says No computer and This Mate has no computer yet. on its menu row and its page, whatever presence, stop or sign-in its last computer left; breaks: a Mate whose zcp service was deleted reads Not answering or Stopped on its row while its card says it has no computer (Karel 12-21)", () => {
  for (const left of [
    { connection: "not-answering" },
    { stop: "stopped" },
    { running: false },
    { updateFailed: true },
    {},
  ] as const) {
    const chip = mateStateChip({ ...auto, ...left, noContainer: true });
    expect([chip.label, chip.kind, chip.row?.text, chip.canWork.kind]).toEqual([
      "No computer",
      "no-container",
      NO_CONTAINER_LINE,
      "no-container",
    ]);
  }
  expect(mateStateChip({ ...auto, connection: "not-answering" }).label).toBe("Not answering");
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (movedAway === true) { → if (movedAway === true && noContainer !== true) {
it("PJ-MOVEDMATE: A Mate whose project another organization has says Moved away, asks for nobody's attention and says where it is, whatever it last read here; breaks: it reads No computer or Can't connect and offers Set up Mate", () => {
  const chip = mateStateChip({
    ...auto,
    running: false,
    connection: "not-answering",
    noContainer: true,
    keyRefused: true,
    movedAway: true,
  });
  expect([chip.label, chip.kind, chip.row?.text, chip.needsAttention === true]).toEqual([
    "Moved away",
    "moved-away",
    "In another organization now.",
    false,
  ]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | keyWithoutProject ? line : → false ? line :
it("PJ-KEYDETAIL: Settings explains a key without its project and clears the reason when access returns", () => {
  const chip = mateStateChip({ ...auto, keyRefused: true, keyWithoutProject: true });
  const reason = "This Mate's key has no access to its project.";
  expect([chip.detail, chip.row?.text]).toEqual([reason, reason]);
  expect(mateStateChip(auto).detail).not.toBe(reason);
});

const restart = { kind: "mate_restart", id: "op", phase: "accepted", at: "now", acceptedAt: "now" };
function currentStanding(change: Partial<MateStandsInput>) {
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
      main: {
        threadId: ThreadId.make("main"),
        working: true,
        pause: null,
        failedRun: null,
        line: null,
      },
    },
    ...change,
  });
}

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | held && power.has(action) → false
it("PJ-RETURNED: A returned server ends Starting or Restarting while the open operation still holds power presses.", () => {
  for (const kind of ["mate_start", "mate_restart"]) {
    const returned = currentStanding({ operation: { ...restart, kind } });
    expect(returned.label).toBe("Working");
    expect(returned.actions).toEqual(["open"]);
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | failedUpdate: input.failedUpdate → failedUpdate: undefined
it("PJ-BESIDE: A failed update and a failed Stage remain beside the current work.", () => {
  const failures = { failedUpdate: "mate 1.2", workFailures: ["stage"] } as const;
  expect(currentStanding(failures)).toMatchObject({ label: "Working", beside: failures });
});

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | link === "down" || link === "never" → link === "never"
it("PJ-RELINK: During grace the Mate keeps working until HQ says its link is down.", () => {
  expect((["up", "down"] as const).map((link) => currentStanding({ link }).label)).toEqual([
    "Working",
    "Not answering",
  ]);
});
