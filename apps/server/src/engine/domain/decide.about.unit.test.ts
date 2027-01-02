import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { CrewCard, type TurnHandle } from "@t3tools/contracts";
import type { Command } from "./command.ts";
import { runAbout } from "./state.ts";
import {
  T,
  T0,
  atWork,
  ended,
  fired,
  opened,
  play,
  prepared,
  r,
  running,
  send,
  sent,
  settled,
  signal,
} from "../testing/scene.ts";

const MINUTE = 60_000;
/** The Mate's application in these scenes; another one's Drafts are named with their application. */
const APP = "app-a";
const aimed = (number: number, appId = APP) =>
  ({ kind: "aimed", about: { kind: "change", appId, number } }) as const;
/** A message aimed at Draft `number` from its card, running in a turn that takes steers. */
const aimedRunning = (number: number) => [
  send("fix the empty state", { from: aimed(number) }),
  prepared(1),
  opened(1, { steer: true }),
  sent(1),
];
const steer = (text: string, number?: number, run = 1): Command => ({
  _tag: "Steer",
  runId: r(run),
  text,
  ...(number === undefined ? {} : { about: { kind: "change", appId: APP, number } }),
});
const recovered: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
/** What run `n` works on: a Draft of `APP` by its number, another application's as `app#number`. */
const about = (scene: ReturnType<typeof play>, n: number) =>
  runAbout(scene.state.runs[r(n)]!).map((draft) =>
    draft.appId === APP ? draft.number : `${draft.appId}#${draft.number}`,
  );

// witness: apps/server/src/engine/domain/evolve.ts |               : [...run.aimed, { itemId: event.itemId, draft: named }], →               : run.aimed,
it("ED-RUNABOUT: A run is known to work on the Draft its message was aimed at, then on each Draft an aimed message steered into it names, each once; a typed message's run names none", () => {
  expect(about(play(running), 1), "a typed message").toEqual([]);
  expect(about(play(aimedRunning(7)), 1), "aimed from a card").toEqual([7]);
  expect(
    about(play([...aimedRunning(7), steer("also this", 9), steer("and that", 7)]), 1),
    "steered into it",
  ).toEqual([7, 9]);
  expect(
    about(play([send(), prepared(1), opened(1, { steer: true }), sent(1), steer("on #4", 4)]), 1),
    "a typed run an aimed steer reached",
  ).toEqual([4]);
});

// witness: apps/server/src/engine/domain/state.ts |     ...(run.named ?? []), →     ...[],
it("ED-CALLNAMED: A run works on each Draft a call of its own took the copy of or handed over, each once and beside what its message names, and so does the run that goes on with it; a call of a turn no run of the conversation has, and a crewmate's, names none; breaks: a Draft reads ready to accept while the turn a typed message started changes it", () => {
  const took = (number: number, providerTurnId?: string): Command => ({
    _tag: "CallNamedDraft",
    draft: { appId: APP, number },
    ...(providerTurnId === undefined ? {} : { providerTurnId }),
  });
  const typed = play([...running, took(13), took(13), took(9)]);
  expect(about(typed, 1), "a typed message's run").toEqual([13, 9]);
  expect(play([...running, took(13), took(13)]).events, "said once").toEqual([]);
  expect(about(play([...aimedRunning(7), took(7), took(9)]), 1), "an aimed one's").toEqual([7, 9]);
  const cut = [...running, took(13), atWork(), recovered];
  expect(about(play([...cut, fired("restart-continuation", r(1), T0)]), 2), "goes on").toEqual([
    13,
  ]);
  expect(about(play([...running, took(13, "another-turn")]), 1), "no run's turn").toEqual([]);
  const { state } = play(running);
  const crewmate = {
    ...state,
    agent: { ...state.agent!, profile: { kind: "crewmate" as const, id: "max", name: "Max" } },
  };
  expect(about(play([took(13)], crewmate), 1), "a crewmate's").toEqual([]);
});

