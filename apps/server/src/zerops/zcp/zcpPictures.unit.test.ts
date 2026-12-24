import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import { issueAssetUrl, resolveAsset } from "../../assets/AssetAccess.ts";
import { keepAnswerPictures } from "../../assets/AnswerPictures.ts";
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
const asked = (root: string, id: string, threadId = thread) =>
  issueAssetUrl({
    resource: { _tag: "workspace-file", threadId, path: `${root}/${id}` },
    workspaceRoot: root,
  });
const servedPath = (issued: { readonly relativeUrl: string } | null) => {
  const [token, name] = (issued?.relativeUrl ?? "").split("/").slice(3);
  return resolveAsset(token ?? "", decodeURIComponent(name ?? "")).pipe(
    Effect.map((served) => served?.path),
  );
};

// As the server runs: its config's directory under a temporary root, a fixed signing key.
const provided = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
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
  );

const zcpStore = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cwd = (yield* ServerConfig.ServerConfig).cwd;
  const pictures = path.join(cwd, ".zcp", "state", "pictures");
  yield* fs.makeDirectory(pictures, { recursive: true });
  return { fs, cwd, file: (id: string) => path.join(pictures, `${id}.png`) };
});

// witness: apps/server/src/zerops/zcpPictures.ts | ".zcp", "state", "pictures" → ".zcp", "state", "shots"
it.effect(
  "ZC-SHOT: A picture a Mate's answer shows by zcp's id, ![x](shot-3), is served from the file zcp keeps it in under the Mate's directory, one zcp does not keep is not found, and a target that only looks like an id (shot-03) stays a workspace file; breaks: the chat shows Image unavailable for every picture the Mate took",
  () =>
    Effect.gen(function* () {
      const { fs, cwd, file } = yield* zcpStore;
      yield* fs.writeFile(file("shot-3"), PNG);

      const issued = yield* asked(cwd, "shot-3").pipe(Effect.orElseSucceed(() => null));
      expect(issued?.imageDimensions).toEqual({ width: 1, height: 1 });
      expect(Array.from(yield* fs.readFile((yield* servedPath(issued)) ?? ""))).toEqual(
        Array.from(PNG),
      );

      const pruned = yield* Effect.flip(asked(cwd, "shot-4"));
      expect(pruned._tag).toBe("AssetWorkspaceAssetNotFoundError");
      const lookalike = yield* Effect.flip(asked(cwd, "shot-03"));
      expect(lookalike._tag).toBe("AssetPreviewTypeValidationError");
    }).pipe(provided),
);

// witness: apps/server/src/zerops/zcpPictures.ts | const id = NodePath.basename(inside); → const id = inside;
it.effect(
  "ZC-SHOT-CHECKOUT: A picture in the answer of a conversation that holds a code checkout, asked as the id joined onto that checkout under the workspace root (/var/www/weatherpool-2/shot-3), is served from zcp's file as when asked from the root, and a target outside the root is never a picture; breaks: every picture in a conversation working on a checkout shows Image unavailable",
  () =>
    Effect.gen(function* () {
      const { fs, cwd, file } = yield* zcpStore;
      yield* fs.writeFile(file("shot-8"), PNG);

      const fromCheckout = yield* issueAssetUrl({
        resource: { _tag: "workspace-file", threadId: thread, path: `${cwd}/weatherpool-2/shot-8` },
        workspaceRoot: cwd,
      }).pipe(Effect.orElseSucceed(() => null));
      expect(fromCheckout?.imageDimensions).toEqual({ width: 1, height: 1 });
      expect(Array.from(yield* fs.readFile((yield* servedPath(fromCheckout)) ?? ""))).toEqual(
        Array.from(PNG),
      );

      const outside = yield* Effect.flip(
        issueAssetUrl({
          resource: { _tag: "workspace-file", threadId: thread, path: "/elsewhere/shot-8" },
          workspaceRoot: cwd,
        }),
      );
      expect(outside._tag).toBe("AssetWorkspacePathValidationError");
    }).pipe(provided),
);

// witness: apps/server/src/assets/AssetAccess.ts | const retainedSource = zcpPicture ?? requestedMediaPath; → const retainedSource = requestedMediaPath;
it.effect(
  "ZC-SHOT-KEPT: A zcp picture an answer shows stays with its conversation after zcp prunes its file: kept as the answer is recorded, or at the first serve of an older answer, and served from the conversation's copy; another conversation asking the pruned id finds nothing; breaks: a picture vanishes from a chat a week after the Mate took it",
  () =>
    Effect.gen(function* () {
      const { fs, cwd, file } = yield* zcpStore;
      yield* fs.writeFile(file("shot-5"), PNG);
      yield* fs.writeFile(file("shot-6"), PNG);

      // Recorded: the answer names shot-5 (and shot-7, which zcp never kept).
      const { pictures: sizes } = yield* keepAnswerPictures(
        thread,
        'Home: ![home](shot-5 "Homepage"), and ![none](shot-7).',
        { workspaceRoot: cwd, folder: `${cwd}/checkout` },
      );
      expect(sizes).toMatchObject([{ target: "shot-5", width: 1, height: 1 }]);
      // An older answer's shot-6 is kept at its first serve.
      yield* asked(cwd, "shot-6");
      yield* fs.remove(file("shot-5"));
      yield* fs.remove(file("shot-6"));

      const recorded = yield* issueAssetUrl({
        resource: { _tag: "workspace-file", threadId: thread, path: sizes[0]?.asset ?? "" },
        workspaceRoot: cwd,
      });
      expect(recorded.imageDimensions).toEqual({ width: 1, height: 1 });
      // The same picture named from the checkout its conversation holds is the same copy.
      for (const id of ["shot-6", "checkout/shot-6"]) {
        const issued = yield* asked(cwd, id).pipe(Effect.orElseSucceed(() => null));
        expect(issued?.imageDimensions).toEqual({ width: 1, height: 1 });
        expect(Array.from(yield* fs.readFile((yield* servedPath(issued)) ?? ""))).toEqual(
          Array.from(PNG),
        );
      }
      const elsewhere = yield* Effect.flip(asked(cwd, "shot-5", ThreadId.make("thread-2")));
      expect(elsewhere._tag).toBe("AssetWorkspaceAssetNotFoundError");
      const never = yield* Effect.flip(asked(cwd, "shot-7"));
      expect(never._tag).toBe("AssetWorkspaceAssetNotFoundError");
    }).pipe(provided),
);
