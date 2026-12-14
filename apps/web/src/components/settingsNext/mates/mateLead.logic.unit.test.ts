import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { mateBehind, mateCurrent } from "~/design/project-settings-mates.fixtures";
import { mateUpdateQuestion } from "~/zerops/mateUpdate";

import {
  matePowerFailure,
  mateUpdateAnswer,
  mateUpdateOffer,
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

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | if (answer != null && loader !== undefined && state.phase !== "checking") { → if (false) {
it("SNM-LOADER: Under the release loader the version row reads the loader's record: a switch under way says it updates itself, the newest receipt's failed part is named with its why and a retry, what the next version waits on is said in a neutral tone with Update, and an organisation's hold is said with an Update that says it goes past the hold; breaks: a failed zcp part reads as a plain offer, or the row says nothing of why the Mate stays old", () => {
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
  ).toMatchObject({
    line: "Not updated: drain: a turn is running",
    tone: "muted",
    press: "update",
  });
  expect(mateVersionStanding({ ...idle, answer: loader({ policy: "hold" }) })).toMatchObject({
    line: "Not updated: held by the organisation",
    tone: "muted",
    press: "update-anyway",
  });
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | if (mark !== undefined) return { line: mark + holdWords, tone: "failed", dot: true }; → if (mark === "") return { line: mark + holdWords, tone: "failed", dot: true };
it("SNM-LOADERMARK: A version the loader judged bad and went back from is said as failed with the version the Mate stays on and no Update, whether or not the loader still lists it, and a transient one says it is tried again; a newer offer replaces it; breaks: the page offers 0.99.28 as available after its check failed, and Update presses for a version the loader never installs", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const bad = { version: mateBehind.latest, why: "marked bad", class: "bad-artifact" };
  const marked = (
    base: ExecutionEnvironmentUpdate,
    failed: Record<string, typeof bad & { until?: string }>,
  ) =>
    ({
      ...base,
      loader: {
        phase: "idle",
        policy: "auto",
        enabled: true,
        waiting: { mate: "marked bad: x" },
        requests: [],
        failed,
      },
    }) as ExecutionEnvironmentUpdate;
  const failedLine = `${mateBehind.latest} failed its check; staying on ${mateBehind.installed}`;
  expect(mateVersionStanding({ ...idle, answer: marked(mateBehind, { mate: bad }) })).toEqual({
    line: failedLine,
    tone: "failed",
    dot: true,
  });
  const notListed = { ...mateBehind, available: false, latest: mateBehind.installed };
  expect(mateVersionStanding({ ...idle, answer: marked(notListed, { mate: bad }) })).toEqual({
    line: `${mateBehind.latest} failed its check; staying on ${mateBehind.installed}`,
    tone: "failed",
    dot: true,
  });
  expect(
    mateVersionStanding({
      ...idle,
      answer: marked(notListed, { mate: { ...bad, until: "2026-12-13T21:00:00Z" } }),
    }).line,
  ).toBe(`${mateBehind.latest} failed; tries again later · staying on ${mateBehind.installed}`);
  expect(
    mateVersionStanding({
      ...idle,
      answer: marked(mateBehind, { mate: { ...bad, version: "0.0.1" } }),
    }),
  ).toMatchObject({ press: "update" });
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | const held = loader.policy === "hold"; → const held = false;
it("SNM-HOLDBOTH: Under an organisation's hold a bad version keeps the hold on its line, and a waiting reason other than the hold keeps the hold beside it; breaks: with the organisation's switch off the row forgets the hold once the loader marks a version bad", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const held = (over: Partial<NonNullable<ExecutionEnvironmentUpdate["loader"]>>) =>
    ({
      ...mateBehind,
      loader: { phase: "idle", policy: "hold", enabled: true, waiting: {}, requests: [], ...over },
    }) as ExecutionEnvironmentUpdate;
  expect(
    mateVersionStanding({
      ...idle,
      answer: held({
        waiting: { mate: "marked bad: x" },
        failed: { mate: { version: mateBehind.latest, why: "x", class: "bad-artifact" } },
      }),
    }),
  ).toEqual({
    line: `${mateBehind.latest} failed its check; staying on ${mateBehind.installed} · held by the organisation`,
    tone: "failed",
    dot: true,
  });
  expect(
    mateVersionStanding({
      ...idle,
      answer: held({ waiting: { mate: "drain: a turn is running" } }),
    }),
  ).toMatchObject({
    line: "Not updated: drain: a turn is running · held by the organisation",
    press: "update-anyway",
  });
});

// witness: apps/web/src/zerops/mateUpdate.ts | confirm: held ? "Update anyway" : "Update", → confirm: "Update",
it("SNM-HOLDASK: Updating past an organisation's hold asks in words that say so and confirms with Update anyway; breaks: a person overrides the organisation's hold without being told", () => {
  const ask = mateUpdateQuestion("Otto", "0.99.29", undefined, true);
  expect(ask.description).toContain(
    "Your organisation holds automatic updates; this updates Otto anyway, this once.",
  );
  expect(ask.confirm).toBe("Update anyway");
  expect(mateUpdateQuestion("Otto", "0.99.29").confirm).toBe("Update");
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

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | answer?.available === true && answer.latest !== "" && answer.latest !== answer.installed → answer?.available === true
// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | zcpOf(reportedOffer) === state.zcp; → reportedOffer.restart?.zcp === state.zcp;
it("SNM-LOADERZCP: Under the release loader a zcp-only release is offered as zcp alone, its press asks for zcp alone, and a second zcp-only release after a successful update is offered again; breaks: the row names the running Mate version as available, and after one update the next zcp release reads Up to date", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const zcpOnly = (latest: string) =>
    ({
      ...mateCurrent,
      available: true,
      latest: mateCurrent.installed,
      zcp: { installed: "9.427.0", latest, behind: true },
      loader: { phase: "idle", policy: "auto", enabled: true, waiting: {}, requests: [] },
    }) as ExecutionEnvironmentUpdate;
  expect(mateUpdateOffer(zcpOnly("9.428.0"))).toMatchObject({
    mate: null,
    targets: { zcp: "9.428.0" },
    available: "Zerops Control Plane 9.428.0 available",
  });
  expect(mateVersionStanding({ ...idle, answer: zcpOnly("9.428.0") })).toMatchObject({
    line: "Zerops Control Plane 9.428.0 available",
    press: "update",
  });
  const after = { phase: "updated", to: null, zcp: "9.428.0" } as const;
  expect(
    mateVersionStanding({ ...idle, state: after, answer: zcpOnly("9.428.0") }).press,
  ).toBeUndefined();
  expect(mateVersionStanding({ ...idle, state: after, answer: zcpOnly("9.429.0") })).toMatchObject({
    line: "Zerops Control Plane 9.429.0 available",
    press: "update",
  });
  const both = { ...zcpOnly("9.428.0"), latest: "0.99.37" } as ExecutionEnvironmentUpdate;
  expect(mateUpdateOffer(both)?.targets).toEqual({ mate: "0.99.37", zcp: "9.428.0" });
  expect(mateUpdateOffer(mateBehind)?.targets).toBeUndefined();
});

// witness: apps/web/src/zerops/mateUpdate.ts | if (loader !== undefined) { → if (false) {
it("SNM-LOADERASK: Under the release loader the confirmation names every component the press installs and promises no drain deadline: the loader waits on the Mate's work as long as it lasts, and a zcp-only update stops nothing; breaks: Update anyway installs zcp the dialog never named, or the dialog says the update is dropped after ten minutes while the loader installs it later", () => {
  const both = mateUpdateQuestion("Otto", "0.99.37", undefined, true, { zcp: "9.428.0" });
  expect(both.title).toBe("Update Otto to 0.99.37 and Zerops Control Plane 9.428.0?");
  expect(both.description).not.toContain("minutes, ");
  expect(both.description).toContain("waits for that work however long it takes");
  expect(both.confirm).toBe("Update anyway");
  const zcp = mateUpdateQuestion("Otto", null, undefined, false, { zcp: "9.428.0" });
  expect(zcp.title).toBe("Update Otto to Zerops Control Plane 9.428.0?");
  expect(zcp.description).toContain("without stopping any work");
  expect(mateUpdateQuestion("Otto", "0.99.37", undefined, false, {}).title).toBe(
    "Update Otto to 0.99.37?",
  );
  expect(mateUpdateQuestion("Otto", "0.99.37").description).toContain("within 10 minutes");
});
