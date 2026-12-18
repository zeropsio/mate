import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import { issueAssetUrl, resolveAsset } from "../../assets/AssetAccess.ts";
import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import * as ServerConfig from "../../config.ts";
import * as ProjectFaviconResolver from "../../project/ProjectFaviconResolver.ts";
import * as T3ProjectFileLoader from "../../project/T3ProjectFileLoader.ts";
import * as WorkspacePaths from "../../workspace/WorkspacePaths.ts";

// A 1x1 PNG, as zerops_browser's screenshot is a PNG.
const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  ),
  (c) => c.charCodeAt(0),
);

const thread = ThreadId.make("thread-1");
// As the chat asks: the id joined onto the thread's workspace root (classifyMarkdownImageSource).
const asked = (root: string, id: string) =>
  issueAssetUrl({
    resource: { _tag: "workspace-file", threadId: thread, path: `${root}/${id}` },
    workspaceRoot: root,
  });

// witness: apps/server/src/zerops/zcpPictures.ts | ".zcp", "state", "pictures" → ".zcp", "state", "shots"
it.effect(
  "ZC-SHOT: A picture a Mate's answer shows by zcp's id, ![x](shot-3), is served from the file zcp keeps it in under the Mate's directory, one zcp no longer keeps is not found, and a target that only looks like an id (shot-03) stays a workspace file; breaks: the chat shows Image unavailable for every picture the Mate took",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const cwd = (yield* ServerConfig.ServerConfig).cwd;
      const pictures = path.join(cwd, ".zcp", "state", "pictures");
      yield* fs.makeDirectory(pictures, { recursive: true });
      yield* fs.writeFile(path.join(pictures, "shot-3.png"), PNG);

      const issued = yield* asked(cwd, "shot-3").pipe(Effect.orElseSucceed(() => null));
      expect(issued?.imageDimensions).toEqual({ width: 1, height: 1 });
      const [token, name] = (issued?.relativeUrl ?? "").split("/").slice(3);
      const served = yield* resolveAsset(token ?? "", decodeURIComponent(name ?? ""));
      expect(served?.path).toBe(yield* fs.realPath(path.join(pictures, "shot-3.png")));

      const pruned = yield* Effect.flip(asked(cwd, "shot-4"));
      expect(pruned._tag).toBe("AssetWorkspaceAssetNotFoundError");
      const lookalike = yield* Effect.flip(asked(cwd, "shot-03"));
      expect(lookalike._tag).toBe("AssetPreviewTypeValidationError");
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(
            AssetSigningKey,
            AssetSigningKey.of({ get: Effect.succeed(new Uint8Array(32)) }),
          ),
          ProjectFaviconResolver.layer.pipe(Layer.provide(T3ProjectFileLoader.layer)),
        ).pipe(
          Layer.provideMerge(WorkspacePaths.layer),
          Layer.provideMerge(
            Layer.unwrap(
              Effect.gen(function* () {
                const fs = yield* FileSystem.FileSystem;
                const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "zcp-pictures-" });
                return ServerConfig.layerTest(cwd, { prefix: "zcp-pictures-base-" });
              }),
            ),
          ),
          Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
        ),
      ),
    ),
);
