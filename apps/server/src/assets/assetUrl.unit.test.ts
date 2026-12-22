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

// The conversation's workspace and its record's stored texts, as the engine names them.
let workspaceRoot = "";
let markdownRoot: string | undefined;
let record: Array<{ readonly text: string; readonly words: boolean; readonly plain?: true }> = [];
const said = (text: string) =>
  record.push({ text: JSON.stringify({ kind: "note", text }), words: true });
const called = (body: object) =>
  record.push({ text: JSON.stringify({ kind: "call", ...body }), words: false });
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
              Effect.succeed({
                workspaceRoot,
                ...(markdownRoot === undefined ? {} : { markdownRoot }),
                ownsThread: (owner) => owner === thread,
                recordTexts: (needles) =>
                  Effect.succeed(
                    record.filter((entry) =>
                      needles.some((needle) =>
                        entry.text.includes(JSON.stringify(needle).slice(1, -1)),
                      ),
                    ),
                  ),
              }),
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

// witness: apps/server/src/assets/assetUrl.ts | if (context.recordTexts === undefined) return false; → return true;
it.effect(
  "AS-READER: A person who only reads a conversation opens exactly the files its record shows (an answer's picture by its absolute, relative or escaped path, a link), never another file of its workspace or of the container, nor one a worker previewed, nor one another conversation shows; breaks: a Read-only watcher downloads the project's .env or source by naming a path in its workspace (Jan's re-audit L-1)",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root, secret, shot } = yield* disk;
        workspaceRoot = root;
        record = [];
        yield* fs.writeFileString(path.join(root, ".env"), "TOKEN=canary");
        yield* fs.writeFileString(path.join(root, "my pic.svg"), SVG);
        yield* fs.makeDirectory(path.join(root, "site"));
        yield* fs.writeFileString(path.join(root, "site", "index.html"), "<p>canary</p>");
        yield* fs.writeFileString(path.join(root, "site", "app.js"), "canary()");
        // Nothing recorded: no file of the workspace, nor of the container.
        for (const asking of [".env", "diagram.svg", secret])
          for (const _tag of ["media-file", "workspace-file"] as const)
            expect(yield* asked(READER, { _tag, path: asking })).toBe(
              "AssetWorkspaceAssetNotFoundError",
            );
        // A worker previews a file: the reader still gets nothing of it.
        expect(yield* asked(WORKER, { _tag: "media-file", path: secret })).toBe("signed");
        expect(yield* asked(WORKER, { _tag: "workspace-file", path: "diagram.svg" })).toBe(
          "signed",
        );
        expect(yield* asked(READER, { _tag: "media-file", path: secret })).toBe(
          "AssetWorkspaceAssetNotFoundError",
        );
        expect(yield* asked(READER, { _tag: "workspace-file", path: "diagram.svg" })).toBe(
          "AssetWorkspaceAssetNotFoundError",
        );
        // The answer shows them: by absolute path, relative, escaped, and a page by its link.
        said(
          `Done: ![Home](${shot}), ![Diagram](./diagram.svg) ![Mine](my%20pic.svg) [page](site/index.html)`,
        );
        expect(yield* asked(READER, { _tag: "workspace-file", path: shot }, "reference")).toBe(
          "signed",
        );
        expect(yield* asked(READER, { _tag: "media-file", path: shot })).toBe("signed");
        expect(yield* asked(READER, { _tag: "media-file", path: "diagram.svg" })).toBe("signed");
        expect(
          yield* asked(READER, { _tag: "workspace-file", path: path.join(root, "my pic.svg") }),
        ).toBe("signed");
        expect(yield* asked(READER, { _tag: "workspace-file", path: "site/index.html" })).toBe(
          "signed",
        );
        // Still nothing else: the file beside the page, the secret, the workspace's .env.
        for (const asking of ["site/app.js", ".env", secret])
          expect(yield* asked(READER, { _tag: "workspace-file", path: asking })).toBe(
            "AssetWorkspaceAssetNotFoundError",
          );
        // A call reads the .env and the page's script and takes a screenshot: its row shows the
        // picture, never the files it read.
        called({ input: { path: path.join(root, ".env") }, output: "site/app.js read" });
        called({ input: { url: "https://example.com" }, imagePath: secret });
        for (const asking of [".env", "site/app.js"])
          expect(yield* asked(READER, { _tag: "workspace-file", path: asking })).toBe(
            "AssetWorkspaceAssetNotFoundError",
          );
        expect(yield* asked(READER, { _tag: "media-file", path: secret })).toBe("signed");
        // A name that only contains a named one, or climbs out of the workspace, is not named.
        said("See ![x](../outside/secret.svg) and ![y](iagram.svg)");
        expect(
          yield* asked(READER, {
            _tag: "workspace-file",
            path: path.join(root, "..", "outside", "secret.svg"),
          }),
        ).toBe("AssetWorkspaceAssetNotFoundError");
      }),
    ),
);

