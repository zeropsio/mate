import { expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { AuthSessionId, DEFAULT_TERMINAL_ID, ZeropsUserId, WS_METHODS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as Base64Url from "effect/encoding/Base64Url";

import * as ServerConfig from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import type { MateOwner } from "../zerops/ZeropsMateOwner.ts";
import * as TerminalManager from "./Manager.ts";
import * as PtyAdapter from "./PtyAdapter.ts";
import { registerTerminalRpc } from "./registerTerminalRpc.ts";
import { placedName } from "./terminalPlace.ts";
import { make } from "./TerminalsOfOwner.ts";

const ANNA = ZeropsUserId.make("anna");
const BEN = ZeropsUserId.make("ben");
const thread = "conversation";

/** Shells that echo what is typed, in a terminal manager over real history files. */
const mate = Effect.gen(function* () {
  let pid = 100;
  const openers: (string | undefined)[] = [];
  const pty = Layer.succeed(PtyAdapter.PtyAdapter, {
    spawn: ({ env }) =>
      Effect.sync(() => {
        const data = new Set<(text: string) => void>();
        const exit = new Set<(event: PtyAdapter.PtyExitEvent) => void>();
        openers.push(env?.MATE_OPENED_BY);
        pid += 1;
        return {
          pid,
          write: (text) => data.forEach((each) => each(text)),
          resize: () => undefined,
          kill: () => exit.forEach((each) => each({ exitCode: 0, signal: null })),
          onData: (each) => (data.add(each), () => void data.delete(each)),
          onExit: (each) => (exit.add(each), () => void exit.delete(each)),
        } satisfies PtyAdapter.PtyProcess;
      }),
  });
  const fs = yield* FileSystem.FileSystem;
  const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "terminals-of-owner-" });
  const terminals = yield* TerminalManager.make().pipe(
    Effect.provide(
      Layer.mergeAll(pty, ProcessRunner.layer, ServerConfig.layerTest(cwd, cwd)).pipe(
        Layer.provideMerge(NodeServices.layer),
      ),
    ),
  );
  let owner: MateOwner = ANNA;
  const told = yield* PubSub.unbounded<void>();
  const { terminalLogsDir: logsDir } = yield* ServerConfig.ServerConfig.pipe(
    Effect.provide(ServerConfig.layerTest(cwd, cwd)),
  );
  /** What the server runs from its start on. */
  const starts = make({
    mateOwner: { owner: Effect.sync(() => owner), changes: Stream.fromPubSub(told) },
    terminals,
    logsDir,
  });
  const calls = (person: ZeropsUserId) =>
    registerTerminalRpc({
      terminalManager: terminals,
      currentSessionId: AuthSessionId.make(person),
      person,
      owner: Effect.sync(() => owner),
      isTheirs: () => true,
      admit: (_method, effect) => effect,
    });
  /** What a person sees when they open the terminal, and what they then type into it. */
  const opens = (person: ZeropsUserId, terminalId: string, types?: string) =>
    Effect.gen(function* () {
      const seen = yield* calls(person)[WS_METHODS.terminalOpen]({
        threadId: thread,
        terminalId,
        cwd,
      });
      if (types !== undefined)
        yield* terminals.write({ threadId: thread, terminalId, data: types });
      return seen.history;
    });
  return {
    logsDir,
    starts,
    calls,
    cwd,
    opens,
    openers,
    named: (next: MateOwner) => void (owner = next),
    /** HQ tells the running server whose the Mate is now. */
    tells: (next: MateOwner) =>
      Effect.andThen(
        Effect.sync(() => void (owner = next)),
        PubSub.publish(told, undefined),
      ),
    leaves: (person: ZeropsUserId) => terminals.closeOpenedBy(AuthSessionId.make(person)),
    /** Whose outputs stand on disk, one word a file. */
    stored: Effect.map(fs.readDirectory(logsDir), (names) =>
      names
        .map((name) =>
          name.startsWith(placedName(ANNA, ""))
            ? "anna"
            : name.startsWith(placedName(BEN, ""))
              ? "ben"
              : "unnamed",
        )
        .toSorted(),
    ),
  };
});

const provided = <A, E>(
  body: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | Scope.Scope>,
) => body.pipe(Effect.scoped, Effect.provide(NodeServices.layer));

// witness: apps/server/src/terminal/Manager.ts | return path.join(logsDir, placedName(person, name)); → return path.join(logsDir, name);
it.live(
  "TM-OWNER-EMPTY: A terminal's stored output is the person's who opened it and an open reads only its caller's own, so a new owner begins empty before anything is deleted; breaks: the next owner opens the terminal and reads what the former one did there",
  () =>
    provided(
      Effect.gen(function* () {
        const { opens, named, leaves } = yield* mate;
        yield* opens(ANNA, DEFAULT_TERMINAL_ID, "anna's default");
        yield* opens(ANNA, "second", "anna's second");
        yield* leaves(ANNA);
        // Its owner reads theirs again after the connection ended.
        expect(yield* opens(ANNA, "second")).toBe("anna's second");
        yield* leaves(ANNA);
        named(BEN);
        for (const terminalId of [DEFAULT_TERMINAL_ID, "second"])
          expect(yield* opens(BEN, terminalId, "ben's own")).toBe("");
        yield* leaves(BEN);
        expect(yield* opens(BEN, "second")).toBe("ben's own");
      }),
    ),
);