// witness: apps/server/src/engine/domain/evolve.ts | : passedOnAbout(state.runs[event.joins]!), → : [],
it("ED-ABOUTJOINS: A run works on what the run it joins works on, then on what its own messages name, through every run between: a usage resume, a resume of a resume, a restart's continuation, the agent's own turn after a hidden compaction; the agent's own turn that joins the latest run only because it ran last, with no steer or finished result of it to take up, works on none of its Drafts; breaks: a watcher an aimed run on #6 left wakes the agent while the conversation is idle, and its turn names #7, the Draft the run after it worked on", () => {
  const limited = [...aimedRunning(7), signal({ kind: "usage-limit", resetsAt: T0 + MINUTE })];
  const resumed = [...limited, fired("usage-resume", r(1), T0 + MINUTE)];
  expect(about(play(resumed), 2), "a usage resume").toEqual([7]);
  const steered = play([...resumed, prepared(2), sent(2), steer("and #9", 9, 2)]);
  expect(about(steered, 2), "a resume an aimed message steered into").toEqual([7, 9]);
  const probed = play([
    ...aimedRunning(7),
    signal({ kind: "usage-limit", resetsAt: null }),
    fired("usage-probe", r(1), T0 + 15 * MINUTE),
    prepared(2),
    signal({ kind: "usage-limit", turn: T(2), resetsAt: null }),
    fired("usage-probe", r(2), T0 + 45 * MINUTE),
  ]);
  expect(probed.state.runs[r(3)]?.joins, "a resume of a resume").toBe(r(2));
  expect(about(probed, 3)).toEqual([7]);
  const continued = play([
    ...aimedRunning(7),
    atWork(),
    recovered,
    fired("restart-continuation", r(1), T0),
  ]);
  expect(continued.state.runs[r(2)]?.joins).toBe(r(1));
  expect(about(continued, 2), "a restart's continuation").toEqual([7]);
  const aimedState = play(aimedRunning(7)).state;
  const claude = { ...aimedState, session: { ...aimedState.session!, driver: "claudeAgent" } };
  const compacted = play(
    [
      signal({
        kind: "turn-ended",
        turn: T(1),
        outcome: { kind: "completed" },
        source: "agent",
        context: {
          usedTokens: 320_000,
          maxTokens: 1_000_000,
          autoCompactWindow: 400_000,
          autoCompactThreshold: 367_000,
        },
      }),
      prepared(2),
      sent(2),
      ended(2),
      signal({ kind: "turn-started", turn: "bg" as never, origin: "self", providerTurnId: "bg" }),
    ],
    claude,
  );
  expect(compacted.state.runs[r(2)]).toMatchObject({ maintenance: true, joins: r(1) });
  expect(compacted.state.runs[r(3)]?.joins, "a self turn after the hidden compaction").toBe(r(2));
  expect(about(compacted, 3)).toEqual([7]);
  const free = play([...running, atWork(), recovered, fired("restart-continuation", r(1), T0)]);
  expect(about(free, 2), "the continuation of a typed message's run").toEqual([]);
  const watched = play([
    send("ship #6", { from: aimed(6) }),
    prepared(1),
    opened(1, { selfTurns: true, steer: true }),
    sent(1),
    signal({
      kind: "work-upserted",
      work: "watch",
      origin: T(1),
      workKind: "monitor",
      status: "running",
      title: "watch the deploy",
    }),
    ended(1),
    send("fix #7", { from: aimed(7) }),
    prepared(2),
    sent(2),
    ended(2),
    signal({ kind: "turn-started", turn: "w1" as never, origin: "self", providerTurnId: "w1" }),
  ]);
  expect(watched.state.runs[r(3)]?.joins, "the watcher wakes the agent").toBe(r(2));
  expect(about(watched, 3), "only the latest that ran").toEqual([]);
});

// witness: apps/server/src/engine/domain/evolve.ts |                 (body.delivery.state === "refused" || body.movedTo !== undefined) && →                 (false || body.movedTo !== undefined) &&
it("ED-ABOUTREFUSED: A run is about the Draft an aimed message names only while that message is delivered or being delivered: a steer the agent refused leaves it, while the opener's own aim stays; breaks: a refused steer aimed at another Draft holds that Draft's Accept until the run ends", () => {
  const steered = play([...aimedRunning(7), steer("and #9", 9)]);
  const opened = steered.events.findLast(
    (event) => event._tag === "ItemOpened" && event.body.kind === "person",
  );
  const item = opened?._tag === "ItemOpened" ? opened.itemId : "";
  expect(about(steered, 1), "being delivered").toEqual([7, 9]);
  const refused = play([
    ...aimedRunning(7),
    steer("and #9", 9),
    settled(item, "provider.steer", { kind: "failed", reason: "refused" }),
  ]);
  expect(about(refused, 1), "refused").toEqual([7]);
});

