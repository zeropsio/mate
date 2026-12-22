// @effect-diagnostics nodeBuiltinImport:off -- a disposable directory, and the store's own script run by a plain shell.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { ProcessRunner } from "../processRunner.ts";
import { rootFileKeyStore, type StoredVoiceKey } from "./VoiceKeys.ts";

// witness: apps/server/src/voice/VoiceKeys.ts | || { code=$?; rm -f "$1.new"; exit "$code"; } →
it.effect(
  "VC-NOTRACE: A key that could not be put in its place is an error and leaves no copy behind; breaks: a key nobody sees lies on the disk",
  () =>
    Effect.gen(function* () {
      const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "voice-key-"));
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => NodeFS.rmSync(dir, { recursive: true, force: true })),
      );
      const bin = NodePath.join(dir, "bin");
      NodeFS.mkdirSync(bin);
      const tool = (name: string, code: number) =>
        NodeFS.writeFileSync(NodePath.join(bin, name), `#!/bin/sh\nexit ${code}\n`, {
          mode: 0o755,
        });
      tool("chown", 0);
      tool("mv", 3);
      // As `sudo -n sh -c …` runs it, without the sudo.
      const runner = ProcessRunner.of({
        run: ({ args, stdin }) =>
          Effect.sync(() => {
            const ran = NodeChildProcess.spawnSync("sh", args.slice(2), {
              input: stdin,
              encoding: "utf8",
              env: { PATH: `${bin}:/usr/bin:/bin` },
            });
            return { stdout: ran.stdout, stderr: ran.stderr, code: ran.status } as never;
          }),
      });
      const store = rootFileKeyStore(runner, NodePath.join(dir, "key"));
      const key = { key: "sk-test-key-abcd" } as unknown as StoredVoiceKey;
      const refused = yield* store.write(key).pipe(Effect.flip, Effect.option);
      expect(Option.isSome(refused)).toBe(true);
      expect(NodeFS.readdirSync(dir)).toEqual(["bin"]);
    }).pipe(Effect.scoped),
);
