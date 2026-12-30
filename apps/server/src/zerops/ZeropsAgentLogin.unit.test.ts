import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ZeropsAgentLoginError, ZeropsUserId } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { make, type ZeropsAgentLoginOptions } from "./ZeropsAgentLogin.ts";
import { makeLoginHomes } from "./zeropsLoginHomes.ts";
import { memorySignInStore, signInStoreAt } from "./zeropsSignIns.ts";

const EVA = ZeropsUserId.make("eva");
const unused = {} as never;

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | (yield* signIns.signedAt)[key] !== kept) return; → true) return;
it.effect(
  "RH-CREDENTIAL-GONE: A login whose credential goes stops being its signer's once the absence stands, still named as theirs last; one whose credential comes back stays theirs",
  () =>
    Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      yield* signIns.save("claude-code", { by: EVA });
      yield* signIns.save("codex", { by: EVA });
      const held = yield* Queue.unbounded<ReadonlyArray<readonly [string, boolean]>>();
      const options: ZeropsAgentLoginOptions = {
        terminalManager: unused,
        zeropsAgentAuth: unused,
        homes: unused,
        isZeropsEnvironment: true,
        signIns,
        credentialsHeld: Stream.fromQueue(held),
      };
      yield* make(options);

      yield* Queue.offer(held, [
        ["claude-code", true],
        ["codex", true],
      ]);
      yield* Queue.offer(held, [
        ["claude-code", false],
        ["codex", false],
      ]);
      yield* Queue.offer(held, [["codex", true]]);
      yield* TestClock.adjust("11 seconds");

      expect(yield* signIns.load).toEqual({ codex: { by: EVA } });
      expect(yield* signIns.lastSigners).toEqual({ "claude-code": EVA, codex: EVA });
    }).pipe(Effect.scoped),
);

const FORMER = ZeropsUserId.make("u-former");
const NEXT = ZeropsUserId.make("u-next");
const refusal = new ZeropsAgentLoginError({ reason: "unavailable", detail: "refused" });

