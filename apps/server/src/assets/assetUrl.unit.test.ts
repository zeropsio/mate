// @effect-diagnostics nodeBuiltinImport:off - the store under test writes through node:fs.
import * as NodeFSP from "node:fs/promises";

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
import type { RecordText } from "../engine/read/recordTexts.ts";
import type { ProjectionSnapshotQuery } from "../orchestration/Services/ProjectionSnapshotQuery.ts";
import * as ProjectFaviconResolver from "../project/ProjectFaviconResolver.ts";
import * as T3ProjectFileLoader from "../project/T3ProjectFileLoader.ts";
import { callerFolders } from "../workspace/callerFolders.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import { keepAnswerPictures } from "./AnswerPictures.ts";
import { resolveAsset } from "./AssetAccess.ts";
import { AssetSigningKey } from "./AssetSigningKey.ts";
import { createAssetUrl } from "./assetUrl.ts";
import { ContentAssets, contentAssetsAt, KEPT_FILE_MAX_BYTES } from "./ContentAssets.ts";
import * as RetainedMedia from "./RetainedMedia.ts";
import { retainMedia, TemporaryMediaRoots } from "./RetainedMedia.ts";

const thread = ThreadId.make("thread-1");
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><text>canary</text></svg>';
const READER = mateReach({ conversation: "reads", role: "READ_ONLY" });
const WORKER = mateReach({ conversation: "operates", role: "BASIC_USER" });
const COLLEAGUE = mateReach({ conversation: "reads", role: "BASIC_USER" });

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
let record: Array<RecordText> = [];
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

// The project is the conversation's workspace alone; where a path really leads is WS-READBOUND's.
const callerOf = (reach: typeof READER) => ({
  reach: Effect.succeed(reach),
  opensFolder: callerFolders(Effect.succeed(reach), {
    workspaceBound: (path) =>
      Effect.succeed(path === workspaceRoot || path.startsWith(`${workspaceRoot}/`)),
  }),
});

const asked = (
  reach: typeof READER,
  resource: { readonly _tag: "media-file" | "workspace-file"; readonly path: string },
  imageMode?: "reference",
) =>
  createAssetUrl({
    projectionSnapshotQuery: {} as ProjectionSnapshotQuery["Service"],
    caller: callerOf(reach),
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

// witness: apps/server/src/assets/assetUrl.ts | const opens = Result.getOrElse(inProject, () => false); → const opens = true;
it.effect(
  "AS-COLLEAGUE: A person with Full access who does not operate the Mate opens any file of its project and, outside it, only what the conversation shows, that file alone; the Mate's operator opens both; breaks: a colleague can no longer open a file of the project or a picture the answer shows, or another person's reads leave the project",
  () =>
    provided(
      Effect.gen(function* () {
        const { root, secret, shot } = yield* disk;
        workspaceRoot = root;
        record = [];
        for (const _tag of ["media-file", "workspace-file"] as const)
          expect(yield* asked(COLLEAGUE, { _tag, path: "diagram.svg" })).toBe("signed");
        for (const path of [secret, "../outside.svg", "~/outside.svg"])
          expect(yield* asked(COLLEAGUE, { _tag: "media-file", path })).toBe(
            "AssetWorkspaceAssetNotFoundError",
          );
        expect(yield* asked(WORKER, { _tag: "media-file", path: secret })).toBe("signed");
        said(`Done: ![Home](${shot})`);
        expect(yield* asked(COLLEAGUE, { _tag: "media-file", path: shot })).toBe("signed");
        expect(yield* asked(COLLEAGUE, { _tag: "media-file", path: secret })).toBe(
          "AssetWorkspaceAssetNotFoundError",
        );
      }),
    ),
);

// witness: apps/server/src/assets/assetUrl.ts | ...(opens ? {} : { exactFile: true }), → ...{},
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
            caller: callerOf(reach),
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
        yield* keepAnswerPictures(thread, `Here: ![Stage](<${shot}> "stage")`, {
          workspaceRoot: root,
          folder: root,
        });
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

// witness: apps/server/src/assets/ImageAsset.ts | (yield* findKeptOfGone(resource, sourcePath)); → null;
it.effect(
  "AS-KEPT-GONE: A picture kept by its path opens after its original is gone, asked as the chat asks for it and as a panel does, for a person who works there and one who only reads, and never for a file nothing kept; breaks: the pictures an answer showed read couldn't load once their checkout is cleared",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { root, secret, shot } = yield* disk;
        workspaceRoot = root;
        record = [];
        said(`Here: ![Stage](${shot}) ![Never](${secret})`);
        yield* retainMedia({
          resource: { _tag: "workspace-file", threadId: thread, path: shot },
          sourcePath: shot,
          canonicalFile: yield* fs.realPath(shot),
        });
        yield* fs.remove(shot);
        yield* fs.remove(secret);
        for (const reach of [WORKER, READER]) {
          expect([
            yield* asked(reach, { _tag: "workspace-file", path: shot }, "reference"),
            yield* asked(reach, { _tag: "workspace-file", path: shot }),
            yield* asked(reach, { _tag: "media-file", path: shot }, "reference"),
          ]).toEqual(["signed", "signed", "signed"]);
          expect(yield* asked(reach, { _tag: "workspace-file", path: secret }, "reference")).toBe(
            "AssetImageAccessError",
          );
        }
      }).pipe(Effect.provideService(TemporaryMediaRoots, [])),
    ),
);

