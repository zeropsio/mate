import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as SqlClient from "effect/sql/SqlClient";
import {
  CommandId,
  crewOwnerId,
  EffectId,
  SessionSubject,
  type CommandResult,
  type CrewCommand,
} from "@t3tools/contracts";

import * as EngineStore from "../../../engine/store/EngineStore.ts";
import { receiptsOf } from "../../../engine/store/receipts.ts";
import { makeEngineWorld } from "../../../engine/testing/pump/engineWorld.ts";
import { crewPrincipal, type CrewPressPrincipal } from "../crewMateVerbs.ts";
import { home, lead, writer } from "./testing/crewDecideFixture.ts";
import { crewDomain, type CrewOwnerCommand } from "./CrewOwner.ts";
import { crewPressKey, pressOnce } from "./crewPressOnce.ts";

const ANA: CrewPressPrincipal = { kind: "session", subject: SessionSubject.make("user-1") };
const BEN: CrewPressPrincipal = { kind: "session", subject: SessionSubject.make("user-2") };
const FIRST = "press-000000000001";
const crew = crewOwnerId("main");
/** To the lead, who has no copy of the code to be busy with. */
const says = (text: string): CrewCommand => ({
  _tag: "message",
  handle: "lead",
  text,
  attachments: [],
});

/** One press as the crew's door takes it, over the engine's own store. */
const press = Effect.fnUntraced(function* (
  command: CrewCommand,
  pressId: string,
  by: CrewPressPrincipal = ANA,
) {
  const sql = yield* SqlClient.SqlClient;
  const store = (yield* EngineStore.makeEngineStore()).owner(crewDomain);
  const key = crewPressKey(command, by, pressId)!;
  return yield* pressOnce({
    allowed: Effect.void,
    receipt: receiptsOf(sql)
      .read({ conversationId: crew, commandId: key.commandId }, key.requestKey)
      .pipe(
        Effect.mapError(
          (cause) => new EngineStore.EngineStoreError({ operation: "receipt", cause }),
        ),
      ),
    answered: Effect.succeed,
    act: Effect.gen(function* () {
      const state = yield* store.load(crew);
      const envelope = {
        ...key,
        conversationId: crew,
        principal: crewPrincipal(by),
        command: { _tag: "Press" as const, press: command, door: { refusal: null } },
      };
      const decision = crewDomain.decide(state, envelope, 2000);
      return (yield* store.commit({ envelope, decision, state, now: 2000 })).result;
    }),
  });
});

/** The deliveries asked for a crewmate, and the crew with its home applied. */
const deliveries = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly payload_json: string }>`
    SELECT payload_json FROM engine_effect WHERE conversation_id = ${crew} AND kind = 'crew.deliver'
  `;
  return rows.filter(({ payload_json }) => payload_json.includes("Mind the menu")).length;
});
const applied = Effect.gen(function* () {
  const store = (yield* EngineStore.makeEngineStore()).owner(crewDomain);
  let n = 0;
  const commit = Effect.fnUntraced(function* (command: CrewOwnerCommand) {
    const state = yield* store.load(crew);
    const envelope = {
      commandId: CommandId.make(`apply-${++n}`),
      conversationId: crew,
      principal: crewPrincipal(ANA),
      command,
    };
    const decision = crewDomain.decide(state, envelope, 1000);
    expect(decision._tag).toBe("Accept");
    return (yield* store.commit({ envelope, decision, state, now: 1000 })).state;
  });
  const { effects } = yield* commit({
    _tag: "Press",
    press: { _tag: "apply" },
    door: { refusal: null },
    home: home(lead(), writer("backend")),
  });
  for (const [id, pending] of Object.entries(effects)) {
    yield* commit({
      _tag: "EffectSettled",
      effectId: EffectId.make(id),
      outcome: {
        kind: "ok",
        value: pending.kind === "crew.lane.create" ? { _tag: "ready" } : {},
      },
    });
  }
});