// witness: apps/server/src/engine/domain/decide.send.ts |     joins: continues?.id ?? null, →     joins: null,
it("ED-CONTINUES: A person's press that goes on with the run that broke off (Try again, Continue after a restart) joins it and works on what it worked on, whole: one that failed, crashed, or was cut by a restart nothing continued; breaks: Try again on a rework aimed at a Draft names nothing and leaves that Draft's Accept open while the Mate works on it again", () => {
  const again = send("Try again", { continues: r(1) });
  const failed = [...aimedRunning(7), ended(1, { kind: "failed", class: "provider", words: "x" })];
  const crashed = [...aimedRunning(7), signal({ kind: "session-exited", reason: "exit 137" })];
  const cut = [...aimedRunning(7), atWork(), recovered];
  for (const [kind, scene] of [
    ["failed", play([...failed, again])],
    ["crashed", play([...crashed, again])],
    ["cut", play([...cut, again])],
  ] as const) {
    expect(scene.state.runs[r(1)]?.end?.kind, kind).toBe(
      kind === "cut" ? "cut-by-restart" : kind === "failed" ? "failed" : "crashed",
    );
    expect(scene.state.runs[r(2)]?.joins, kind).toBe(r(1));
    expect(about(scene, 2), kind).toEqual([7]);
  }
  expect(play([...cut, again]).state.runs[r(1)]?.end).toMatchObject({ continuedBy: r(2) });
});

// witness: apps/server/src/engine/domain/decide.send.ts |   if (continued) throw new Rejected("run-continued"); →   if (false) throw new Rejected("run-continued");
it("ED-CONTINUESONCE: A press that goes on with a run too late is refused, never sent as a message of its own: once a run went on with it (the press made twice, Continue after the restart's own continuation) as already continued, and where newer work came after it, it ended well or it is still on as nothing to continue; two presses make one retry", () => {
  const again = send("Try again", { continues: r(1) });
  const crashed = [...aimedRunning(7), signal({ kind: "session-exited", reason: "exit 137" })];
  const refusal = (scene: ReturnType<typeof play>) =>
    scene.decision._tag === "Reject" ? scene.decision.rejection.reason : "accepted";
  const twice = play([...crashed, again, again]);
  expect(refusal(twice), "pressed twice").toBe("run-continued");
  expect(Object.keys(twice.state.runs), "one retry").toEqual([r(1), r(2)]);
  const continued = [
    ...aimedRunning(7),
    atWork(),
    recovered,
    fired("restart-continuation", r(1), T0),
  ];
  expect(refusal(play([...continued, again])), "the restart's continuation").toBe("run-continued");
  expect(refusal(play([...crashed, send("Something else"), again])), "newer work").toBe(
    "nothing-to-continue",
  );
  expect(refusal(play([...aimedRunning(7), ended(1), again])), "ended well").toBe(
    "nothing-to-continue",
  );
  expect(refusal(play([...aimedRunning(7), again])), "still on").toBe("nothing-to-continue");
});

/**
 * Run 1, aimed at #6 on an agent that takes steers and opens turns of its own (Claude), with a free
 * message queued behind it and a steer asked into it just as its turn ends: run 2's message goes
 * on its way, and the steer, meeting no turn, opens one of its own, filed under run 1.
 */
const steerTurnOpened = (() => {
  const before = [
    send("fix the empty state", { from: aimed(6) }),
    prepared(1),
    opened(1, { selfTurns: true, steer: true }),
    sent(1),
    send("Tidy the README"),
    steer("and open the Draft"),
    ended(1),
    prepared(2),
  ];
  const steered = Object.values(play(before).state.effects).find(
    (effect) => effect.kind === "provider.steer",
  );
  const turn = steered!.id.split("/e/")[0] as TurnHandle;
  return {
    turn,
    steps: [
      ...before,
      signal({ kind: "turn-started", turn, origin: "engine", providerTurnId: "xs" }),
    ],
  };
})();