// witness: apps/server/src/assets/RetainedMedia.ts | if (name.startsWith(PENDING)) → if (name === PENDING)
it.effect(
  "AS-KEPT-UNFINISHED: A server's start removes the copies a killed server left half made and leaves every kept one; breaks: each kill in the middle of a copy holds its space on the Mate's disk for good",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { shot } = yield* disk;
        const kept = yield* retainMedia({
          resource: { _tag: "workspace-file", threadId: thread, path: shot },
          sourcePath: shot,
          canonicalFile: yield* fs.realPath(shot),
        });
        const assets = yield* RetainedMedia.retainedMediaDirectory;
        const before = (yield* fs.readDirectory(assets)).toSorted();
        yield* fs.makeDirectory(path.join(assets, ".pending-killed"));
        yield* fs.writeFileString(path.join(assets, ".pending-killed", "media"), "half");
        yield* Layer.build(RetainedMedia.layer);
        expect((yield* fs.readDirectory(assets)).toSorted()).toEqual(before);
        expect(yield* fs.readFileString(path.join(assets, kept ?? ""))).toBe(SVG);
      }),
    ),
);

const SHOWN = {
  threadId: thread,
  ownerId: "answer-1",
  name: "shot.svg",
  provenance: "capture",
} as const;

// witness: apps/server/src/assets/RetainedMedia.ts | Effect.andThen(removeUnfinishedCopies, removeUnfinishedContent), → removeUnfinishedCopies,
it.effect(
  "AS-CONTENT-UNFINISHED: A server's start removes what a killed server left half written beside the pictures, pages and records it keeps, and leaves every kept one; breaks: each kill in the middle of keeping a film holds its space on the Mate's disk for good",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const store = contentAssetsAt((yield* ServerConfig.ServerConfig).stateDir);
        yield* Effect.promise(() => store.ingestBytes(Buffer.from(SVG), SHOWN));
        const folders = [
          "originals",
          "occurrences",
          "backfills",
          "pages",
          "pages/bindings",
          "previews/objects",
          "previews/recipes",
        ].map((folder) => path.join(store.directory, folder));
        for (const folder of folders) yield* fs.makeDirectory(folder, { recursive: true });
        const files = fs
          .readDirectory(store.directory, { recursive: true })
          .pipe(Effect.map((names) => names.toSorted()));
        const before = yield* files;
        for (const folder of folders)
          yield* fs.writeFileString(
            path.join(folder, "one.pending-00000000-0000-4000-8000-000000000000"),
            "half",
          );
        yield* Layer.build(RetainedMedia.layer);
        expect(yield* files).toEqual(before);
      }),
    ),
);