// witness: apps/server/src/assets/assetUrl.ts | ...(reader ? { exactFile: true } : {}), → ...{},
it.effect(
  "AS-READER-PAGE: The link a reader gets to a page the conversation shows opens that page alone, never a file beside it; breaks: a Read-only watcher opens a shown index.html and reads the folder's other files through its link (Jan's re-audit L-1)",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root } = yield* disk;
        workspaceRoot = root;
        record = [];
        yield* fs.makeDirectory(path.join(root, "site"));
        yield* fs.writeFileString(path.join(root, "site", "index.html"), "<p>canary</p>");
        said("Open [the page](site/index.html)");
        const claimsOf = (reach: typeof READER) =>
          createAssetUrl({
            projectionSnapshotQuery: {} as ProjectionSnapshotQuery["Service"],
            reach: Effect.succeed(reach),
          })({
            resource: { _tag: "workspace-file", path: "site/index.html", threadId: thread },
          }).pipe(
            Effect.map((issued) => {
              const token = issued.relativeUrl.split("/")[3] ?? "";
              return JSON.parse(atob(token.split(".")[0]!.replace(/-/g, "+").replace(/_/g, "/")))
                .kind;
            }),
          );
        expect(yield* claimsOf(READER)).toBe("workspace-file-exact");
        expect(yield* claimsOf(WORKER)).toBe("workspace-file");
      }),
    ),
);

// witness: apps/server/src/assets/assetUrl.ts | if (path.isAbsolute(target)) return path.resolve(target) === requested; → if (path.isAbsolute(target)) return false;
it.effect(
  "AS-ANSWERPICS: A reader who can read an answer can open every picture it shows by its path, wherever the file lies, and still no other file; breaks: a Read-only watcher sees a broken picture where the answer showed a screenshot saved outside the temporary directory",
  () =>
    provided(
      Effect.gen(function* () {
        const { root, secret, shot } = yield* disk;
        workspaceRoot = root;
        record = [];
        said(`Here: ![Stage](<${shot}> "stage")`);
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

// witness: apps/server/src/assets/AssetAccess.ts | film ? isLiteralFilmFile : isLiteralImageFile, → isLiteralImageFile,
it.effect(
  "AS-FILM: A film an answer shows opens by its path, in the workspace or in the Mate's own folders beside it, and a link named as a film that leads to any other file opens nothing; breaks: a crew's film of what it built stands in the chat as a picture that couldn't load",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root, secret } = yield* disk;
        workspaceRoot = root;
        record = [];
        const walk = path.join(path.dirname(secret), "walk.mp4");
        const posing = path.join(path.dirname(secret), "posing.mp4");
        yield* fs.writeFileString(walk, "film");
        yield* fs.writeFileString(path.join(root, "walk.webm"), "film");
        yield* fs.symlink(secret, posing);
        const opens = (reach: typeof READER, at: string) =>
          asked(reach, { _tag: "workspace-file", path: at });
        expect([yield* opens(WORKER, walk), yield* opens(WORKER, "walk.webm")]).toEqual([
          "signed",
          "signed",
        ]);
        expect(yield* opens(WORKER, posing)).toBe("AssetPreviewTypeValidationError");
        expect(yield* opens(READER, walk)).toBe("AssetWorkspaceAssetNotFoundError");
        said(`The whole walk: ![The walk](${walk})`);
        expect(yield* opens(READER, walk)).toBe("signed");
      }),
    ),
);

// witness: apps/server/src/assets/assetUrl.ts | return path.resolve(markdownRoot, relative) === requested; → return path.resolve(root, relative) === requested;
it.effect(
  "AS-READER-ROUTES: A reader opens every picture the chat draws from an answer, as the chat parses and joins it: relative to the conversation's sole checkout, a destination holding parentheses, a picture by reference, raw HTML, and an answer kept whole beside its preview; breaks: a Read-only watcher sees a broken picture the Owner sees (Jan's re-audit L-1, review of b86)",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root } = yield* disk;
        const checkout = path.join(root, "app");
        yield* fs.makeDirectory(path.join(checkout, "docs"), { recursive: true });
        for (const name of ["plot(2).svg", "ref.svg", "raw.svg", "beside.svg"])
          yield* fs.writeFileString(path.join(checkout, "docs", name), SVG);
        workspaceRoot = root;
        markdownRoot = checkout;
        record = [];
        // The chat joins a relative picture to the sole lease's checkout, never the workspace.
        said(
          "![Plot](docs/plot(2).svg)\n\n![Ref][r]\n\n[r]: docs/ref.svg\n\n<img src='docs/raw.svg'>",
        );
        for (const name of ["plot(2).svg", "ref.svg", "raw.svg"])
          expect(
            yield* asked(READER, {
              _tag: "workspace-file",
              path: path.join(checkout, "docs", name),
            }),
          ).toBe("signed");
        // The text of a long answer is kept whole beside its preview, as plain text.
        record.push({ text: "Long answer ![Beside](docs/beside.svg)", words: true, plain: true });
        expect(
          yield* asked(READER, {
            _tag: "workspace-file",
            path: path.join(checkout, "docs", "beside.svg"),
          }),
        ).toBe("signed");
        // Still exactly those: the workspace's same-named path is another file.
        expect(
          yield* asked(READER, {
            _tag: "workspace-file",
            path: path.join(root, "docs", "ref.svg"),
          }),
        ).toBe("AssetWorkspaceAssetNotFoundError");
        markdownRoot = undefined;
      }),
    ),
);
