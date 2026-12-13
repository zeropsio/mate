import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { mateBehind, mateCurrent } from "~/design/project-settings-mates.fixtures";

import {
  matePowerFailure,
  mateUpdateAnswer,
  mateVersionRow,
  mateVersionStanding,
} from "./mateLead.logic";

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | press: "retry-check", → press: "retry-update",
it("SNM22: Mate settings answers each update action in the version row with its own retry", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const standing = mateVersionStanding({ ...idle, answer: mateCurrent });
  const live = { standing, link: "ready", version: "0.16.111", mayUpdate: true } as const;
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
  expect(mateVersionRow({ ...live, version: mateBehind.latest, standing: updated })).toMatchObject({
    title: "Mate 0.16.112",
    line: "Up to date · just updated",
    press: "check",
  });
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

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | if (automatic !== undefined && state.phase !== "checking") { → if (automatic !== undefined && state.phase === "checking") {
it("SNM39: Mate settings shows zcp's rolled-back update with its version and only a check, a broken updater with no retry, and a phase it does not know by zcp's name, offer or none; breaks: a rolled-back or broken Mate reads Up to date, or offers a retry zcp refuses", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const updater = (phase: string) =>
    ({
      ...mateCurrent,
      automatic: { protocol: 2, phase, runningVersion: "0.16.111", failedVersion: "0.16.112" },
    }) as const;
  expect(mateVersionStanding({ ...idle, answer: updater("rolled-back") })).toEqual({
    line: "Update to 0.16.112 rolled back",
    tone: "failed",
    dot: true,
    press: "check",
  });
  expect(mateVersionStanding({ ...idle, answer: updater("broken") })).toEqual({
    line: "Updates are broken here: ask Zerops",
    tone: "failed",
    dot: true,
  });
  expect(
    mateVersionStanding({
      ...idle,
      answer: { ...updater("judging"), latest: "0.16.112", available: true },
    }),
  ).toEqual({ line: "Updater: judging", tone: "muted", press: "check" });
  expect(mateVersionStanding({ ...idle, answer: updater("idle") })).toMatchObject({
    line: "Up to date",
  });
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | return live == null ? held : live.update; → return held ?? live?.update;
it("SNM-BACKWORD: A Mate that updated itself while its page stayed open is read by its new boot's own word once it is back, never by the word read while it was away, and its row stops saying it updates; breaks: the page says Updating for minutes after the Mate is back, until a reload", () => {
  const draining = {
    ...mateBehind,
    installed: mateCurrent.installed,
    automatic: {
      protocol: 2 as const,
      phase: "draining",
      runningVersion: "0.16.111",
      to: "0.16.112",
    },
  };
  const back = {
    ...mateCurrent,
    installed: "0.16.112",
    latest: "0.16.112",
    automatic: { protocol: 2 as const, phase: "idle", runningVersion: "0.16.112" },
  };
  const away = mateUpdateAnswer(null, draining);
  const returned = mateUpdateAnswer({ update: back }, draining);
  expect([away, returned]).toEqual([draining, back]);
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  expect(mateVersionStanding({ ...idle, answer: away })).toMatchObject({ busy: true });
  expect(mateVersionStanding({ ...idle, answer: away }).press).toBeUndefined();
  expect(mateVersionStanding({ ...idle, answer: returned })).toMatchObject({ press: "check" });
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | : { press: "stop-held", stops: held.conversationId }), → : { press: "update", stops: held.conversationId }),
it("SNM-HELD: Mate settings says in the version row what an update the Mate answered not now waits on, with the press that stops that turn, or Update again when its words name no turn; breaks: the row quietly offers the update again, and the person cannot tell or end what holds it", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const postponed = (why: string) =>
    ({
      ...mateBehind,
      automatic: {
        protocol: 2,
        phase: "postponed",
        runningVersion: mateBehind.installed,
        postponedSince: "2026-12-12T09:41:37Z",
        postponedWhy: why,
      },
    }) as const;
  expect(
    [
      postponed("crew-crew2-theo-1: Theo's turn hasn't finished"),
      postponed("mate did not prove idle before drain deadline"),
    ].map((answer) => mateVersionStanding({ ...idle, answer })),
  ).toEqual([
    {
      line: "Not updated: Theo's turn hasn't finished",
      tone: "update",
      press: "stop-held",
      stops: "crew-crew2-theo-1",
    },
    {
      line: "Not updated: mate did not prove idle before drain deadline",
      tone: "update",
      press: "update",
    },
  ]);
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | if (answer != null && loader !== undefined && offer !== null && state.phase !== "checking") { → if (false) {
it("SNM-LOADER: Under the release loader the version row reads the loader's record: a switch under way says it updates itself, the newest receipt's failed part is named with its why and a retry, what the next version waits on is said with Update, and an organisation's hold leaves Update beside the offer; breaks: a failed zcp part reads as a plain offer, or the row says nothing of why the Mate stays old", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const loader = (over: Partial<NonNullable<ExecutionEnvironmentUpdate["loader"]>> = {}) =>
    ({
      ...mateBehind,
      loader: { phase: "idle", policy: "auto", enabled: true, waiting: {}, requests: [], ...over },
    }) as ExecutionEnvironmentUpdate;
  expect(mateVersionStanding({ ...idle, answer: loader({ phase: "exiting" }) })).toMatchObject({
    line: "Updating itself…",
    busy: true,
  });
  expect(
    mateVersionStanding({
      ...idle,
      answer: loader({
        requests: [
          {
            id: "r-1",
            kind: "update",
            targets: ["mate", "zcp"],
            done: true,
            resolved: {},
            result: "partial",
            outcome: {
              mate: { state: "committed", version: "0.16.701" },
              zcp: { state: "failed", version: "9.428.0", why: "selfcheck failed" },
            },
          },
        ],
      }),
    }),
  ).toMatchObject({
    line: "Update failed: Zerops Control Plane 9.428.0: selfcheck failed",
    press: "retry-update",
  });
  expect(
    mateVersionStanding({
      ...idle,
      answer: loader({ waiting: { mate: "drain: a turn is running" } }),
    }),
  ).toMatchObject({ line: "Not updated: drain: a turn is running", press: "update" });
  expect(mateVersionStanding({ ...idle, answer: loader({ policy: "hold" }) })).toMatchObject({
    line: expect.stringContaining("automatic updates are on hold"),
    press: "update",
  });
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | press: answer?.loader === undefined ? "check" : undefined, → press: "check",
it("SNM-LOADERCHECK: Under the release loader an up-to-date row offers no Check for updates, while without it Check stays; breaks: a person presses a check that asks the old updater the loader no longer feeds", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const underLoader = {
    ...mateCurrent,
    loader: { phase: "idle", policy: "auto", enabled: true, waiting: {}, requests: [] },
  } as ExecutionEnvironmentUpdate;
  expect(mateVersionStanding({ ...idle, answer: underLoader })).toMatchObject({
    line: "Up to date",
    press: undefined,
  });
  expect(mateVersionStanding({ ...idle, answer: mateCurrent }).press).toBe("check");
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | (part.version === undefined || !offered(component) || part.version === offered(component)), → true,
it("SNM-STALEFAIL: Under the release loader a failed receipt is named only while the version it failed is still the one offered; once a newer one is offered the row offers it; breaks: an old failure stays on the row after the loader moved past it", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const failedAt = (version: string) =>
    ({
      ...mateBehind,
      loader: {
        phase: "idle",
        policy: "auto",
        enabled: true,
        waiting: {},
        requests: [
          {
            id: "r-1",
            kind: "update",
            targets: ["mate"],
            done: true,
            resolved: {},
            result: "failed",
            outcome: { mate: { state: "failed", version, why: "judge failed" } },
          },
        ],
      },
    }) as ExecutionEnvironmentUpdate;
  expect(mateVersionStanding({ ...idle, answer: failedAt(mateBehind.latest) })).toMatchObject({
    line: `Update failed: Mate ${mateBehind.latest}: judge failed`,
  });
  expect(mateVersionStanding({ ...idle, answer: failedAt("0.16.110") })).toMatchObject({
    line: `${mateBehind.latest} available`,
    press: "update",
  });
});