// witness: apps/server/src/assets/ContentAssets.ts | if (PENDING_NAME.test(name) && !this.staged.has(file)) → if (PENDING_NAME.test(name))
it.effect(
  "AS-CONTENT-BEINGWRITTEN: A picture being kept while the start clears what a killed server left is kept whole; breaks: a picture an answer showed in the server's first moment is lost",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const directory = yield* fs.makeTempDirectoryScoped({ prefix: "content-assets-" });
        const store: ContentAssets = new ContentAssets(directory, async (staging, bytes) => {
          await NodeFSP.writeFile(staging, bytes);
          await store.removeUnfinished();
        });
        const kept = yield* Effect.promise(() => store.ingestBytes(Buffer.from(SVG), SHOWN));
        expect(kept.original.status).toBe("ready");
      }),
    ),
);

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const drawing = (width: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="10"/>`;

// witness: apps/server/src/assets/RetainedMedia.ts | if (yield* fs.exists(sourcePath)) return null; →
it.effect(
  "AS-KEPT-NOW: A file asked for by its path opens as it stands while it is there, as a text shows it and as a panel or an editor opens it, and as its kept copy once it is gone; breaks: a person opens, or edits and saves over, the picture an old answer showed instead of today's",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root } = yield* disk;
        workspaceRoot = root;
        record = [];
        const home = path.join(root, "home.svg");
        yield* fs.writeFileString(home, drawing(20));
        yield* retainMedia({
          resource: { _tag: "workspace-file", threadId: thread, path: home },
          sourcePath: home,
          canonicalFile: yield* fs.realPath(home),
        });
        yield* fs.writeFileString(home, drawing(30));
        const width = (_tag: "workspace-file" | "media-file") =>
          createAssetUrl({
            projectionSnapshotQuery: {} as ProjectionSnapshotQuery["Service"],
            caller: callerOf(WORKER),
          })({
            resource: { _tag, threadId: thread, path: home },
            imageMode: "reference",
          }).pipe(
            Effect.map((image) =>
              "imageDimensions" in image ? image.imageDimensions?.width : null,
            ),
          );
        expect([yield* width("workspace-file"), yield* width("media-file")]).toEqual([30, 30]);
        yield* fs.remove(home);
        expect([yield* width("workspace-file"), yield* width("media-file")]).toEqual([20, 20]);
      }),
    ),
);

// witness: apps/server/src/assets/AnswerPictures.ts | pictures.push({ target, asset: `mate-asset:${id}`, width, height }); → pictures.push({ target, width, height });
it.effect(
  "AS-KEPT-AS-SHOWN: Two answers that name one path each keep the picture that lay there when they were recorded, opened by both kinds of reader after the file is changed and then gone, and by no other conversation; breaks: an old answer shows a picture made since, or a new one the picture before",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root } = yield* disk;
        workspaceRoot = root;
        record = [];
        const at = { workspaceRoot: root, folder: root };
        const home = path.join(root, "home.svg");
        yield* fs.writeFileString(home, drawing(20));
        const {
          pictures: [first],
        } = yield* keepAnswerPictures(thread, "![Home](home.svg)", at);
        yield* fs.writeFileString(home, drawing(30));
        const {
          pictures: [second],
        } = yield* keepAnswerPictures(thread, "![Home](home.svg)", at);
        const other = ThreadId.make("thread-2");
        const {
          pictures: [elsewhere],
        } = yield* keepAnswerPictures(other, "![Home](home.svg)", at);
        yield* fs.remove(home);
        expect([first?.width, second?.width]).toEqual([20, 30]);
        // A picture its answer names no copy of is asked for by its path, as the chat does.
        const of = (reach: typeof READER, asset = home) =>
          asked(reach, { _tag: "workspace-file", path: asset }, "reference");
        for (const reach of [WORKER, READER])
          expect([
            yield* of(reach, first?.asset),
            yield* of(reach, second?.asset),
            yield* of(reach, elsewhere?.asset),
          ]).toEqual(["signed", "signed", "AssetImageAccessError"]);
        expect(first?.asset).not.toBe(second?.asset);
      }),
    ),
);

// witness: apps/server/src/assets/recordNames.ts | if (node.type === "imageReference" && node.identifier !== undefined) → if (node.type === "none" && node.identifier !== undefined)
it.effect(
  "AS-KEPT-NAMES: Every way an answer names a picture the chat draws keeps it: absolute, relative to the checkout it holds or to the workspace, with spaces, accents, parentheses or escapes, in angle brackets, as a file address, by reference, as raw HTML; a link, a code block's words, another site's picture and a file that is no picture keep nothing; breaks: a picture named that way vanishes with its checkout",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root } = yield* disk;
        const folder = path.join(root, "app");
        yield* fs.makeDirectory(folder);
        const names = ["plain", "plot(2)", "můj obrázek", "file", "ref", "raw", "bare", "linked"];
        for (const name of [...names, "coded"])
          yield* fs.writeFile(path.join(folder, `${name}.png`), PIXEL);
        yield* fs.writeFile(path.join(root, "root.png"), PIXEL);
        yield* fs.writeFileString(path.join(folder, "notes.txt"), "canary");
        const text = [
          `![A](${folder}/plain.png "Titled") ![B](./plot(2).png?v=2) ![C](<můj obrázek.png>)`,
          "![C again](m%C5%AFj%20obr%C3%A1zek.png) ![D](root.png) ![No](notes.txt)",
          `![E](file://${folder}/file.png) ![F][r] [link](linked.png)`,
          "![Site](https://example.test/plain.png) <img alt=x src='raw.png'>",
          "<img src=bare.png>",
          "[r]: ref.png",
          "```md\n![Code](coded.png)\n```",
        ].join("\n\n");
        const { pictures: kept } = yield* keepAnswerPictures(thread, text, {
          workspaceRoot: root,
          folder,
        });
        expect(kept.map(({ target }) => target).toSorted()).toEqual(
          [
            `${folder}/plain.png`,
            "./plot(2).png",
            "můj obrázek.png",
            "root.png",
            `${folder}/file.png`,
            "ref.png",
            "raw.png",
            "bare.png",
          ].toSorted(),
        );
      }),
    ),
);

