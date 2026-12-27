import { serviceStatusOf, type ServiceStatus } from "../platformStatus.ts";
import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import {
  CONTAINER_CAPS_MS,
  READY_SILENCE_MS,
  containerVerdict,
  initialContainer,
  platformSaysDown,
  probeCadence,
  transitionContainer,
  type ContainerEffect,
  type ContainerEvent,
  type ContainerMachine,
  type HqPresence,
  type MateClosed,
} from "./containerMachine.ts";
import { containerHealthOf } from "./containerRows.ts";
import { initialEnvironment } from "./environmentMachine.ts";
import type { Instant } from "./exchange.ts";
import type { ProbeReading } from "./probe.ts";
import { reachabilityPhrase, selectReachability } from "./reachability.ts";

const START_MS = 1_800_000_000_000;

const instant = (ms: number): Instant => ({ wall: ms, mono: ms - START_MS });

const READY: ProbeReading = {
  kind: "ready",
  descriptor: {
    environmentId: EnvironmentId.make("env-a"),
    serverVersion: "0.11.40",
    update: { read: "pending" },
    identity: "ok",
    identityCheckedAt: null,
  },
  projectId: "project-1",
  initAt: null,
};

const platform = (service: ServiceStatus): ContainerEvent => ({
  type: "PLATFORM",
  status: { project: "ACTIVE", service },
});

const hq = (online: boolean): ContainerEvent => ({
  type: "HQ",
  presence: online ? "live" : "offline",
});

const hqSays = (presence: HqPresence | null): ContainerEvent => ({ type: "HQ", presence });

const ZCP_INIT_AT = "2026-11-18T08:00:00Z";

/** zcp's init is done and no Mate answers: what a probe reads while a Mate's unit restarts. */
const silent = (sentMs: number): ContainerEvent => ({
  type: "PROBED",
  reading: { kind: "not-answering", initAt: ZCP_INIT_AT },
  sentAt: instant(sentMs),
});

const unreachable = (sentMs: number): ContainerEvent => ({
  type: "PROBED",
  reading: { kind: "unreachable" },
  sentAt: instant(sentMs),
});

const answered = (sentMs: number): ContainerEvent => ({
  type: "PROBED",
  reading: { ...READY, initAt: ZCP_INIT_AT },
  sentAt: instant(sentMs),
});

const dropped = (mateClosed?: MateClosed): ContainerEvent =>
  mateClosed === undefined
    ? { type: "LINK", connected: false }
    : { type: "LINK", connected: false, mateClosed };

/** A tab whose socket holds a ready Mate HQ says is live. */
const connected = (watched: boolean): Step =>
  feed(
    [platform("ACTIVE"), answered(START_MS + 500), hq(true), { type: "LINK", connected: true }],
    watched,
  );

/** A tab with no socket to a Mate HQ says is restarting, opened on it and read for a minute. */
const announcedUnanswered = (): Step => {
  let step = feed([platform("ACTIVE"), hqSays("restarting")], true);
  for (let ms = 2_000; ms <= 60_000; ms += 2_000) {
    step = at(step, silent(step.nowMs + 1), step.nowMs + 2_000, true);
  }
  return step;
};

interface Step {
  readonly machine: ContainerMachine;
  readonly effects: ReadonlyArray<ContainerEffect>;
  readonly nowMs: number;
}

/** Feeds events one second apart, each with the same `watched`; returns the last step. */
const feed = (
  events: ReadonlyArray<ContainerEvent>,
  watched: boolean,
  from: Step = { machine: initialContainer(), effects: [], nowMs: START_MS },
): Step => {
  let step = from;
  for (const event of events) {
    const nowMs = step.nowMs + 1_000;
    const next = transitionContainer(step.machine, event, { now: instant(nowMs), watched });
    step = { machine: next.state, effects: next.effects, nowMs };
  }
  return step;
};

/** One event at `nowMs`. */
const at = (step: Step, event: ContainerEvent, nowMs: number, watched: boolean): Step => {
  const next = transitionContainer(step.machine, event, { now: instant(nowMs), watched });
  return { machine: next.state, effects: next.effects, nowMs };
};