// witness: apps/server/src/terminal/registerTerminalRpc.ts | owns: person !== undefined && person === named, → owns: false,
it.live(
  "TM-OWNER-STILLRUNS: A former owner's terminal that still runs when the new owner opens it, or looks at it, ends first; breaks: the new owner is shown the former one's shell in the moment of the hand-over",
  () =>
    provided(
      Effect.gen(function* () {
        const { cwd, opens, named, calls } = yield* mate;
        yield* opens(ANNA, "opened", "anna types");
        yield* opens(ANNA, "looked at", "anna types");
        named(BEN);
        expect(yield* opens(BEN, "opened")).toBe("");
        const seen = yield* calls(BEN)
          [WS_METHODS.terminalAttach]({ threadId: thread, terminalId: "looked at", cwd })
          .pipe(Stream.runHead, Effect.map(Option.getOrUndefined));
        expect(seen).toMatchObject({ type: "snapshot", snapshot: { history: "" } });
        // The look ended it and deleted nothing: HQ has told of no new owner here.
        named(ANNA);
        expect(yield* opens(ANNA, "opened")).toBe("anna types");
      }),
    ),
);

// witness: apps/server/src/terminal/TerminalsOfOwner.ts | yield* mateOwner.changes.pipe( → yield* clear; yield* mateOwner.changes.pipe(
it.live(
  "TM-OWNER-GONE: A start deletes no stored output, whoever the kept owner is; HQ telling the running server of a new owner ends everybody else's terminals and deletes their output, never the owner's; breaks: a restart on an outdated owner deletes the present one's output, or a hand-over leaves the former one's",
  () =>
    provided(
      Effect.gen(function* () {
        const { opens, named, tells, leaves, starts, stored } = yield* mate;
        for (const person of [ANNA, BEN]) {
          named(person);
          yield* opens(person, person, `${person}'s own`);
          yield* leaves(person);
        }
        // The server kept Anna; the Mate is Ben's.
        named(ANNA);
        yield* starts;
        yield* opens(ANNA, "still runs", "anna types");
        yield* Effect.sleep("50 millis");
        expect(yield* stored).toEqual(expect.arrayContaining(["anna", "ben"]));
        yield* tells(BEN);
        yield* stored.pipe(
          Effect.repeat({ until: (whose) => !whose.includes("anna") }),
          Effect.timeout("2 seconds"),
        );
        yield* leaves(ANNA);
        expect(yield* stored).toEqual(["ben"]);
        expect(yield* opens(BEN, BEN)).toBe("ben's own");
      }),
    ),
);

// witness: apps/server/src/terminal/Manager.ts | if (session.person === input.person || (session.process !== null && !input.owns)) return; → if (session.person === input.person) return;
it.live(
  "TM-OWNER-CLAIM: On a Mate nobody owns a running terminal is shared by those who may operate it and each reads their own again after it ended; breaks: two people at it end each other's shells, or one's output is lost to the other's look",
  () =>
    provided(
      Effect.gen(function* () {
        const { opens, named, leaves } = yield* mate;
        named(null);
        yield* opens(ANNA, "one", "anna's own");
        expect(yield* opens(BEN, "one")).toBe("anna's own");
        yield* leaves(ANNA);
        expect(yield* opens(BEN, "one")).toBe("");
        yield* leaves(BEN);
        expect(yield* opens(ANNA, "one")).toBe("anna's own");
      }),
    ),
);

// witness: apps/server/src/terminal/Manager.ts | const nextPath = historyPath(person, threadId, terminalId); → const nextPath = path.join(logsDir, terminalPart(path.basename(historyPath(person, threadId, terminalId))));
it.live(
  "TM-OWNER-BEFORE: An output stored before it carried a name is shown to nobody, the owner included, and stays where it is; breaks: the next owner of a Mate handed over earlier reads what the former one did there",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { opens, tells, starts, stored, logsDir } = yield* mate;
        const encoded = `terminal_${Base64Url.encode(thread)}`;
        for (const name of [thread, encoded, `${encoded}_${Base64Url.encode("second")}`])
          yield* fs.writeFileString(path.join(logsDir, `${name}.log`), "from before");
        yield* starts;
        for (const terminalId of [DEFAULT_TERMINAL_ID, "second"])
          expect(yield* opens(ANNA, terminalId, "anna types")).toBe("");
        yield* tells(BEN);
        yield* Effect.sleep("100 millis");
        expect(yield* stored).toEqual(["unnamed", "unnamed", "unnamed"]);
        for (const terminalId of [DEFAULT_TERMINAL_ID, "second"])
          expect(yield* opens(BEN, terminalId)).toBe("");
      }),
    ),
);

// witness: apps/server/src/terminal/Manager.ts | terminalEnv.MATE_OPENED_BY = session.person; → terminalEnv.MATE_OPENED_BY = session.threadId;
it.live(
  "TM-OPENER: The shell carries the admitted person even when the opener supplies another mark",
  () =>
    provided(
      Effect.gen(function* () {
        const { calls, cwd, openers } = yield* mate;
        yield* calls(ANNA)[WS_METHODS.terminalOpen]({
          threadId: thread,
          terminalId: "shell",
          cwd,
          env: { MATE_OPENED_BY: BEN },
        });
        expect(openers).toEqual([ANNA]);
      }),
    ),
);
