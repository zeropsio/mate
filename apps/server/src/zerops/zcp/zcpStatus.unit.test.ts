import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";

import * as ServerConfig from "../../config.ts";
import { resolveZeropsEnvironment } from "../ZeropsEnvironment.ts";
import { make } from "../ZeropsZcpStatus.ts";

// witness: apps/server/src/zerops/ZeropsZcpStatus.ts | if (file === undefined || file["version"] !== 1) return undefined; → if (file === undefined) return undefined;
it.effect(
  "ZC-STATUS-READ: zcp's status file is read only while it holds version 1, and one of another version, one that holds no JSON or cannot be read, and a removed one all read as no status; breaks: a zcp released with a new status format has its fields misread as the old ones",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "zcp-status-" });
      const file = path.join(dir, "mate-status.json");
      const config = yield* ServerConfig.ServerConfig;
      let denied = false;
      const status = yield* make.pipe(
        Effect.provideService(ServerConfig.ServerConfig, {
          ...config,
          zerops: resolveZeropsEnvironment({
            projectId: "TEST000000000000000023",
            apiHost: undefined,
            statusFile: file,
          }),
        }),
        Effect.provideService(FileSystem.FileSystem, {
          ...fs,
          readFileString: (name, encoding) =>
            name === file && denied
              ? Effect.fail(
                  PlatformError.systemError({
                    _tag: "PermissionDenied",
                    module: "FileSystem",
                    method: "readFileString",
                  }),
                )
              : fs.readFileString(name, encoding),
        }),
      );
      const standUp = (state: string) =>
        JSON.stringify({ version: 1, standup: { state, startedAt: "2026-12-11T06:00:00Z" } });
      const cases = [
        { label: "version 1", contents: standUp("running"), expected: "running" },
        { label: "no JSON", contents: '{"version": 1, "standup": {', expected: undefined },
        {
          label: "another version",
          contents: JSON.stringify({ version: 2, standup: { state: "running" } }),
          expected: undefined,
        },
        { label: "cannot be read", contents: standUp("done"), denied: true, expected: undefined },
        { label: "read again", contents: standUp("done"), expected: "done" },
        { label: "removed", removed: true, expected: undefined },
      ];
      for (const scenario of cases) {
        if (scenario.removed) yield* fs.remove(file);
        if (scenario.contents !== undefined) yield* fs.writeFileString(file, scenario.contents);
        denied = scenario.denied === true;
        expect((yield* status.current)?.standup?.state, scenario.label).toBe(scenario.expected);
      }
    }).pipe(
      Effect.scoped,
      Effect.provide(
        ServerConfig.layerTest(process.cwd(), { prefix: "zcp-status-config-" }).pipe(
          Layer.provideMerge(NodeServices.layer),
        ),
      ),
    ),
);