const kinds = (effects: ReadonlyArray<ContainerEffect>) => effects.map((effect) => effect.kind);

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | hqSaysOnlineComingUp(next) && !read → hqSaysOnlineComingUp(next) && read
it("EN1: A Mate HQ says is online, in a tab that reads nothing of it, is never said to be starting or late there: its container reads as not read yet, as in a tab loaded since", () => {
  const booting = feed([platform("CREATING"), platform("ACTIVE")], false);
  expect(booting.machine.state.level).toBe("booting");

  const online = feed([hq(true)], false, booting);
  expect(online.machine.state).toEqual({ level: "unknown" });
  expect(online.machine.overdue).toBe(false);
  expect(online.machine.reading).toBeNull();
  expect(kinds(online.effects)).not.toContain("probe");

  const past = at(online, { type: "TICK" }, booting.nowMs + CONTAINER_CAPS_MS.booting + 1, false);
  expect(past.machine.state).toEqual({ level: "unknown" });
  expect(past.machine.overdue).toBe(false);
  expect(past.machine.reading).toBeNull();
  expect(kinds(past.effects)).not.toContain("probe");
  expect(containerHealthOf(past.machine)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | probeCadence(machine).kind === "poll" || hqSaysOnlineComingUp(machine); → probeCadence(machine).kind === "poll";
it("EN2: A Mate coming up that HQ says is online and somebody waits on is read when its cap runs out, and is late only once a reading sent since then finds it still not up", () => {
  const booting = feed([platform("CREATING"), platform("ACTIVE")], true);
  const online = feed([hq(true)], true, booting);
  expect(kinds(online.effects)).toEqual(["probe"]);
  expect(online.machine.state.level).toBe("booting");

  const capEndMs = online.machine.timer!.wall;
  const lapsed = at(online, { type: "TICK" }, capEndMs, true);
  expect(lapsed.machine.state.level).toBe("booting");
  expect(lapsed.machine.overdue).toBe(false);
  expect(kinds(lapsed.effects)).toContain("probe");

  const read = at(
    lapsed,
    {
      type: "PROBED",
      reading: { kind: "initializing", initAt: null },
      sentAt: instant(capEndMs + 1),
    },
    capEndMs + 500,
    true,
  );
  expect(read.machine.state.level).toBe("booting");
  expect(read.machine.overdue).toBe(true);
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | const read = ctx.watched || next.intent !== null; → const read = ctx.watched;
it("EN3: A restart this tab asked for is ended only by a reading or a connect, never by HQ's word that its Mate is online", () => {
  const ready = feed(
    [
      platform("ACTIVE"),
      { type: "PROBED", reading: READY, sentAt: instant(START_MS + 1_500) },
      hq(true),
    ],
    false,
  );
  expect(ready.machine.state.level).toBe("ready");

  const restart = feed(
    [
      { type: "INTENT", intent: { kind: "restart", since: instant(ready.nowMs + 1_000) } },
      hq(false),
      hq(true),
    ],
    false,
    ready,
  );
  expect(restart.machine.state.level).toBe("restarting");
  expect(restart.machine.intent?.kind).toBe("restart");
  expect(kinds(restart.effects)).toEqual(["probe"]);
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | next = withTimer({ ...moveTo(next, { level: "unknown" }), reading: null }); → next = withTimer(moveTo(next, { level: "unknown" }));
it("EN4: A Mate somebody else restarted, in a tab that reads nothing of it, is not said to be restarting once HQ says it is online again, and nothing read before the restart speaks for it after", () => {
  const ready = feed(
    [
      platform("ACTIVE"),
      { type: "PROBED", reading: READY, sentAt: instant(START_MS + 1_500) },
      hq(true),
    ],
    false,
  );
  const restarting = feed([platform("RESTARTING"), hq(false), platform("ACTIVE")], false, ready);
  expect(restarting.machine.state.level).toBe("restarting");

  const online = feed([hq(true)], false, restarting);
  expect(online.machine.state).toEqual({ level: "unknown" });
  expect(online.machine.reading).toBeNull();

  const process = feed([{ type: "PROCESS", running: true }], false, online);
  expect(process.machine.state).toEqual({ level: "unknown" });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | const away = hqAway(presence) ? announce(next, now, by) : next; → const away = next;
it("EN5: A Mate HQ says is restarting is said to be restarting in a tab with no socket to it, though every probe of it goes unanswered: never that it isn't answering", () => {
  const step = announcedUnanswered();
  expect(containerVerdict(step.machine)).toEqual({
    level: "restarting",
    by: "announced",
    overdue: false,
  });
  // HQ's word reads it, never a poll.
  expect(probeCadence(step.machine, true)).toEqual({ kind: "on-demand" });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (event.connected || (event.mateClosed === undefined && !hqAway(linked.hq))) return linked; → if (event.connected || !hqAway(linked.hq)) return linked;
it("EN6: A socket its Mate closed as a planned restart starts that restart before HQ has said anything", () => {
  const planned = feed([dropped("restart")], true, connected(true));
  expect(containerVerdict(planned.machine)).toEqual({
    level: "restarting",
    by: "announced",
    overdue: false,
  });

  const lost = feed([dropped()], true, connected(true));
  expect(containerVerdict(lost.machine)).toEqual({ level: "ready" });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | const by = event.mateClosed === "update" || linked.hq === "updating" ? "update" : "announced"; → const by = linked.hq === "updating" ? "update" : "announced";
it("EN-UPDATING: A socket its Mate closed for its update in place says the Mate is updating, never restarting, and HQ's later bare restart word keeps it so; breaks: the row says Restarting… while the release loader only swaps versions", () => {
  const updating = feed([dropped("update")], true, connected(true));
  expect(containerVerdict(updating.machine)).toEqual({
    level: "restarting",
    by: "update",
    overdue: false,
  });
  const hqRestarting = feed([hqSays("restarting")], true, updating);
  expect(containerVerdict(hqRestarting.machine)).toEqual({
    level: "restarting",
    by: "update",
    overdue: false,
  });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | const by = presence === "updating" ? "update" : state.by; → const by = state.by;
it("EN-HQ-UPDATING: HQ saying a Mate is updating turns a restart its Mate's bare close began into an update, and a tab with no socket reads the update from HQ alone; breaks: an old Mate's bare 1012 or HQ's word read alone leave Restarting… on a version update", () => {
  const bare = feed([dropped("restart")], true, connected(true));
  const named = feed([hqSays("updating")], true, bare);
  expect(containerVerdict(named.machine)).toEqual({
    level: "restarting",
    by: "update",
    overdue: false,
  });
  const noSocket = feed([platform("ACTIVE"), hqSays("updating")], true);
  expect(containerVerdict(noSocket.machine)).toEqual({
    level: "restarting",
    by: "update",
    overdue: false,
  });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (presence === "live" && state.level === "restarting" && state.platformEnded === null) → if (false)
it("EN7: An announced restart ends on a connect, or on a reading sent after HQ goes from restarting to live, and that change asks for the reading once; HQ's word alone never says the Mate is ready, and a live word HQ held before the restart began ends nothing", () => {
  const restarting = announcedUnanswered();

  const reconnected = feed([{ type: "LINK", connected: true }], true, restarting);
  expect(containerVerdict(reconnected.machine)).toEqual({ level: "ready" });

  const live = feed([hqSays("live")], true, restarting);
  expect(kinds(live.effects)).toEqual(["probe"]);
  expect(containerVerdict(live.machine)).toEqual({
    level: "restarting",
    by: "announced",
    overdue: false,
  });
  const again = feed([hqSays("live")], true, live);
  expect(kinds(again.effects)).toEqual([]);
  const back = at(live, answered(live.nowMs + 100), live.nowMs + 600, true);
  expect(containerVerdict(back.machine)).toEqual({ level: "ready" });

  // A tab that reads nothing of it, its socket closed as a planned restart while HQ says live.
  const held = feed([dropped("restart"), silent(START_MS + 6_000)], false, connected(false));
  expect(containerVerdict(held.machine)).toEqual({
    level: "restarting",
    by: "announced",
    overdue: false,
  });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | return settleLevel(moveTo(next, { level: "unknown" }), now); → return next;
it("EN8: When HQ says a restarting Mate is offline, the tab says what its readings say, as if no restart had been announced", () => {
  const offline = feed([hqSays("offline")], true, announcedUnanswered());

  let unannounced = feed([platform("ACTIVE"), hqSays("offline")], true);
  for (let ms = 2_000; ms <= 60_000; ms += 2_000) {
    unannounced = at(unannounced, silent(unannounced.nowMs + 1), unannounced.nowMs + 2_000, true);
  }
  expect(containerVerdict(unannounced.machine)).toEqual({
    level: "booting",
    overdue: false,
    guessed: true,
  });
  expect(containerVerdict(offline.machine)).toEqual(containerVerdict(unannounced.machine));
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (machine.connectedSince !== null || machine.hq === "offline") return machine; → if (machine.hq === "offline") return machine;
it("EN9: HQ saying restarting changes nothing while this tab's socket to the Mate is connected, and a restart the platform or this tab's own verb holds keeps its own name", () => {
  const linked = feed([hqSays("restarting")], true, connected(true));
  expect(containerVerdict(linked.machine)).toEqual({ level: "ready" });

  const ready = feed([platform("ACTIVE"), answered(START_MS + 500), hq(true)], true);
  const unheard = feed([hqSays(null)], true, ready);
  const platformRestart = feed([platform("RESTARTING"), hqSays("restarting")], true, unheard);
  expect(containerVerdict(platformRestart.machine)).toEqual({
    level: "restarting",
    by: "platform",
    overdue: false,
  });
  const ours = feed(
    [
      { type: "INTENT", intent: { kind: "restart", since: instant(ready.nowMs + 1_000) } },
      hqSays("restarting"),
    ],
    true,
    ready,
  );
  expect(containerVerdict(ours.machine)).toEqual({
    level: "restarting",
    by: "you",
    overdue: false,
  });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (machine.connectedSince !== null) return { level: "ready" }; → if (machine.connectedSince !== null) return machine.state;
it("EN10: A live socket outranks a boot still guessing, and a socket dropping under a ready container leaves it ready until a fact says why", () => {
  const guessing = feed([platform("ACTIVE"), silent(START_MS + 1_500)], true);
  expect(containerVerdict(guessing.machine)).toEqual({
    level: "booting",
    overdue: false,
    guessed: true,
  });
  const linked = feed([{ type: "LINK", connected: true }], true, guessing);
  expect(containerVerdict(linked.machine)).toEqual({ level: "ready" });

  const lost = feed([dropped()], true, connected(true));
  const unanswered = at(lost, silent(lost.nowMs + 1_000), lost.nowMs + 2_000, true);
  expect(containerVerdict(unanswered.machine)).toEqual({ level: "ready" });
  const why = feed([hqSays(null), platform("RESTARTING")], true, unanswered);
  expect(containerVerdict(why.machine)).toEqual({
    level: "restarting",
    by: "platform",
    overdue: false,
  });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | ? { ...machine, overdue: true, timer: null } → ? { ...machine, overdue: false, timer: null }
it("EN11: A container's level never changes on a timer; its time cap only marks it overdue", () => {
  const creating = feed(
    [{ type: "PLATFORM", status: { project: "CREATING", service: null } }],
    true,
  );
  expect(containerVerdict(creating.machine)).toEqual({ level: "creating", overdue: false });

  const capped = at(
    creating,
    { type: "TICK" },
    creating.nowMs + CONTAINER_CAPS_MS.creating + 1,
    true,
  );
  expect(containerVerdict(capped.machine)).toEqual({ level: "creating", overdue: true });

  const later = at(capped, { type: "TICK" }, capped.nowMs + 10 * CONTAINER_CAPS_MS.creating, true);
  expect(containerVerdict(later.machine)).toEqual({ level: "creating", overdue: true });
  expect(kinds(later.effects)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts |   return stands === "running" || stands === "not known"; →   return stands === "not known";
it("EN-SCALES: A Mate whose service Zerops scales, or names in a word this build does not know, is asked at its address like any that runs and is never offered Start; one the platform repairs or moves comes back by itself; breaks: a Mate that only gets more memory isn't running and offers Start", () => {
  for (const word of ["SCALING", "SERVICE_SCALING", "ASCENDING"]) {
    const heard = feed([platform(serviceStatusOf(word))], true);
    expect(platformSaysDown(heard.machine)).toBe(false);
    expect(probeCadence(heard.machine, true).kind).not.toBe("none");
    const read = feed([answered(heard.nowMs + 1)], true, heard);
    expect(containerVerdict(read.machine)).toEqual({ level: "ready" });
    // One that ran goes on running while it scales.
    expect(
      containerVerdict(feed([platform(serviceStatusOf(word))], true, connected(true)).machine),
    ).toEqual({ level: "ready" });
  }
  for (const word of ["REPAIRING", "SERVICE_MOVING_CONTAINER", "UPGRADING"] as const)
    expect(containerVerdict(feed([platform(word)], true).machine).level).toBe("restarting");
});

const downPhrase = (status: ServiceStatus) => {
  const { text, actions } = reachabilityPhrase(
    { kind: "container", container: { level: "inactive", status } },
    { nowMs: START_MS, mateName: "Wren" },
  );
  return [text, actions];
};

// witness: packages/client-runtime/src/zerops/environments/reachability.ts |       return phrase("This Mate is stopping."); →       return phrase("This Mate is stopping.", ["start"]);
it("EN-DOWNWORDS: A container that is down says how: only a stopped one offers Start, a failed one its restart, one stopping or being deleted nothing; breaks: a Mate on its way down, or one Zerops says failed, offers a Start that Zerops refuses", () => {
  expect(
    (["STOPPED", "SERVICE_STOPPING", "CONTAINER_FAILED", "DELETING"] as const).map(downPhrase),
  ).toEqual([
    ["This Mate isn't running.", ["try-now", "start"]],
    ["This Mate is stopping.", []],
    ["This Mate's container failed.", ["try-now", "restart"]],
    ["This Mate is being deleted.", []],
  ]);
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | platformTone(service) === "failed" → false
it("EN20: A container whose service Zerops marks FAILED is ready while this tab's socket to its Mate is connected, and not stopped while HQ says the Mate is live; breaks: a working Mate reads stopped and its conversation stays shut", () => {
  const failed: ContainerEvent = {
    type: "PLATFORM",
    status: { project: "ACTIVE", service: "FAILED" },
  };
  const stopped = feed([failed], true);
  expect(containerVerdict(stopped.machine)).toEqual({ level: "inactive", status: "FAILED" });

  const linked = feed([{ type: "LINK", connected: true }], true, stopped);
  expect(linked.machine.state.level).not.toBe("inactive");
  expect(containerVerdict(linked.machine)).toEqual({ level: "ready" });

  const live = feed([hq(true)], true, stopped);
  expect(live.machine.state.level).not.toBe("inactive");
  expect(probeCadence(live.machine, true).kind).not.toBe("none");
  const offline = feed([hq(false)], true, live);
  expect(containerVerdict(offline.machine)).toEqual({ level: "inactive", status: "FAILED" });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (machine.hq === "live" && !restartUnended(machine.state)) return true; → if (false) return true;
it("EN-LATEPUSH: Once HQ says a restarted Mate's link is live, a status Zerops still shows or pushes late neither says it is restarting nor shuts its door, and one that really stops reads as stopped; breaks: a window stays shut out of a running Mate for a minute after its restart", () => {
  const stopped: ContainerEvent = platform("STOPPED");
  const away = feed(
    [dropped(), hqSays("restarting"), platform("RESTARTING")],
    true,
    connected(true),
  );
  expect(containerVerdict(away.machine).level).toBe("restarting");
  expect(platformSaysDown(away.machine)).toBe(true);

  const back = feed([hq(true)], true, away);
  expect(platformSaysDown(back.machine)).toBe(false);
  const read = feed([answered(back.nowMs + 1)], true, back);
  expect(containerVerdict(read.machine)).toEqual({ level: "ready" });

  for (const late of [platform("RESTARTING"), stopped, platform("STARTING")]) {
    const pushed = feed([late], true, read);
    expect(containerVerdict(pushed.machine)).toEqual({ level: "ready" });
    expect(platformSaysDown(pushed.machine)).toBe(false);
  }

  const gone = feed([stopped, hq(false)], true, read);
  expect(containerVerdict(gone.machine)).toEqual({ level: "inactive", status: "STOPPED" });
  expect(platformSaysDown(gone.machine)).toBe(true);
  expect(probeCadence(gone.machine, true)).toEqual({ kind: "none" });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (reading.kind !== "predates-mate" && addressReopening(machine)) return current; → if (false) return current;
it("EN-REOPENING: A restarted Mate whose address does not answer yet is read every two seconds and never said to have an unreachable address in the seconds after HQ says it is live, and is once they are over; breaks: a Mate just back reads as one this browser can't reach", () => {
  const back = feed([platform("ACTIVE"), silent(START_MS + 500), hq(false), hq(true)], true);
  expect(containerVerdict(back.machine).level).not.toBe("address-unreachable");
  const early = feed([unreachable(back.nowMs + 1)], true, back);
  expect(containerVerdict(early.machine).level).not.toBe("address-unreachable");
  expect(probeCadence(early.machine, true)).toEqual({
    kind: "poll",
    overdue: false,
    steady: true,
  });

  const over = early.nowMs + READY_SILENCE_MS + 1_000;
  const still = at(early, unreachable(over), over + 50, true);
  expect(containerVerdict(still.machine)).toEqual({ level: "address-unreachable" });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (reading.kind !== "predates-mate" && machine.hq === "live") { → if (reading.kind !== "predates-mate" && machine.hq === "live" && current.level !== "unknown") {
it("EN23: A browser that gets no answer from an online Mate's address can check public access or try again without restarting the Mate", () => {
  const first = feed([platform("ACTIVE"), hq(true), unreachable(START_MS + 2_500)], true);
  const later = at(first, { type: "TICK" }, first.nowMs + CONTAINER_CAPS_MS.booting + 1, true);
  const environment = {
    ...initialEnvironment({ record: null }),
    container: containerVerdict(later.machine),
  };
  const reachability = selectReachability(environment, null);
  expect(reachability).toEqual({ kind: "address-unreachable" });
  expect(
    reachabilityPhrase(reachability, { mateName: "Wren", nowMs: later.nowMs }).actions,
  ).toEqual(["try-now", "open-in-zerops"]);
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (reading.kind !== "predates-mate" && machine.hq === "live") { → if (reading.kind !== "predates-mate" && machine.hq === "live" && current.level !== "restarting") {
it("EN24: When a restart ends and the online Mate's address still gives no answer, the route reports the unreachable address", () => {
  const ended = feed(
    [
      platform("ACTIVE"),
      hq(true),
      { type: "INTENT", intent: { kind: "restart", since: instant(START_MS + 3_000) } },
      { type: "PROCESS", running: true },
      { type: "PROCESS", running: false },
    ],
    true,
  );
  const stale = feed([unreachable(ended.nowMs - 1)], true, ended);
  expect(containerVerdict(stale.machine)).toEqual({
    level: "restarting",
    by: "you",
    overdue: false,
  });
  const fresh = feed([unreachable(stale.nowMs + 1)], true, stale);
  expect(containerVerdict(fresh.machine)).toEqual({ level: "address-unreachable" });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | return settleLevel(away, now); → return presence === "live" && state.level === "booting" ? next : settleLevel(away, now);
it("EN25: When HQ reports a Mate online after its probe went unanswered, the route reports the unreachable address", () => {
  const waiting = feed([platform("ACTIVE"), silent(START_MS + 1_500)], true);
  expect(containerVerdict(waiting.machine)).toEqual({
    level: "booting",
    overdue: false,
    guessed: true,
  });
  const online = feed([hq(true)], true, waiting);
  expect(containerVerdict(online.machine)).toEqual({ level: "address-unreachable" });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | return settleLevel(away, now); → return presence === "offline" && state.level === "address-unreachable" ? next : settleLevel(away, now);
it("EN26: When HQ reports a Mate offline, its unanswered address no longer says the Mate is online", () => {
  const online = feed([platform("ACTIVE"), hq(true), unreachable(START_MS + 2_500)], true);
  const offline = feed([hq(false)], true, online);
  expect(containerVerdict(offline.machine)).toEqual({
    level: "booting",
    overdue: false,
    guessed: true,
  });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (reading === null || machine.reading === null) return current; → if (reading === null || machine.reading === null || (current.level === "address-unreachable" && reading.kind === "ready")) return current;
it("EN27: An online Mate whose address answers again can open in the browser", () => {
  const online = feed([platform("ACTIVE"), hq(true), unreachable(START_MS + 2_500)], true);
  expect(probeCadence(online.machine, true)).toEqual({ kind: "poll", overdue: true });
  const recovered = feed([answered(online.nowMs + 500)], true, online);
  expect(containerVerdict(recovered.machine)).toEqual({ level: "ready" });
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (machine.offline && noMateAnswers(event.reading)) return machine; → if (!machine.offline && noMateAnswers(event.reading)) return machine;
it("EN-OFFLINE: An online Mate whose probes go unanswered while the browser says it is offline is never said to have an unreachable address, and is again once the browser is back; breaks: after an offline spell the conversation says this browser can't reach the Mate's address", () => {
  const away = feed([{ type: "NETWORK", online: false }, dropped()], true, connected(true));
  const silentAway = away.nowMs + READY_SILENCE_MS + 1_000;
  const unanswered = at(away, unreachable(silentAway), silentAway + 50, true);
  expect(containerVerdict(unanswered.machine)).toEqual({ level: "ready" });
  const back = feed([{ type: "NETWORK", online: true }], true, unanswered);
  const unansweredBack = at(back, unreachable(back.nowMs + 1), back.nowMs + 50, true);
  expect(containerVerdict(unansweredBack.machine)).toEqual({ level: "address-unreachable" });
});
