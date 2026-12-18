import { expect, it } from "vite-plus/test";
import { TurnId } from "@t3tools/contracts";

import { UNKNOWN_MATE_SIGN_IN } from "../../zerops/mateSignIn.ts";
import { mateRestartWords, mateStateChip, mateStoppedLine } from "./mate/mateStatus.ts";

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

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (interruption.restart.restored === true) return `${name} was restored from a backup`; → if (interruption.restart.restored === undefined) return "";
it("PJ-RESTORED: A Mate booted on its backup after its disk was lost says it was restored from a backup, never that it restarted; breaks: a person whose Mate came back from a backup reads a plain restart and never learns what came back", () => {
  const interruption = {
    turnId: TurnId.make("conversation/r/2"),
    restart: { cause: "restarted", at: null },
    continuation: "manual",
  } as const;
  expect(
    mateRestartWords("Anya", {
      ...interruption,
      restart: { ...interruption.restart, restored: true },
    }),
  ).toBe("Anya was restored from a backup");
  expect(mateRestartWords("Anya", interruption)).toBe("Anya restarted");
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (updateFailed === true) { → if (updateFailed === true && connection === "updating") {
it("PJ254: A running Mate whose last automatic update failed says Update failed and asks for attention, and a stopped one says it is stopped; breaks: a Mate HQ records a failed update reads calm", () => {
  const failed = mateStateChip({ ...auto, updateFailed: true });
  expect([failed.label, failed.needsAttention]).toEqual(["Update failed", true]);
  expect(
    mateStateChip({ ...auto, running: false, stop: "stopped", updateFailed: true }).label,
  ).not.toBe("Update failed");
});
