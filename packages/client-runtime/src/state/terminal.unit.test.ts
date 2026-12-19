import {
  EnvironmentId,
  TerminalSessionLookupError,
  type TerminalAttachStreamEvent,
  TerminalUpdateInProgressError,
  WS_METHODS,
} from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { EnvironmentSupervisor } from "../connection/supervisor.ts";
import type { RpcSession } from "../rpc/session.ts";
import { terminalAttachStates, writeTerminal } from "./terminal.ts";
import {
  applyTerminalAttachStreamEvent,
  nextTerminalAttachSeedState,
  type TerminalBufferState,
  wakesAttachment,
} from "./terminalSession.ts";

const mate = EnvironmentId.make("mate");
const terminal = { threadId: "thread-1", terminalId: "term-1" };

const snapshot = (pid: number): TerminalAttachStreamEvent => ({
  type: "snapshot",
  snapshot: {
    ...terminal,
    cwd: "/var/www/app",
    worktreePath: null,
    status: "running",
    pid,
    history: "$ npm run dev\r\n",
    exitCode: null,
    exitSignal: null,
    label: "bash",
    updatedAt: "2026-12-19T10:00:00.000Z",
  },
});

const closed = (reason?: "openerLeft"): TerminalAttachStreamEvent => ({
  type: "closed",
  ...terminal,
  ...(reason === undefined ? {} : { reason }),
});

/** An attach that sends these events and stays open. */
const sends = (...events: ReadonlyArray<TerminalAttachStreamEvent>) =>
  Stream.concat(Stream.fromIterable(events), Stream.never);

/** A Mate's link whose sessions answer a terminal's attach and write as the test sets them. */
const link = Effect.gen(function* () {
  const session = yield* SubscriptionRef.make(Option.none<RpcSession>());
  const supervisor = {
    session,
    target: { environmentId: mate },
  } as unknown as EnvironmentSupervisor["Service"];
  const states = yield* SubscriptionRef.make<ReadonlyArray<TerminalBufferState>>([]);
  const attached = yield* terminalAttachStates({ ...terminal, cwd: "/var/www/app" }).pipe(
    Stream.runForEach((state) => SubscriptionRef.update(states, (all) => [...all, state])),
    Effect.provideService(EnvironmentSupervisor, supervisor),
    Effect.forkScoped,
  );
  // A new session of the link, whose nth attach (from 0) is `attach(n)`.
  const answering = (
    attach: (call: number) => Stream.Stream<TerminalAttachStreamEvent, unknown>,
  ) => {
    let calls = 0;
    return SubscriptionRef.set(
      session,
      Option.some({
        client: {
          [WS_METHODS.terminalAttach]: () => attach(calls++),
          [WS_METHODS.terminalWrite]: () => Effect.fail(new TerminalSessionLookupError(terminal)),
        },
      } as unknown as RpcSession),
    );
  };
  // The states so far once the last after the seed meets `reached`, or once the attach has ended
  // for good.
  const until = (reached: (state: TerminalBufferState) => boolean) =>
    Effect.raceFirst(
      SubscriptionRef.changes(states).pipe(
        Stream.filter((all) => all.length > 1 && reached(all.at(-1)!)),
        Stream.runHead,
        Effect.asVoid,
      ),
      Effect.asVoid(Fiber.await(attached)),
    ).pipe(Effect.andThen(SubscriptionRef.get(states)));
  return { supervisor, answering, until };
});

// witness: packages/client-runtime/src/state/terminalSession.ts | snapshot.pid !== null && snapshot.pid !== current.pid → snapshot.pid !== null
it("CF-NEWSHELL: A terminal attached again to another shell than the one it held says its shell is new, and one attached again to the same shell does not; breaks: a dev server that ended with the connection looks like it still runs behind the old scrollback", () => {
  const held = applyTerminalAttachStreamEvent(nextTerminalAttachSeedState(), snapshot(100));
  expect(applyTerminalAttachStreamEvent(held, snapshot(200)).newShell).toBe(true);
  expect(applyTerminalAttachStreamEvent(held, snapshot(100)).newShell).toBe(false);
});

