import { expect, it } from "vite-plus/test";
import type { Command } from "./command.ts";
import { WATCHDOG_SILENCE_MS } from "./decide.runs.ts";
import { runAbout } from "./state.ts";
import {
  T,
  T0,
  fired,
  note,
  opened,
  play,
  prepared,
  r,
  running,
  send,
  settled,
  signal,
  stop,
} from "../testing/scene.ts";

const MINUTE = 60_000;

// witness: apps/server/src/engine/domain/decide.wakes.ts | if (b.now - lastActivity >= WATCHDOG_SILENCE_MS) { → if (b.now - lastActivity > WATCHDOG_SILENCE_MS) {
it("ED60: The watchdog marks a silent run unresponsive and never ends it, and a run that speaks again loses the mark", () => {
  const silent = play([...running, fired("watchdog", r(1), T0 + WATCHDOG_SILENCE_MS)]);
  expect(silent.state.runs[r(1)]).toMatchObject({ state: "running", unresponsiveSince: T0 });
  const spoke = play([
    ...running,
    fired("watchdog", r(1), T0 + WATCHDOG_SILENCE_MS),
    signal({ kind: "item-opened", turn: T(1), key: "k", by: { kind: "mate" }, body: note("k") }),
  ]);
  expect(spoke.state.runs[r(1)]).toMatchObject({ state: "running", unresponsiveSince: null });
});

