import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { mateBehind, mateComputer, mateCurrent } from "~/design/project-settings-mates.fixtures";

import { resourceMeter } from "../resources.logic";
import { MateLeadCard } from "./MateLeadCard";
import {
  mateComputerReading,
  matePowerFailure,
  mateVersionRow,
  mateVersionStanding,
} from "./mateLead.logic";

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | press: "retry-check", → press: "retry-update",
it("SNM22: Mate settings answers each update action in the version row with its own retry", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const standing = mateVersionStanding({ ...idle, answer: mateCurrent });
  const live = { standing, link: "ready", hqVersion: "0.16.111", mayUpdate: true } as const;
  expect(mateVersionRow(live)).toMatchObject({
    title: "Mate 0.16.111",
    line: "Up to date",
    press: "check",
  });
  expect(
    mateVersionStanding({
      ...idle,
      state: { phase: "checking" },
      answer: mateCurrent,
      justChecked: true,
    }),
  ).toEqual({ line: "Checking for updates…", press: "check", busy: true });
  expect(
    mateVersionStanding({
      ...idle,
      state: { phase: "failed", action: "check", message: "Manifest unavailable." },
      answer: mateBehind,
      justChecked: true,
    }),
  ).toMatchObject({ line: "Couldn't check: Manifest unavailable.", press: "retry-check" });
  expect(
    mateVersionStanding({
      ...idle,
      state: { phase: "already-current" },
      answer: mateCurrent,
      justChecked: true,
    }),
  ).toMatchObject({ line: "Up to date · just checked", press: "check" });
  expect(mateVersionStanding({ ...idle, answer: mateBehind })).toMatchObject({
    line: "0.16.112 available",
    press: "update",
  });
  expect(
    mateVersionStanding({
      ...idle,
      state: { phase: "updating", to: mateBehind.latest },
      answer: mateBehind,
    }),
  ).toEqual({ line: "Updating to 0.16.112…", press: "update", busy: true });
  const failure = mateVersionStanding({
    ...idle,
    state: { phase: "failed", action: "update", message: "The new Mate couldn't start." },
    answer: mateBehind,
  });
  expect(failure).toMatchObject({
    line: "Update failed: The new Mate couldn't start. · 0.16.112 available",
    press: "retry-update",
  });
  const updated = mateVersionStanding({
    ...idle,
    state: { phase: "updated", to: mateBehind.latest },
    answer: mateBehind,
    justUpdated: true,
  });
  expect(
    mateVersionRow({ ...live, serverVersion: mateBehind.latest, standing: updated }),
  ).toMatchObject({ title: "Mate 0.16.112", line: "Up to date · just updated", press: "check" });
  expect(mateVersionRow({ ...live, standing: updated, mayUpdate: false }).press).toBeUndefined();
  expect(mateVersionRow({ ...live, standing: failure, recoveryReason: "Sign in again." })).toEqual({
    title: "Mate 0.16.111",
    line: "Sign in again.",
    tone: "failed",
  });
  const failed = {
    kind: "failed",
    id: "operation",
    failure: { step: "start", code: "fixture_stop", at: "2026-12-07T10:00:00Z", origin: "hq" },
  } as const;
  const startFailed = matePowerFailure(
    { kind: "mate_start", standing: failed, open: false },
    {
      kind: "none",
    },
  );
  expect(mateVersionRow({ ...live, failure: startFailed })).toMatchObject({
    line: "Start failed: HQ stopped it: fixture_stop",
    dot: true,
    disabled: true,
  });
  const restartFailed = matePowerFailure(undefined, failed);
  expect(mateVersionRow({ ...live, failure: restartFailed })).toMatchObject({
    line: "HQ stopped it: fixture_stop",
    dot: false,
    disabled: true,
  });
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | if (last !== undefined) return { kind: "last", usage: last }; → if (last !== undefined) return { kind: "live", usage: last };
it("SNM23: The Computer row distinguishes a live sample, its last sample, waiting, Off, Not read and a failed read", () => {
  const reads = [
    mateComputerReading({ link: "ready", usage: mateComputer, failed: false }),
    mateComputerReading({ link: "waiting", last: mateComputer, failed: false }),
    mateComputerReading({ link: "waiting", failed: false }),
    mateComputerReading({ link: "stopped", failed: false }),
    mateComputerReading({ link: "away", failed: false }),
    mateComputerReading({ link: "ready", failed: true }),
  ];
  expect(reads.map(({ kind }) => kind)).toEqual([
    "live",
    "last",
    "waiting",
    "off",
    "unread",
    "failed",
  ]);
  const href = "https://app.zerops.io/service/example";
  const cards = reads.map((computer) =>
    renderToStaticMarkup(
      createElement(MateLeadCard, {
        version: { title: "Mate", press: "check" },
        computer,
        computerUrl: href,
      }),
    ),
  );
  expect(cards[0]).toContain("CPU");
  expect(cards[0]).toContain(href);
  expect(cards[1]).toContain("0.59");
  expect(cards[2]?.match(/data-slot="skeleton"/gu)).toHaveLength(3);
  expect(cards[3]).toContain("Off");
  expect(cards[4]).toContain("Not read");
  expect(cards[5]).toContain("Try again");
  expect(cards[5]).not.toContain(href);
  const tones = [0.849, 0.85, 1].map((used) => resourceMeter({ used, limit: 1 }).tone);
  expect(tones).toEqual(["neutral", "warning", "danger"]);
});
