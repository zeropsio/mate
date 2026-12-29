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
    line: "Start failed: It stopped: fixture_stop",
    dot: true,
    disabled: true,
  });
  const restartFailed = matePowerFailure(undefined, failed);
  expect(mateVersionRow({ ...live, failure: restartFailed })).toMatchObject({
    line: "It stopped: fixture_stop",
    dot: false,
    disabled: true,
  });
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | return live == null ? held : live.update; → return held ?? live?.update;
it("SNM-BACKWORD: A Mate that updated itself while its page stayed open is read by its new boot's own word once it is back, never by the word read while it was away, and its row stops saying it updates; breaks: the page says Updating for minutes after the Mate is back, until a reload", () => {
  const loader = (phase: "exiting" | "idle") => ({
    phase,
    policy: "auto" as const,
    enabled: true,
    waiting: {},
    requests: [],
  });
  const switching = { ...mateBehind, installed: mateCurrent.installed, loader: loader("exiting") };
  const back = {
    ...mateCurrent,
    installed: "0.16.112",
    latest: "0.16.112",
    loader: loader("idle"),
  };
  const away = mateUpdateAnswer(null, switching);
  const returned = mateUpdateAnswer({ update: back }, switching);
  expect([away, returned]).toEqual([switching, back]);
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  expect(mateVersionStanding({ ...idle, answer: away })).toMatchObject({ busy: true });
  expect(mateVersionStanding({ ...idle, answer: away }).press).toBeUndefined();
  expect(mateVersionStanding({ ...idle, answer: returned })).toMatchObject({ line: "Up to date" });
  expect(mateVersionStanding({ ...idle, answer: returned }).busy).toBeUndefined();
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | return { ...heldStanding, line: heldStanding.line + holdWords }; → return { line: heldStanding.line + holdWords };
it("SNM-HELD: Under the release loader, an update waiting on a conversation's turn or its question to the person says so in the version row with Open it for that conversation in its line and Update as its press, and a person's Update that waits says what it waits on with Open it; a wait on anything else is said as the loader says it, with Update; breaks: Open it takes Update's place, so no update can be ordered for when the work ends, or an ordered update reads Updating while it waits, with no way to the conversation it waits on", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const waiting = (mate: string) =>
    ({
      ...mateBehind,
      loader: { phase: "idle", policy: "auto", enabled: true, waiting: { mate }, requests: [] },
    }) as ExecutionEnvironmentUpdate;
  expect(
    [
      waiting("busy: crew-crew2-theo-1: active run"),
      waiting("busy: 6f1c2d9e-aaaa-bbbb-cccc-0123456789ab: open request"),
      waiting("busy: crew-crew2-theo-1: unresponsive run"),
      waiting("busy: mate did not prove idle"),
    ].map((answer) => mateVersionStanding({ ...idle, answer })),
  ).toEqual([
    {
      line: "Not updated: a turn hasn't finished",
      tone: "update",
      press: "update",
      opens: "crew-crew2-theo-1",
    },
    {
      line: "Not updated: a question waits for an answer",
      tone: "update",
      press: "update",
      opens: "6f1c2d9e-aaaa-bbbb-cccc-0123456789ab",
    },
    {
      line: "Not updated: a turn stopped answering",
      tone: "update",
      press: "update",
      opens: "crew-crew2-theo-1",
    },
    { line: "Not updated: busy: mate did not prove idle", tone: "muted", press: "update" },
  ]);
  const ordered = { phase: "updating", to: mateBehind.latest } as const;
  expect(
    [waiting("busy: crew-crew2-theo-1: active run"), waiting("busy: mate did not prove idle")].map(
      (answer) =>
        mateVersionStanding({ state: ordered, answer, justChecked: false, justUpdated: false }),
    ),
  ).toEqual([
    {
      line: `Update to ${mateBehind.latest} waits: a turn hasn't finished`,
      tone: "update",
      press: "update",
      busy: true,
      opens: "crew-crew2-theo-1",
    },
    { line: `Updating to ${mateBehind.latest}…`, press: "update", busy: true },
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

// witness: apps/web/src/zerops/mateUpdate.ts | const confirm = held ? "Update anyway" : "Update"; → const confirm = "Update";
it("SNM-HOLDASK: Updating past an organisation's hold asks in words that say so and confirms with Update anyway; breaks: a person overrides the organisation's hold without being told", () => {
  const ask = mateUpdateQuestion("Otto", "0.99.29", true);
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

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | version === undefined || !offered(component) || version === offered(component) → true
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
  const both = mateUpdateQuestion("Otto", "0.99.37", true, { zcp: "9.428.0" });
  expect(both.title).toBe("Update Otto to 0.99.37 and Zerops Control Plane 9.428.0?");
  expect(both.description).not.toContain("minutes, ");
  expect(both.description).toContain("waits for that work however long it takes");
  expect(both.confirm).toBe("Update anyway");
  const zcp = mateUpdateQuestion("Otto", null, false, { zcp: "9.428.0" });
  expect(zcp.title).toBe("Update Otto to Zerops Control Plane 9.428.0?");
  expect(zcp.description).toContain("without stopping any work");
  expect(mateUpdateQuestion("Otto", "0.99.37", false, {}).title).toBe("Update Otto to 0.99.37?");
  expect(mateUpdateQuestion("Otto", "0.99.37").description).toContain("within 10 minutes");
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | if (/server answered \d+|serves on without exiting/u.test(why)) → if (/server answered \d+/u.test(why))
it("SNM-EXITCUT: An update whose switch the Mate's exit cut (the loader read a broken line, no answer) says in plain words that the Mate stopped before it confirmed the switch and still runs its version, with Try again; one the Mate really refused, by its answer or by serving on after a broken line, says it was not ready to switch, and one that neither stopped nor answered says so; never the loader's transport error; breaks: Settings shows a person 'the serving Mate refused the exit: Post … connection reset by peer'", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  const failed = (why: string, component = "mate") =>
    mateVersionStanding({
      ...idle,
      answer: {
        ...mateBehind,
        zcp: { installed: "9.4.0", latest: "0.16.112", behind: true },
        loader: {
          phase: "idle",
          policy: "auto",
          enabled: true,
          waiting: {},
          requests: [
            {
              id: "r-1",
              kind: "update",
              targets: [component],
              done: true,
              resolved: { [component]: "0.16.112" },
              result: "failed",
              outcome: { [component]: { state: "failed", version: "0.16.111", why } },
            },
          ],
        },
      } as ExecutionEnvironmentUpdate,
    });
  expect(
    failed(
      'the serving Mate refused the exit: Post "http://127.0.0.1:3773/api/mate/update/exit": read tcp 127.0.0.1:51234->127.0.0.1:3773: read: connection reset by peer',
    ),
  ).toMatchObject({
    line: "Update failed: Mate 0.16.112 stopped before it confirmed the switch; it still runs 0.16.111",
    press: "retry-update",
  });
  expect(
    failed(
      'the serving Mate refused the exit: server answered 409: {"why":"no drain holds admission closed"}',
    ),
  ).toMatchObject({
    line: "Update failed: Mate 0.16.112: the Mate was not ready to switch; it still runs 0.16.111",
    press: "retry-update",
  });
  // A loader that reads a broken line before it calls it refused says what it saw then.
  expect(
    failed(
      'the serving Mate refused the exit: Post "http://127.0.0.1:3773/api/mate/update/exit": EOF; the old server serves on without exiting',
    ),
  ).toMatchObject({
    line: "Update failed: Mate 0.16.112: the Mate was not ready to switch; it still runs 0.16.111",
  });
  expect(
    failed(
      'the serving Mate refused the exit: Post "http://127.0.0.1:3773/api/mate/update/exit": EOF; no word from the old server since, and its pid 812 still ran after 10s',
    ),
  ).toMatchObject({
    line: "Update failed: Mate 0.16.112: the Mate did not answer the switch; it still runs 0.16.111",
  });
  // A failed Zerops Control Plane names its own version, not the Mate's.
  const zcp = failed(
    "the serving Mate refused the exit: EOF; its pid 812 still ran after 10s",
    "zcp",
  );
  expect(zcp.line).toBe(
    "Update failed: Zerops Control Plane 0.16.112: the Mate did not answer the switch; it still runs 9.4.0",
  );
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | asked?.is === "waits" || asked?.is === "switches" → asked?.is === "waits"
it("SNM-ORDERED: Every window shows what an ordered Update waits for and which version takes over, with Open it for the conversation it waits on and no second offer. A restart leaves the Update alone; breaks: another window offers Update again, a reader who may not update cannot open that conversation, or the page reports a restart as a failed Update", () => {
  const idle = { state: { phase: "idle" }, justChecked: false, justUpdated: false } as const;
  type Loader = NonNullable<ExecutionEnvironmentUpdate["loader"]>;
  const ordered: Loader["requests"][number] = {
    id: "r-1",
    kind: "update",
    targets: ["mate"],
    done: false,
    outcome: {},
    resolved: {},
    result: "pending",
  };
  const answer = (
    over: Partial<Loader>,
    latest = mateBehind.latest,
  ): ExecutionEnvironmentUpdate => ({
    ...mateBehind,
    latest,
    available: latest !== mateBehind.installed,
    loader: {
      phase: "idle",
      policy: "auto",
      enabled: true,
      waiting: {},
      requests: [ordered],
      ...over,
    },
  });
  const turn = { mate: "busy: conversation-1: active run" };
  const held = { tone: "update", press: "update", busy: true, opens: "conversation-1" };
  const lineOf = (over: Partial<Loader>, latest?: string) =>
    mateVersionStanding({ ...idle, answer: answer(over, latest) });
  expect(lineOf({ waiting: turn })).toEqual({
    ...held,
    line: "Update to 0.16.112 waits: a turn hasn't finished",
  });
  const reader = mateVersionRow({
    link: "ready",
    standing: lineOf({ waiting: turn }),
    mayUpdate: false,
  });
  expect(reader.opens).toBe("conversation-1");
  expect(reader.press).toBeUndefined();
  const waiting = lineOf({ waiting: turn });
  const disconnected = mateVersionRow({
    link: "away",
    standing: waiting,
    last: waiting,
    mayUpdate: true,
  });
  expect(disconnected.line).toBe(waiting.line);
  expect(disconnected.opens).toBeUndefined();
  const chose = { ...ordered, resolved: { mate: "0.16.113" } };
  expect(lineOf({ waiting: turn, requests: [chose] })).toEqual({
    ...held,
    line: "Update to 0.16.113 waits: a turn hasn't finished",
  });
  expect(lineOf({ waiting: turn }, mateBehind.installed)).toEqual({
    ...held,
    line: "Update waits: a turn hasn't finished",
  });
  expect(lineOf({ waiting: { mate: "GitHub is not read" } })).toEqual({
    line: "Update waits: GitHub is not read",
    tone: "muted",
    press: "update",
    busy: true,
  });
  const both = {
    ...ordered,
    targets: ["mate", "zcp"],
    resolved: { mate: "0.16.113", zcp: "9.4.1" },
  };
  const later = { ...ordered, id: "r-2", done: true, result: "committed" as const };
  expect(mateUpdateOffer(answer({ waiting: turn }))).toBeNull();
  const switching = lineOf({ phase: "exiting", requests: [both, later] });
  expect(switching).toEqual({
    line: "Updating to 0.16.113 and Zerops Control Plane 9.4.1…",
    busy: true,
  });
  const away = mateVersionRow({ link: "away", standing: {}, last: switching, mayUpdate: true });
  expect(away.line).toBe(switching.line);
  expect(away.press).toBeUndefined();
  expect(
    mateVersionStanding({
      ...idle,
      state: { phase: "failed", action: "update", message: "It stopped." },
      answer: answer({}),
    }).line,
  ).toBe("Updating to 0.16.112…");
  // Between two runs of the loader the reason stands in the request alone, and a part that already
  // runs its version waits for nothing.
  const kept = {
    ...both,
    outcome: {
      mate: { state: "waiting" as const, why: turn.mate },
      zcp: { state: "waiting" as const },
    },
  };
  expect(lineOf({ requests: [kept] })).toEqual({
    ...held,
    line: "Update to 0.16.113 and Zerops Control Plane 9.4.1 waits: a turn hasn't finished",
  });
  expect(
    lineOf({
      requests: [{ ...kept, resolved: { mate: mateBehind.installed, zcp: "9.4.1" } }],
    }).line,
  ).toBe("Updating to Zerops Control Plane 9.4.1…");
  const restart = { ...ordered, kind: "restart", id: "r-3" };
  expect(lineOf({ waiting: turn, requests: [restart] })).toMatchObject({
    line: "Not updated: a turn hasn't finished",
  });
  expect(lineOf({ phase: "exiting", requests: [] })).toMatchObject({ line: "Updating itself…" });
  const failed = {
    ...ordered,
    done: true,
    result: "failed" as const,
    resolved: { mate: mateBehind.latest },
    outcome: { mate: { state: "failed" as const, why: "switch refused" } },
  };
  expect(lineOf({ requests: [failed, { ...later, kind: "restart" }] }).line).toBe(
    "Update failed: Mate 0.16.112: switch refused",
  );
  const failedRestart = {
    ...restart,
    done: true,
    result: "failed" as const,
    outcome: { mate: { state: "failed" as const, version: mateBehind.installed } },
  };
  expect(
    mateVersionStanding({
      ...idle,
      answer: {
        ...answer({ requests: [failedRestart] }, mateBehind.installed),
        available: true,
        zcp: { installed: "9.4.0", latest: "9.4.1", behind: true },
      },
    }).line,
  ).toBe("Zerops Control Plane 9.4.1 available");
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | ? completedLine → ? "Up to date · just updated"
it("SNM-NOTHINGNEWER: An Update that found nothing newer says so with the version that runs, and one that installed a newer version than its question named leaves no older offer standing, while a newer one still shows; breaks: a press that installed nothing reads just updated, or the page offers the version the Mate already passed", () => {
  const loader = {
    phase: "idle",
    policy: "auto",
    enabled: true,
    waiting: {},
    requests: [],
  } as const;
  const ended = { justChecked: false, justUpdated: true } as const;
  expect(
    mateVersionStanding({
      ...ended,
      state: { phase: "nothing-newer" },
      answer: { ...mateCurrent, loader },
    }),
  ).toEqual({ line: `Nothing newer: it runs ${mateCurrent.installed}`, press: undefined });
  expect(
    mateVersionStanding({ ...ended, state: { phase: "nothing-newer" }, answer: undefined }).line,
  ).toBe("Nothing newer");
  const after = (offered: string) =>
    mateVersionStanding({
      ...ended,
      state: { phase: "updated", to: "0.16.113" },
      answer: { ...mateBehind, latest: offered, loader },
    }).line;
  expect(after("0.16.112")).toBe("Up to date · just updated");
  expect(after("0.16.114")).toBe("0.16.114 available");
});

// witness: apps/web/src/components/settingsNext/mates/mateLead.logic.ts | last?.busy === true && last.tone === undefined → false
it("SNM-SWITCHAWAY: While the Mate is away to switch, the tab that pressed keeps the version the loader chose; breaks: the line goes back to the older version its question named", () => {
  const row = (last: { readonly line: string; readonly tone?: "update" }) =>
    mateVersionRow({
      version: "0.16.111",
      link: "away",
      standing: { line: "Updating to 0.16.112…", press: "update", busy: true },
      last: { ...last, press: "update", busy: true },
      mayUpdate: true,
    }).line;
  expect(row({ line: "Updating to 0.16.113…" })).toBe("Updating to 0.16.113…");
  expect(row({ line: "Update to 0.16.112 waits: a turn hasn't finished", tone: "update" })).toBe(
    "Updating to 0.16.112…",
  );
});