// witness: apps/server/src/assets/AssetAccess.ts | (input.ownsThread?.(occurrence.threadId) ?? occurrence.threadId === resource.threadId); → true;
it.effect(
  "AS-KEPT-FILM: A film an answer shows plays as it was shown after its file is written over or gone, for who works and who only reads, from an address of its own; another conversation's film opens for neither; breaks: a walk-through a Mate showed says \"Film couldn't load\" once its folder is cleaned",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root } = yield* disk;
        workspaceRoot = root;
        record = [];
        const at = { workspaceRoot: root, folder: root };
        const walk = path.join(root, "walk.mp4");
        // Longer than one read of the copy.
        const shown = new Uint8Array(600_000).map((_, index) => index % 251);
        yield* fs.writeFile(walk, shown);
        const { films, pictures } = yield* keepAnswerPictures(thread, "![Walk](walk.mp4)", at);
        const other = yield* keepAnswerPictures(ThreadId.make("thread-2"), "![W](walk.mp4)", at);
        expect([films.map(({ target }) => target), pictures]).toEqual([["walk.mp4"], []]);
        const played = (reach: typeof READER, asset: string | undefined) =>
          Effect.gen(function* () {
            const { relativeUrl } = yield* createAssetUrl({
              projectionSnapshotQuery: {} as ProjectionSnapshotQuery["Service"],
              caller: callerOf(reach),
            })({ resource: { _tag: "workspace-file", threadId: thread, path: asset ?? "" } });
            const [token, name] = relativeUrl.slice("/api/assets/".length).split("/");
            const film = yield* resolveAsset(token ?? "", name ?? "");
            return [film?.mimeType, film && new Uint8Array(yield* fs.readFile(film.path))];
          }).pipe(Effect.catch((error) => Effect.succeed(error._tag)));
        yield* fs.writeFile(walk, new Uint8Array(9));
        expect(yield* played(WORKER, films[0]?.asset)).toEqual(["video/mp4", shown]);
        yield* fs.remove(walk);
        expect(yield* played(READER, films[0]?.asset)).toEqual(["video/mp4", shown]);
        for (const reach of [WORKER, READER])
          expect(yield* played(reach, other.films[0]?.asset)).toBe(
            "AssetWorkspaceAssetNotFoundError",
          );
      }).pipe(Effect.scoped),
    ),
);