// witness: apps/server/src/engine/domain/decide.wakes.ts | if (run === undefined || (run.state !== "running" && run.state !== "sending")) return; → if (run === undefined || run.state !== "running") return;
it("ED-SENDSILENT: A run whose message is on its way and whose turn never comes is marked unresponsive after the watchdog's silence, as a silent turn is, and loses the mark when its turn starts; breaks: a message the driver never ran reads as sending forever", () => {
  const stuck = [
    send("go"),
    prepared(1),
    opened(1),
    fired("watchdog", r(1), T0 + WATCHDOG_SILENCE_MS),
  ];
  expect(play(stuck).state.runs[r(1)]).toMatchObject({
    state: "sending",
    unresponsiveSince: T0,
  });
  const started = play([
    ...stuck,
    signal({ kind: "turn-started", turn: T(1), origin: "engine", providerTurnId: "t1" }),
  ]);
  expect(started.state.runs[r(1)]).toMatchObject({ state: "running", unresponsiveSince: null });
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (run.state === "sending" && run.unresponsiveSince !== null && session?.id === run.sessionId) { → if (run.state === "running" && run.unresponsiveSince !== null && session?.id === run.sessionId) {
it("ED-SENDSTOP: One Stop of a message found stuck on its way closes its session and ends its run as stopped, with no interrupt for a turn that never came; breaks: the person's first Stop does nothing and only a second press frees the conversation", () => {
  const asked = play([
    send("go"),
    prepared(1),
    opened(1),
    fired("watchdog", r(1), T0 + WATCHDOG_SILENCE_MS),
    stop(),
  ]);
  expect(asked.effects.map((effect) => effect.kind)).toEqual(["session.close"]);
  const closed = play([settled("s1", "session.close", { kind: "ok" })], asked.state);
  expect(closed.state.runs[r(1)]?.end).toMatchObject({ kind: "stopped" });
});

// witness: apps/server/src/engine/domain/decide.wakes.ts | dueAt: nextCronTime(wake.cron, Math.max(b.now, wake.dueAt)), → dueAt: wake.dueAt,
it("ED61: A recurring wake runs with the wake's principal and re-arms at the cron's next time", () => {
  const { state } = play([
    {
      command: {
        _tag: "ArmWake",
        kind: "standup",
        key: "daily",
        cron: "0 9 * * *",
        text: "Stand up",
      },
      by: { kind: "standup", startedBy: "ana" },
    },
    fired("standup", "daily", T0 + 24 * 60 * MINUTE),
  ]);
  expect(state.runs[r(1)]).toMatchObject({
    trigger: { kind: "wake", cause: "standup" },
    principal: { kind: "standup", startedBy: "ana" },
  });
  const rearmed = Object.values(state.wakes).find((wake) => wake.kind === "standup");
  expect(rearmed?.dueAt).toBeGreaterThan(T0 + 24 * 60 * MINUTE);
});

// witness: apps/server/src/engine/domain/decide.wakes.ts | if (dueAt === undefined) throw new Rejected("invalid-wake" → if (dueAt === null) throw new Rejected("invalid-wake"
it("ED62: A wake is refused when its cron does not parse, when it has neither a due time nor a cron, when it would run as the engine, and when it fires unarmed", () => {
  const refusal = (reason: string) => ({ _tag: "Reject", rejection: { reason } });
  expect(
    play([{ _tag: "ArmWake", kind: "schedule", key: "k", cron: "every tuesday" }]).decision,
  ).toMatchObject(refusal("invalid-wake"));
  expect(play([{ _tag: "ArmWake", kind: "schedule", key: "k" }]).decision).toMatchObject(
    refusal("invalid-wake"),
  );
  expect(
    play([
      {
        command: { _tag: "ArmWake", kind: "standup", key: "daily", dueAt: T0 },
        by: { kind: "engine" },
      },
    ]).decision,
  ).toMatchObject(refusal("invalid-principal"));
  const recovered: Command = {
    _tag: "Recovered",
    bootId: "boot-2" as never,
    cutEffects: [],
  };
  expect(
    play([
      ...running,
      recovered,
      fired("restart-continuation", r(1), T0),
      fired("restart-continuation", r(1), T0),
    ]).decision,
  ).toMatchObject(refusal("wake-not-armed"));
});

// witness: apps/server/src/engine/domain/decide.wakes.ts | if (command.rearm === true && b.state.wakes[id] === undefined) → if (command.rearm === true && b.state.wakes[id] === null)
it("ED-REARM: A wake armed again only while it is still armed moves it, and one that fired since is refused; breaks: main's previews that settle after a merged Draft's wake fired at its bound wake the conversation a second time", () => {
  const armed: Command = {
    _tag: "ArmWake",
    kind: "draft-merged",
    key: "12",
    dueAt: T0 + 30 * MINUTE,
    text: "bound",
  };
  const settledNow: Command = {
    _tag: "ArmWake",
    kind: "draft-merged",
    key: "12",
    dueAt: T0 + MINUTE,
    text: "runs",
    rearm: true,
  };
  const moved = play([armed, { command: settledNow, at: T0 + MINUTE }]);
  expect(Object.values(moved.state.wakes)).toMatchObject([{ dueAt: T0 + MINUTE, text: "runs" }]);
  expect(
    play([armed, fired("draft-merged", "12", T0 + 30 * MINUTE), settledNow]).decision,
  ).toMatchObject({ _tag: "Reject", rejection: { reason: "wake-not-armed" } });
});

// witness: apps/server/src/engine/domain/decide.wakes.ts | if (!b.state.archived) startFromWake(b, wake.kind, id, wake); → startFromWake(b, wake.kind, id, wake);
it("ED-MERGEDWAKE: A merged Draft's wake that fires while a run works queues its run behind that run, and one that fires in a conversation archived since starts none; breaks: the note cuts into the person's turn, or an archived chat wakes for a Draft nobody follows any more", () => {
  const armed: Command = {
    _tag: "ArmWake",
    kind: "draft-merged",
    key: "12",
    dueAt: T0,
    text: "#12 merged",
  };
  const busy = play([...running, armed, fired("draft-merged", "12", T0)]);
  expect(busy.state.runs[r(2)]).toMatchObject({
    trigger: { kind: "wake", cause: "draft-merged" },
    state: "queued",
  });
  expect(busy.state.activeRunId).toBe(r(1));
  const archived = play([armed, { _tag: "Archive" }, fired("draft-merged", "12", T0)]);
  expect(Object.keys(archived.state.runs)).toHaveLength(0);
});

// witness: apps/server/src/engine/domain/evolve.ts |         wokeAbout: event.about === undefined ? [] : [event.about], →         wokeAbout: [],
it("ED-WAKEABOUT: A merged Draft's wake names its Draft: the run it starts works on that Draft, in its application, also once the wake was armed again as main's previews settled; breaks: the turn woken after a merge names no Draft on its head, though it is about exactly that Draft", () => {
  const about = { appId: "app-a", number: 12 };
  const armed: Command = {
    _tag: "ArmWake",
    kind: "draft-merged",
    key: "app-a/12",
    dueAt: T0 + 30 * MINUTE,
    text: "bound",
    about,
  };
  const settledNow: Command = { ...armed, dueAt: T0 + MINUTE, text: "runs", rearm: true };
  const woken = play([
    armed,
    { command: settledNow, at: T0 + MINUTE },
    fired("draft-merged", "app-a/12", T0 + MINUTE),
  ]);
  expect(Object.values(woken.state.runs).map(runAbout)).toEqual([[about]]);
});
