import { expect, it } from "vite-plus/test";
import type { Principal, TurnHandle } from "@t3tools/contracts";

import type { Command, EffectDraft } from "./command.ts";
import {
  ended,
  opened,
  play,
  prepared,
  r,
  send,
  sent,
  settled,
  signal,
  T,
} from "../testing/scene.ts";

const ben: Principal = { kind: "person", subject: "zerops-user:ben" };
const ana: Principal = { kind: "person", subject: "zerops-user:ana" };
const on = (login: string) => ({ kind: "ok", value: { login } }) as const;
const says = (text: string, by: Principal) => ({ command: send(text), by });
/** Ana's first run on a session of `login`, still at work. */
const working = (login: string, options: Parameters<typeof opened>[1] = {}) => [
  says("first", ana),
  prepared(1, on(login)),
  opened(1, { ...options, login }),
  sent(1),
];
const closed = settled("s1", "session.close", { kind: "ok" });
const asked = ({ effects }: { readonly effects: ReadonlyArray<EffectDraft> }) =>
  effects.map((effect) => effect.kind);
const work = (status: "running" | "completed", betweenTurns = false): Command =>
  signal({
    kind: "work-upserted",
    work: "w1",
    origin: T(1),
    workKind: "shell",
    status,
    title: "Dev server",
    ...(betweenTurns ? { betweenTurns: true as const } : {}),
  });
const words = (effects: ReadonlyArray<EffectDraft>) =>
  effects.flatMap((effect) =>
    effect.kind === "provider.send" ? [(effect.payload as { text: string }).text] : [],
  );

// witness: apps/server/src/engine/domain/decide.sessions.ts | return "login"; → return null;
it("ED-LOGIN: A turn admitted on another person's login than the open session was started on closes that session and goes on a new one that resumes the conversation; its own person's next turn, and any on the project's token, go on the open one; breaks: one person's words run on another person's account", () => {
  const theirs = [...working("ana"), ended(1), says("next", ben), prepared(2, on("ben"))];
  const closing = play(theirs);
  expect(closing.effects).toMatchObject([
    { kind: "session.close", payload: { sessionId: "s1", reason: "login" } },
  ]);
  const opening = play([...theirs, closed]);
  expect(opening.effects).toMatchObject([
    { kind: "session.open", payload: { runId: r(2), resume: "native-1", rotateFrom: "s1" } },
  ]);
  const going = play([...theirs, closed, opened(2, { session: "s2", login: "ben" })]);
  expect(going.effects).toMatchObject([
    { kind: "provider.send", payload: { runId: r(2), sessionId: "s2" } },
  ]);
  for (const login of ["ana", "token"]) {
    const same = play([...working(login), ended(1), says("next", ana), prepared(2, on(login))]);
    expect(same.effects).toMatchObject([{ kind: "provider.send", payload: { sessionId: "s1" } }]);
  }
});

// witness: apps/server/src/engine/domain/evolve.ts | (run) => ({ ...run, login: openedOn }) → (run) => run
it("ED-LOGINOPENED: A session opened for a run is the one it goes on, whatever its login read as when the agent started; breaks: the run closes and opens sessions for ever", () => {
  const scene = play([says("first", ana), prepared(1, on("ana")), opened(1, { login: "token" })]);
  expect(asked(scene)).toEqual(["provider.send"]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (b.state.activeRunId !== null) return; →
it("ED-LOGINWORKING: A turn at work goes on to its end on the login it was admitted for when another person's message waits; breaks: a colleague's message cuts a turn short", () => {
  const waiting = play([...working("ana"), says("next", ben)]);
  expect(waiting.effects).toEqual([]);
  expect(waiting.state.runs[r(1)]?.state).toBe("running");
  expect(asked(play([ended(1)], waiting.state))).toEqual(["run.prepare"]);
});

// witness: apps/server/src/engine/domain/decide.lostWork.ts | login: BY_ANOTHER_LOGIN, → login: undefined,
it("ED-LOGINWORK: Background work of a session replaced for its login ends as lost, and the agent hears it with the next message, as it does of a finished result it had not taken; breaks: a dev server or a check's result is gone and nobody says so", () => {
  const next = [
    says("next", ben),
    prepared(2, on("ben")),
    closed,
    opened(2, { session: "s2", login: "ben" }),
  ];
  const live = play([...working("ana"), work("running"), ended(1), ...next]);
  expect(live.log).toContainEqual(
    expect.objectContaining({
      _tag: "ItemClosed",
      body: expect.objectContaining({ kind: "work", status: "lost" }),
    }),
  );
  expect(words(live.effects)).toEqual([
    "Your background work “Dev server” was stopped by a move to another person's sign-in before it reported.\n\nnext",
  ]);
  const finished = play([
    ...working("ana", { selfTurns: true }),
    work("running"),
    ended(1),
    work("completed", true),
    ...next,
  ]);
  expect(words(finished.effects)).toEqual([
    "Background work of yours finished, and your session was closed by a move to another person's sign-in before you took its result: read what it left before you rely on it.\n\nnext",
  ]);
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | if (onAnothersLogin(session, first)) return; →
it("ED-LOGINOWNTURN: A message still being admitted never goes into a turn the agent opens itself on another person's login; breaks: one person's words run on another person's account", () => {
  const own = signal({
    kind: "turn-started",
    turn: "bg" as TurnHandle,
    origin: "self",
    providerTurnId: "bg",
  });
  const idle = [...working("ana", { steer: true }), ended(1)];
  const meets = (by: Principal, login: string) => {
    const joined = play([...idle, says("next", by), own]).state.runs[r(2)]?.turn === "bg";
    const admitted = play([...idle, says("next", by), own, prepared(2, on(login))]);
    return { joined, steered: asked(admitted).includes("provider.steer") };
  };
  expect(meets(ben, "ben")).toEqual({ joined: false, steered: false });
  expect(meets(ana, "ana")).toEqual({ joined: true, steered: true });
});