// witness: apps/server/src/assets/AnswerPictures.ts | film ? "film" : "image", → "image",
it.effect(
  "AS-KEPT-DOOR: An answer keeps only what its path would show: a link named as a picture or a film that leads to any other file and an empty film are not kept; breaks: a file nobody showed reaches a Read-only watcher through a link's name",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root } = yield* disk;
        workspaceRoot = root;
        record = [];
        yield* fs.writeFileString(path.join(root, ".env"), "KEY=1");
        yield* fs.writeFileString(path.join(root, "real.mp4"), "film");
        yield* fs.writeFileString(path.join(root, "empty.mp4"), "");
        yield* fs.symlink(path.join(root, ".env"), path.join(root, "posing.mp4"));
        yield* fs.symlink(path.join(root, ".env"), path.join(root, "posing.png"));
        yield* fs.symlink(path.join(root, "real.mp4"), path.join(root, "linked.mp4"));
        const names = ["posing.mp4", "posing.png", "empty.mp4", "linked.mp4"];
        const kept = yield* keepAnswerPictures(
          thread,
          names.map((name) => `![x](${name})`).join(" "),
          { workspaceRoot: root, folder: root },
        );
        expect(kept.pictures).toEqual([]);
        expect(kept.films.map(({ target }) => target)).toEqual(["linked.mp4"]);
      }),
    ),
);

// witness: apps/server/src/assets/ContentAssets.ts | sizeBytes === 0 || sizeBytes > maxBytes → sizeBytes === 0
it.effect(
  "AS-KEPT-BOUND: A film or a picture over the largest kept with an answer is not copied with it, and still opens from its path while it lies there; breaks: one long recording fills a Mate's disk, or a large poster shows as a picture that couldn't load",
  () =>
    provided(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root } = yield* disk;
        workspaceRoot = root;
        record = [];
        const long = path.join(root, "long.mp4");
        yield* fs.writeFileString(long, "film");
        yield* fs.truncate(long, KEPT_FILE_MAX_BYTES + 1);
        const poster = path.join(root, "poster.png");
        yield* fs.writeFile(poster, PIXEL);
        yield* fs.truncate(poster, KEPT_FILE_MAX_BYTES + 1);
        const kept = yield* keepAnswerPictures(thread, "![Long](long.mp4) ![P](poster.png)", {
          workspaceRoot: root,
          folder: root,
        });
        expect(kept).toEqual({ pictures: [], films: [] });
        const drawn = yield* createAssetUrl({
          projectionSnapshotQuery: {} as ProjectionSnapshotQuery["Service"],
          caller: callerOf(WORKER),
        })({
          resource: { _tag: "workspace-file", threadId: thread, path: poster },
          imageMode: "reference",
        });
        expect(drawn.relativeUrl).toMatch(/^\/api\/assets\/objects\//);
        expect(yield* asked(WORKER, { _tag: "workspace-file", path: long })).toBe("signed");
      }),
    ),
);