// witness: apps/server/src/zerops/zeropsSignIns.ts | if (!(yield* write(cleared)) && known !== undefined) { → if (known === undefined) {
it.effect(
  "RH-SIGNER-REPLACEMENT: A new credential never runs under the former signer, after a refused write and a restart too, and a sign-in that took stays one; breaks: a turn runs on one person's account in another's name, or a Mate with an unreadable record signs nobody in",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      for (const [found, fault, outcome, moves, now, restarted] of [
        ["readable", "none", "Success", true, NEXT, NEXT],
        ["readable", "clear", "Failure", false, FORMER, FORMER],
        ["readable", "move", "Failure", false, FORMER, FORMER],
        ["readable", "save", "Success", true, NEXT, undefined],
        ["unreadable", "none", "Success", true, NEXT, NEXT],
        ["unreadable", "clear", "Success", true, NEXT, undefined],
      ] as const) {
        const dir = yield* fs.makeTempDirectoryScoped();
        const kept = `${dir}/sign-ins.json`;
        yield* (yield* signInStoreAt(dir)).save("codex", { by: FORMER });
        if (found === "unreadable") yield* fs.writeFileString(kept, "{");
        const store = yield* signInStoreAt(dir);
        const block = Effect.gen(function* () {
          yield* fs.rename(kept, `${dir}/aside`);
          yield* fs.makeDirectory(kept);
        }).pipe(Effect.orDie);
        let moved = false;
        if (fault === "clear") yield* block;
        const result = yield* Effect.result(
          store.save(
            "codex",
            { by: NEXT },
            Effect.gen(function* () {
              if (fault === "move") return yield* refusal;
              moved = true;
              if (fault === "save") yield* block;
            }),
          ),
        );
        if (fault === "clear" || fault === "save") {
          yield* fs.remove(kept, { recursive: true });
          yield* fs.rename(`${dir}/aside`, kept);
        }
        const row = `${found}, ${fault}`;
        expect([row, result._tag, moved]).toEqual([row, outcome, moves]);
        expect([row, (yield* store.load)["codex"]?.by]).toEqual([row, now]);
        const after = yield* signInStoreAt(dir);
        expect([row, (yield* after.load)["codex"]?.by]).toEqual([row, restarted]);
      }
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/zeropsSignIns.ts | const current = writes.withPermits(1)(Ref.get(kept)); → const current = Ref.get(kept);
it.effect(
  "RH-SIGNER-MID-MOVE: Who signed a login in is answered once its credential's move ends; breaks: a hand-over during the move finds nobody to sign out and the Mate keeps the former owner's account",
  () =>
    Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      const moving = yield* Deferred.make<void>();
      const moved = yield* Deferred.make<void>();
      yield* signIns
        .save(
          "codex",
          { by: FORMER },
          Effect.andThen(Deferred.succeed(moving, undefined), Deferred.await(moved)),
        )
        .pipe(Effect.forkScoped);
      yield* Deferred.await(moving);
      const read = yield* signIns.load.pipe(Effect.forkChild({ startImmediately: true }));
      yield* Deferred.succeed(moved, undefined);
      expect(yield* Fiber.join(read)).toEqual({ codex: { by: FORMER } });
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/zeropsLoginHomes.ts | yield* install(move.pipe( → yield* Effect.ignore(move); yield* install(move.pipe(
it.effect(
  "RH-SIGN-IN-REFUSED: A sign-in whose signer cannot be kept, or that was cancelled, leaves the login's credential and account as they were",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const home = yield* fs.makeTempDirectoryScoped();
      const homes = yield* makeLoginHomes(home);
      const account = (name: string) => JSON.stringify({ oauthAccount: { emailAddress: name } });
      const read = Effect.all([
        fs.readFileString(`${home}/.claude/.credentials.json`),
        fs.readFileString(`${home}/.claude.json`),
      ]);
      yield* fs.makeDirectory(`${home}/.claude`);
      yield* fs.writeFileString(`${home}/.claude/.credentials.json`, "former");
      yield* fs.writeFileString(`${home}/.claude.json`, account("former"));
      const target = { key: "claude-code", agentId: "claude-code" } as const;
      const scratch = (yield* homes.prepare(target))["CLAUDE_CONFIG_DIR"];
      yield* fs.writeFileString(`${scratch}/.credentials.json`, "next");
      yield* fs.writeFileString(`${scratch}/.claude.json`, account("next"));

      yield* Effect.flip(homes.commit(target, () => Effect.fail(refusal)));
      expect(yield* read).toEqual(["former", account("former")]);
      yield* homes.commit(target, (move) => move);
      expect(yield* read).toEqual(["next", account("next")]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/zeropsSignIns.ts | kept.reason === "invalid-document" → true
it.effect(
  "RH-READ-FAULT: A failed read preserves other signers and a failed clear leaves the former credential in place across restart",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const dir = yield* fs.makeTempDirectoryScoped();
      const file = `${dir}/sign-ins.json`;
      const before = yield* signInStoreAt(dir);
      yield* before.save("codex", { by: FORMER });
      yield* before.save("claude-code", { by: NEXT });
      let readDenied = true;
      let writeDenied = true;
      const fail = (method: string) =>
        Effect.fail(
          PlatformError.systemError({ _tag: "PermissionDenied", module: "FileSystem", method }),
        );
      const store = yield* signInStoreAt(dir).pipe(
        Effect.provideService(FileSystem.FileSystem, {
          ...fs,
          readFileString: (name, encoding) =>
            readDenied && name === file
              ? fail("readFileString")
              : fs.readFileString(name, encoding),
          rename: (from, to) => (to === file && writeDenied ? fail("rename") : fs.rename(from, to)),
        }),
      );
      let moved = false;
      const result = yield* Effect.result(
        store.save(
          "codex",
          { by: NEXT },
          Effect.sync(() => {
            moved = true;
          }),
        ),
      );
      const restarted = yield* signInStoreAt(dir);
      expect([result._tag, moved, (yield* restarted.load)["codex"]?.by]).toEqual([
        "Failure",
        false,
        FORMER,
      ]);
      writeDenied = false;
      expect((yield* Effect.result(store.save("codex", { by: NEXT })))._tag).toBe("Failure");
      expect(yield* (yield* signInStoreAt(dir)).load).toEqual(yield* before.load);
      readDenied = false;
      expect(yield* store.load).toEqual(yield* before.load);
      yield* store.save("codex", { by: NEXT });
      expect(yield* (yield* signInStoreAt(dir)).load).toEqual({
        codex: { by: NEXT },
        "claude-code": { by: NEXT },
      });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