// witness: packages/client-runtime/src/state/terminalSession.ts | wake === "gone" || !attachment.live → wake === "gone"
it("CF-WAKE: A gone shell asks any attachment to attach again, a write that reached the shell asks only one that is not live, and an attachment already asked is not asked again; breaks: a terminal refused while the Mate was updating stays refused although its shell takes keys", () => {
  expect(wakesAttachment({ asked: false, live: true }, "gone")).toBe(true);
  expect(wakesAttachment({ asked: false, live: false }, "gone")).toBe(true);
  expect(wakesAttachment({ asked: false, live: false }, "wrote")).toBe(true);
  expect(wakesAttachment({ asked: false, live: true }, "wrote")).toBe(false);
  expect(wakesAttachment({ asked: true, live: false }, "gone")).toBe(false);
  expect(wakesAttachment({ asked: true, live: false }, "wrote")).toBe(false);
});

// witness: packages/client-runtime/src/state/terminal.ts | onExpectedFailure: (cause) => → onDefect: (cause) =>
it.effect(
  "CF-ATTACHREFUSED: A terminal attach the Mate refuses shows an error and attaches again on the link's next session; breaks: a terminal whose attach failed once stays dead after the connection returns, typing into a shell nobody opens again",
  () =>
    Effect.gen(function* () {
      const { answering, until } = yield* link;
      yield* answering(() => Stream.fail(new TerminalUpdateInProgressError({})));
      const refused = yield* until((state) => state.status === "error");
      expect(refused.at(-1)).toMatchObject({ status: "error" });
      yield* answering(() => sends(snapshot(200)));
      const attached = yield* until((state) => state.pid === 200);
      expect(attached.at(-1)).toMatchObject({ status: "running", pid: 200, error: null });
    }),
);

// witness: packages/client-runtime/src/state/terminal.ts | Effect.catchIf(isTerminalShellGone, () => → Effect.catchIf((error) => !isTerminalShellGone(error), () =>
it.effect(
  "CF-SHELLGONE: A write the Mate answers with no such terminal ends quietly and attaches that terminal again, which opens its shell anew; breaks: every keystroke prints the Mate's lookup error and the terminal never comes back",
  () =>
    Effect.gen(function* () {
      const { supervisor, answering, until } = yield* link;
      yield* answering((call) => sends(snapshot(call === 0 ? 100 : 200)));
      yield* until((state) => state.pid === 100);
      const typed = yield* writeTerminal(mate, { ...terminal, data: "l" }).pipe(
        Effect.provideService(EnvironmentSupervisor, supervisor),
        Effect.exit,
      );
      expect(Exit.hasInterrupts(typed)).toBe(true);
      const attached = yield* until((state) => state.pid === 200);
      expect(attached.at(-1)).toMatchObject({ status: "running", pid: 200, newShell: true });
    }),
);

// witness: packages/client-runtime/src/state/terminal.ts | event.reason === "openerLeft" → event.reason !== "openerLeft"
it.effect(
  "CF-OPENERLEFT: A shell closed because its opener's connection ended opens a new shell in its place and the terminal stays, while a shell closed on request ends the terminal; breaks: a reconnect's late cleanup of the old socket closes the tab and deletes its scrollback",
  () =>
    Effect.gen(function* () {
      const { answering, until } = yield* link;
      yield* answering((call) =>
        call === 0 ? sends(snapshot(100), closed("openerLeft")) : sends(snapshot(200), closed()),
      );
      const states = yield* until((state) => state.status === "closed");
      const newShell = states.findIndex((state) => state.pid === 200);
      expect(newShell).toBeGreaterThan(1);
      expect(states[newShell]).toMatchObject({ status: "running", newShell: true });
      expect(states.slice(1, newShell).map((state) => state.status)).not.toContain("closed");
      expect(states.at(-1)).toMatchObject({ status: "closed" });
    }),
);

// witness: packages/client-runtime/src/rpc/client.ts | Cause.hasInterruptsOnly(cause) → !Cause.hasInterruptsOnly(cause)
it.effect(
  "CF-RESTART: A terminal attach the Mate ends as it stops for an update shows nothing and attaches again, to a new shell, on the link's next session; breaks: the terminal prints the runtime's interrupt text and shows a cursor with no shell until a reload",
  () =>
    Effect.gen(function* () {
      const { answering, until } = yield* link;
      yield* answering(() =>
        Stream.concat(Stream.make(snapshot(100)), Stream.fromEffect(Effect.interrupt)),
      );
      yield* until((state) => state.pid === 100);
      yield* answering(() => sends(snapshot(200)));
      const attached = yield* until((state) => state.pid === 200);
      expect(attached.at(-1)).toMatchObject({
        status: "running",
        pid: 200,
        error: null,
        newShell: true,
      });
    }),
);
