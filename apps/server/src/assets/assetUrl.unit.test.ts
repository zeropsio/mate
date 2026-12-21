import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import { mateReach } from "@t3tools/shared/mateReach";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { MateEngine } from "../engine/MateEngine.ts";
import { inertMateEngine } from "../engine/testing/inertEngine.ts";
import type { ProjectionSnapshotQuery } from "../orchestration/Services/ProjectionSnapshotQuery.ts";
import * as ProjectFaviconResolver from "../project/ProjectFaviconResolver.ts";
import * as T3ProjectFileLoader from "../project/T3ProjectFileLoader.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import { AssetSigningKey } from "./AssetSigningKey.ts";
import { createAssetUrl } from "./assetUrl.ts";
import { keepAnswerPictures, TemporaryMediaRoots } from "./RetainedMedia.ts";

const thread = ThreadId.make("thread-1");
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><text>canary</text></svg>';
const READER = mateReach({ conversation: "reads", role: "READ_ONLY" });
const WORKER = mateReach({ conversation: "operates", role: "BASIC_USER" });

// A workspace and, beside it under the temporary directory, a file of another project.
const disk = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "asset-reader-root-" });
  const outside = yield* fs.makeTempDirectoryScoped({ prefix: "asset-reader-outside-" });
  yield* fs.writeFileString(path.join(root, "diagram.svg"), SVG);
  yield* fs.writeFileString(path.join(outside, "secret.svg"), SVG);
  yield* fs.writeFileString(path.join(outside, "shot.svg"), SVG);
  return { root, secret: path.join(outside, "secret.svg"), shot: path.join(outside, "shot.svg") };
});

// The conversation's workspace, as the engine names it.
let workspaceRoot = "";
const provided = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provide(
      Layer.mergeAll(
        Layer.succeed(
          AssetSigningKey,
          AssetSigningKey.of({ get: Effect.succeed(new Uint8Array(32)) }),
        ),
        ProjectFaviconResolver.layer.pipe(Layer.provide(T3ProjectFileLoader.layer)),
        Layer.succeed(
          MateEngine,
          MateEngine.of({
            ...inertMateEngine,
            assetContext: () =>
              Effect.succeed({ workspaceRoot, ownsThread: (owner) => owner === thread }),
          }),
        ),
      ).pipe(
        Layer.provideMerge(WorkspacePaths.layer),
        Layer.provideMerge(
          Layer.unwrap(
            Effect.gen(function* () {
              const fs = yield* FileSystem.FileSystem;
              const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "asset-reader-cwd-" });
              return ServerConfig.layerTest(cwd, { prefix: "asset-reader-base-" });
            }),
          ),
        ),
        Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
      ),
    ),
  );

const asked = (
  reach: typeof READER,
  resource: { readonly _tag: "media-file" | "workspace-file"; readonly path: string },
  imageMode?: "reference",
) =>
  createAssetUrl({
    projectionSnapshotQuery: {} as ProjectionSnapshotQuery["Service"],
    reach: Effect.succeed(reach),
  })({ resource: { ...resource, threadId: thread }, ...(imageMode ? { imageMode } : {}) }).pipe(
    Effect.map(() => "signed"),
    Effect.catch((error) => Effect.succeed(error._tag)),
  );

// witness: apps/server/src/assets/assetUrl.ts | !(yield* readerMayOpen(input.resource, context.workspaceRoot)) → false
it.effect(
  "AS-READER: A person who only reads a conversation gets a link to a file of its workspace or one the conversation showed, never to another file of the container by its path; breaks: a Read-only watcher downloads any picture or diagram of the Mate's other projects by naming its path",
  () =>
    provided(
      Effect.gen(function* () {
        const { root, secret, shot } = yield* disk;
        workspaceRoot = root;
        expect(yield* asked(READER, { _tag: "media-file", path: secret })).toBe(
          "AssetWorkspaceAssetNotFoundError",
        );
        expect(yield* asked(READER, { _tag: "workspace-file", path: secret })).toBe(
          "AssetWorkspaceAssetNotFoundError",
        );
        expect(yield* asked(READER, { _tag: "media-file", path: "diagram.svg" })).toBe("signed");
        // An answer shows a temporary screenshot: its reader, asking first as the chat asks, sees it.
        yield* keepAnswerPictures(thread, `Done: ![Home](${shot})`);
        expect(yield* asked(READER, { _tag: "workspace-file", path: shot }, "reference")).toBe(
          "signed",
        );
        expect(yield* asked(READER, { _tag: "workspace-file", path: secret }, "reference")).toBe(
          "AssetWorkspaceAssetNotFoundError",
        );
        // The person working in it is shown the temporary file; the conversation keeps it, so its
        // reader sees the same picture.
        expect(yield* asked(WORKER, { _tag: "media-file", path: secret })).toBe("signed");
        expect(yield* asked(READER, { _tag: "media-file", path: secret })).toBe("signed");
      }),
    ),
);

// witness: apps/server/src/assets/RetainedMedia.ts | for (const target of targets) { → for (const target of targets) { if (!(yield* isTemporaryMediaPath(target).pipe(Effect.orElseSucceed(() => false)))) continue;
it.effect(
  "AS-ANSWERPICS: A reader who can read an answer can open every picture it shows by its path, wherever the file lies, and still no other file; breaks: a Read-only watcher sees a broken picture where the answer showed a screenshot saved outside the temporary directory",
  () =>
    provided(
      Effect.gen(function* () {
        const { root, secret, shot } = yield* disk;
        workspaceRoot = root;
        yield* keepAnswerPictures(thread, `Here: ![Stage](<${shot}> "stage")`);
        expect(yield* asked(READER, { _tag: "workspace-file", path: shot }, "reference")).toBe(
          "signed",
        );
        expect(yield* asked(READER, { _tag: "media-file", path: shot })).toBe("signed");
        expect(yield* asked(READER, { _tag: "workspace-file", path: secret }, "reference")).toBe(
          "AssetWorkspaceAssetNotFoundError",
        );
      }).pipe(Effect.provideService(TemporaryMediaRoots, [])),
    ),
);