// witness: apps/server/src/zerops/crew/engine/crewPressOnce.ts | requestKeyOf(principal.subject, press) → digest(press._tag)
it.effect(
  "CD-PRESSKEPT: The same crew press sent again after a restart hears its first answer and asks for one delivery, and the same name with other words is refused; breaks: a crewmate gets one message twice, or the page reads other words as sent",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "claudeAgent" });
      yield* world.boot;
      yield* world.within(applied);
      const first = yield* world.within(press(says("Mind the menu"), FIRST));
      expect(first).toMatchObject({ _tag: "Accepted" });
      yield* world.kill;
      yield* world.boot;
      const again = yield* world.within(press(says("Mind the menu"), FIRST));
      expect([again._tag, "seq" in again && again.seq]).toEqual([
        first._tag,
        "seq" in first && first.seq,
      ]);
      for (const other of [
        says("Mind the menus"),
        { ...says("Mind the menu"), handle: "backend" } as CrewCommand,
        { _tag: "startFresh", handle: "backend" } as CrewCommand,
      ]) {
        expect(yield* world.within(press(other, FIRST))).toMatchObject({
          _tag: "Rejected",
          rejection: { reason: "other-words" },
        });
      }
      expect(yield* world.within(deliveries)).toBe(1);
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewPressOnce.ts | digest([principal.subject, pressId]) → digest([pressId])
it.effect(
  "CD-PRESSONCE: Two deliberate equal messages, and another person's press of the same name, all reach the builder; breaks: a message is lost because somebody said the same before",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "claudeAgent" });
      yield* world.boot;
      yield* world.within(applied);
      const words = says("Mind the menu");
      for (const [id, by] of [
        [FIRST, ANA],
        ["press-000000000002", ANA],
        [FIRST, BEN],
      ] as const) {
        expect(yield* world.within(press(words, id, by))).toMatchObject({ _tag: "Accepted" });
      }
      expect(yield* world.within(deliveries)).toBe(3);
    }),
);

const TAKEN: CommandResult = { _tag: "Accepted", seq: 7 } as CommandResult;

// witness: apps/server/src/zerops/crew/engine/crewPressOnce.ts | since === null ? Effect.fail(failure) : ports.answered(since), → Effect.fail(failure),
it.effect(
  "CD-PRESSRACE: A press whose upload its first copy already took hears that copy's answer, one the crew never took hears its own failure, and nobody hears of a press they may no longer make; breaks: a message that arrived reads as not sent",
  () =>
    Effect.gen(function* () {
      const tried = (receipts: ReadonlyArray<CommandResult | null>, allowed: boolean) => {
        const left = [...receipts];
        return Effect.exit(
          pressOnce<string, string, never>({
            allowed: allowed ? Effect.void : Effect.fail("no longer allowed"),
            receipt: Effect.sync(() => left.shift() ?? null),
            act: Effect.fail("upload gone"),
            answered: (result) => Effect.succeed(result._tag),
          }),
        );
      };
      expect(yield* tried([null, TAKEN], true)).toEqual(Exit.succeed("Accepted"));
      expect(yield* tried([null, null], true)).toEqual(Exit.fail("upload gone"));
      expect(yield* tried([TAKEN], false)).toEqual(Exit.fail("no longer allowed"));
    }),
);

// witness: packages/contracts/src/zeropsCrew.ts | !CREW_HOME_PRESSES.has(command._tag) && →
it("CD-PRESSHOME: Only a direct press the crew itself takes is kept by name: not one that writes the crews' home, a read, an agent's, or one with no name; breaks: a half-done change of the crew's home answers as done", () => {
  const kept = (
    command: CrewCommand,
    by: CrewPressPrincipal = ANA,
    id: string | undefined = FIRST,
  ) => crewPressKey(command, by, id) !== undefined;
  expect(kept({ _tag: "startFresh", handle: "backend" })).toBe(true);
  expect(kept({ _tag: "removeCrew" })).toBe(false);
  expect(kept({ _tag: "apply" })).toBe(false);
  expect(kept({ _tag: "landing" })).toBe(false);
  expect(crewPressKey(says("Go on"), ANA, undefined)).toBeUndefined();
  const selection =
    "\n\n<terminal_context>\n- Terminal 1 lines 3-4:\n  3 | exit 1\n  4 | \n</terminal_context>";
  expect(crewPressKey(says(`See @terminal-1:3-4 now${selection}`), ANA, FIRST)?.requestKey).toBe(
    crewPressKey(says("See  now"), ANA, FIRST)?.requestKey,
  );
  const withPicture = (id: string, name: string) =>
    crewPressKey(
      {
        ...says("Look"),
        attachments: [{ type: "image", id, name, mimeType: "image/png", sizeBytes: 4 }],
      } as CrewCommand,
      ANA,
      FIRST,
    )?.requestKey;
  expect(withPicture("upload-1", "a.png")).toBe(withPicture("upload-2", "a.png"));
  expect(withPicture("upload-1", "a.png")).not.toBe(withPicture("upload-1", "b.png"));
  expect(kept(says("Go on"), { kind: "crew", startedBy: "user-1" } as CrewPressPrincipal)).toBe(
    false,
  );
});