// witness: apps/server/src/engine/domain/evolve.ts |       const taken = into ? takeAbout(given, event.runId, filedRun) : given; →       const taken = given;
it("ED-FILEDINTO: A free message Claude takes into the turn a steer into an aimed run opened, filed under that run, works on what the run was about; the filed turn takes nothing while the message is on its way, nor does the message running in a turn of its own; breaks: the Draft offers Accept while the agent goes on with the steer's work in the message's turn, or a free message names it for good though it ran in a turn of its own", () => {
  const { turn, steps } = steerTurnOpened;
  expect([about(play(steps), 1), about(play(steps), 2)], "filed").toEqual([[6], []]);
  const into = play([
    ...steps,
    settled(r(2), "provider.send", { kind: "ok", value: { turn, providerTurnId: "xs" } }),
  ]);
  expect(into.state.runs[r(2)]).toMatchObject({ state: "running", providerTurnId: "xs" });
  expect(about(into, 2), "into the steer's turn").toEqual([6]);
  expect(about(play([...steps, sent(2)]), 2), "in a turn of its own").toEqual([]);
});

// witness: apps/server/src/engine/domain/evolve.ts | filed.turn === event.turn && !filed.own) → filed.turn === event.turn)
it("ED-OWNFILED: A free message that goes into the agent's own turn, filed under the aimed run whose finished work that turn takes up, works on none of that run's Drafts; breaks: a message about something else names the Draft whose checks the agent's turn reports on", () => {
  const job = (status: "running" | "completed") =>
    signal({
      kind: "work-upserted",
      work: "checks",
      origin: T(1),
      workKind: "shell",
      status,
      title: "checks",
      ...(status === "completed" ? { betweenTurns: true as const } : {}),
    });
  const own = "bg" as TurnHandle;
  const scene = play([
    send("ship #6", { from: aimed(6) }),
    prepared(1),
    opened(1, { selfTurns: true, steer: true }),
    sent(1),
    job("running"),
    ended(1),
    job("completed"),
    send("Tidy the README"),
    prepared(2),
    signal({ kind: "turn-started", turn: own, origin: "self", providerTurnId: "bg" }),
    settled(r(2), "provider.send", { kind: "ok", value: { turn: own, providerTurnId: "bg" } }),
  ]);
  expect(scene.state.runs[r(2)]).toMatchObject({ state: "running", turn: own });
  expect(about(scene, 2)).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.send.ts |     ...(command.about === undefined ? {} : { about: command.about }), →     ...{},
it("ED-CARDABOUT: A crew's card that names the Draft its run worked in opens a run that works on that Draft, in the application it names; a card that names none opens a run about none; breaks: the Mate's turn that pushes a finished crew run's last pieces to its Draft is about nothing, and the Draft offers Accept and merge while the push is on its way", () => {
  const card = Schema.decodeUnknownSync(CrewCard)({
    kind: "task",
    taskId: null,
    number: null,
    title: "Finished",
    why: "",
    doneWhen: null,
    links: [],
  });
  const report = (draft?: number) =>
    about(
      play([
        send("[Crew run report]", {
          card,
          ...(draft === undefined ? {} : { about: { appId: APP, number: draft } }),
        }),
      ]),
      1,
    );
  expect([report(42), report()]).toEqual([[42], []]);
});

// witness: apps/server/src/engine/domain/state.ts |       !about.some((held) => sameRunDraft(held, draft)) && →       !about.some((held) => held.number === draft.number) &&
it("ED-ABOUTAPP: A run names each Draft with its application: an aimed message its page's, a notice its own, and a run that joins another carries those whole, beside another application's Draft of the same number; an aim from a client that names no application names none; breaks: a rework of #5 that outlives its Mate's move to another application holds that application's #5, or a notice about the old one names the new one's", () => {
  const limited = [...aimedRunning(5), signal({ kind: "usage-limit", resetsAt: T0 + MINUTE })];
  const resumed = play([
    ...limited,
    fired("usage-resume", r(1), T0 + MINUTE),
    prepared(2),
    sent(2),
    {
      _tag: "Steer",
      runId: r(2),
      text: "and #5 here",
      about: { kind: "change", appId: "app-b", number: 5 },
    },
  ]);
  expect(about(resumed, 2), "the resume after the move").toEqual([5, "app-b#5"]);
  const notice = play([
    send("Please merge main into #5", {
      from: {
        kind: "mate",
        message: {
          id: "n5",
          kind: "notice",
          about: {
            appId: "app-b",
            repo: "app",
            number: 5,
            branch: "b5",
            head: "a".repeat(40),
            failed: ["preview-build"],
          },
        },
      },
    }),
  ]);
  expect(about(notice, 1), "a notice").toEqual(["app-b#5"]);
  const older = play([
    send("fix it", { from: { kind: "aimed", about: { kind: "change", number: 5 } } }),
  ]);
  expect(about(older, 1), "an older client's aim").toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | from: item.body.from, → from: { kind: "person" },
it("ED-REQUEUE-ABOUT: A message aimed at a Draft that the agent moves behind its turn takes its Draft with it: the moved task's run works on it and the turn it left no longer does; breaks: the moved task runs about no Draft while the wrong run stays tied to it", () => {
  const moved = play([
    ...aimedRunning(7),
    steer("and the login page", 9),
    { command: { _tag: "Requeue", itemId: `${r(1)}/i/2` }, by: { kind: "engine" } },
  ] as never);
  expect(about(moved, 1)).toEqual([7]);
  expect(about(moved, 2)).toEqual([9]);
});

// witness: apps/server/src/engine/domain/decide.send.ts | state.endedRuns.indexOf(other.id) > ended → other.ordinal > run.ordinal
it("ED-CONTINUES-LAST: Try again goes on with the run that broke off last, though a usage resume queued after it ran and ended before it; breaks: the message that failed after the resume is refused its Try again", () => {
  const broke = [
    send("fix the belts"),
    prepared(1),
    opened(1),
    sent(1),
    signal({ kind: "usage-limit", resetsAt: T0 + 60 * MINUTE }),
    send("is the stage live?"),
    fired("usage-resume", r(1), T0 + 60 * MINUTE),
    prepared(3),
    sent(3),
    atWork(3),
    ended(3),
    prepared(2),
    sent(2),
    atWork(2),
    signal({ kind: "session-exited", reason: "exit 137" }),
  ];
  expect(play(broke).state.endedRuns).toEqual([r(1), r(3), r(2)]);
  const { state } = play([...broke, send("Try again.", { continues: r(2) })]);
  expect(state.runs[r(4)]).toMatchObject({ joins: r(2) });
});

// witness: apps/server/src/engine/domain/state.ts | run.end?.kind === "failed" && run.personBody?.delivery.state === "refused" → false
it("ED-RETRY-REFUSED-ABOUT: Try again on a message refused before its agent started works on the Draft the message was aimed at, also when a try before it was refused too, while the refused run itself names none; breaks: the Mate reworks Draft #7 while its card offers Accept", () => {
  const refused = (n: number) =>
    prepared(n, { kind: "failed", reason: "expired-login", refused: true });
  const once = [send("Fix the footer", { from: aimed(7) }), refused(1)];
  expect(about(play(once), 1)).toEqual([]);
  const again = [...once, send("Try again.", { continues: r(1) })];
  expect(about(play([...again, prepared(2), opened(2), sent(2)]), 2)).toEqual([7]);
  const twice = play([...again, refused(2), send("Try again.", { continues: r(2) })]);
  expect(about(twice, 3)).toEqual([7]);
});

// witness: apps/server/src/engine/domain/told.ts | about === undefined ? called : `${called}\n\n${aimNote(about.number)}` → called
it("ED-AIMSENT: The agent is told the Draft a message was aimed at on every way the message reaches it: as a first send, waiting behind a run, steered into one, and said again by Try again after a refusal; breaks: a message on #11 is worked on as #12", () => {
  const heard = (steps: Parameters<typeof play>[0]) =>
    steps.flatMap((_, index) =>
      play(steps.slice(0, index + 1)).effects.flatMap((effect) =>
        effect.kind === "provider.send" || effect.kind === "provider.steer"
          ? [(effect.payload as { readonly text: string }).text.match(/Draft #\d+/g)]
          : [],
      ),
    );
  expect(heard(aimedRunning(11)), "a first send").toEqual([["Draft #11"]]);
  const waiting = send("and this", { from: aimed(12) });
  expect(
    heard([...running, waiting, ended(1), prepared(2), sent(2)]),
    "waiting behind a run",
  ).toEqual([null, ["Draft #12"]]);
  expect(heard([...aimedRunning(11), steer("and this", 12)]), "steered into one").toEqual([
    ["Draft #11"],
    ["Draft #12"],
  ]);
  const refused = [
    send("Fix the footer", { from: aimed(11) }),
    prepared(1, { kind: "failed", reason: "expired-login", refused: true }),
  ];
  const again = [send("Try again.", { continues: r(1) }), prepared(2), opened(2), sent(2)];
  expect(heard([...refused, ...again]), "said again").toEqual([["Draft #11"]]);
});
