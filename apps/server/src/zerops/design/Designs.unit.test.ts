import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import type { DesignEvent, SpiEvent } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import { enrichedEvent } from "../../spi/enrich.ts";
import { revisionOf } from "./designFiles.ts";
import { EMPTY_DESIGN, identityOf, readDesign } from "./designRead.ts";
import { makeDesignDisk } from "./designDisk.ts";
import * as Designs from "./Designs.ts";
import { OpenFontsAway, type OpenFontSource } from "./openFonts.ts";

const SCREEN = '<!doctype html>\n<title>Home</title>\n<body class="p-4">Hello</body>\n';
const encode = (text: string) => new TextEncoder().encode(text);

const signingKey = Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) });

/** A workspace in a temporary folder holding `design/demo` with `files`, and the service over it. */
const workspace = (files: Readonly<Record<string, string>>, fonts?: OpenFontSource) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
    for (const [file, text] of Object.entries(files)) {
      const target = `${root}/design/demo/${file}`;
      yield* fs.makeDirectory(target.slice(0, target.lastIndexOf("/")), { recursive: true });
      yield* fs.writeFileString(target, text);
    }
    const designs = yield* Designs.make({
      root,
      disk: yield* makeDesignDisk,
      copies: Effect.succeed([""]),
      settled: Stream.never,
      guide: Effect.succeed("http://127.0.0.1:3773/api/mate/design/guide"),
      fonts,
    });
    return { fs, root, designs };
  });

const run = <A, E>(
  effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | AssetSigningKey | Scope.Scope>,
) => effect.pipe(Effect.scoped, Effect.provide(Layer.merge(NodeServices.layer, signingKey)));

// witness: apps/server/src/zerops/design/designDisk.ts | Option.isSome(now) && revisionOf(now.value) === edit.base; → Option.isSome(now);
it.effect(
  "DG-CONFLICT: A write whose base for one file is no longer the file's revision answers conflict with the files as they stand and writes none of its edits; breaks: a canvas edit made on an old copy overwrites what an agent wrote meanwhile",
  () =>
    run(
      Effect.gen(function* () {
        const { fs, root, designs } = yield* workspace({
          "home.html": SCREEN,
          "theme.css": "@theme { --color-brand: red; }",
        });
        yield* fs.writeFileString(
          `${root}/design/demo/theme.css`,
          "@theme { --color-brand: blue; }",
        );
        const result = yield* designs.write(
          {
            path: "design/demo",
            edits: [
              { file: "home.html", base: revisionOf(encode(SCREEN)), text: "<title>New</title>" },
              {
                file: "theme.css",
                base: revisionOf(encode("@theme { --color-brand: red; }")),
                text: "@theme { --color-brand: green; }",
              },
            ],
          },
          null,
        );
        assert.strictEqual(result._tag, "conflict");
        if (result._tag !== "conflict") return;
        assert.deepStrictEqual(
          result.files.map((file) => [file.file, file.text]),
          [
            ["home.html", SCREEN],
            ["theme.css", "@theme { --color-brand: blue; }"],
          ],
        );
        assert.strictEqual(yield* fs.readFileString(`${root}/design/demo/home.html`), SCREEN);
      }),
    ),
);

// witness: apps/server/src/zerops/design/designDisk.ts |         const stands = now._tag === "Success" && standsOn(step.edit, now.success); →         const stands = now._tag === "Success";
it.effect(
  "DG-NOOVERWRITE: A write of a design's file that somebody else writes between its look and its place never goes over theirs: theirs stands and the write is refused as a conflict; breaks: an agent's box written while Ana's step is put down is gone at HQ, at both Mates and on the canvas",
  () =>
    Effect.gen(function* () {
      const real = yield* FileSystem.FileSystem;
      const theirs = "<title>Theirs</title>";
      // Somebody writes the page just after the write looked at it and staged its own.
      const racing = FileSystem.FileSystem.of({
        ...real,
        writeFile: (file, data, options) =>
          Effect.tap(real.writeFile(file, data, options), () =>
            file.endsWith(".home.html.mate-write")
              ? real.writeFileString(file.replace(".home.html.mate-write", "home.html"), theirs)
              : Effect.void,
          ),
      });
      const { fs, root, designs } = yield* workspace({ "home.html": SCREEN }).pipe(
        Effect.provideService(FileSystem.FileSystem, racing),
      );
      yield* Effect.result(
        designs.write(
          {
            path: "design/demo",
            edits: [
              { file: "home.html", base: revisionOf(encode(SCREEN)), text: "<title>Mine</title>" },
            ],
          },
          null,
        ),
      );
      assert.strictEqual(yield* fs.readFileString(`${root}/design/demo/home.html`), theirs);
    }).pipe(run),
);

// witness: apps/server/src/zerops/design/designDisk.ts | for (const back of done.toReversed()) { → for (const back of done.slice(0, 0)) {
it.effect(
  "DG-ALLORNONE: A write whose second file cannot take its place puts the first file back as it was and answers unwritable; breaks: a half-applied edit leaves a screen naming a part that was never written",
  () =>
    Effect.gen(function* () {
      const real = yield* FileSystem.FileSystem;
      // The disk refuses the second file's place after the first one took its own.
      const refusing = FileSystem.FileSystem.of({
        ...real,
        rename: (from, to) =>
          to.endsWith("/card.html")
            ? Effect.fail(
                PlatformError.systemError({
                  _tag: "PermissionDenied",
                  module: "FileSystem",
                  method: "rename",
                  pathOrDescriptor: to,
                }),
              )
            : real.rename(from, to),
      });
      const { fs, root, designs } = yield* workspace({ "home.html": SCREEN }).pipe(
        Effect.provideService(FileSystem.FileSystem, refusing),
      );
      const result = yield* Effect.result(
        designs.write(
          {
            path: "design/demo",
            edits: [
              {
                file: "home.html",
                base: revisionOf(encode(SCREEN)),
                text: "<title>Changed</title>",
              },
              { file: "parts/card.html", base: null, text: "<template>card</template>" },
            ],
          },
          null,
        ),
      );
      assert.strictEqual(
        result._tag === "Failure" ? result.failure.failure : "written",
        "unwritable",
      );
      assert.strictEqual(yield* fs.readFileString(`${root}/design/demo/home.html`), SCREEN);
      assert.deepStrictEqual(yield* real.readDirectory(`${root}/design/demo/parts`), []);
    }).pipe(run),
);

// witness: apps/server/src/zerops/design/designDisk.ts | const [base, target] = yield* Effect.all([real(folder), real(path.join(folder, file))]); → const [base, target] = [folder, path.join(folder, file)];
it.effect(
  "DG-ESCAPE: A write to a file whose folder is a link leading out of the design is refused as outside the workspace and nothing is written outside; breaks: a design file links to the app's code and a canvas edit overwrites it",
  () =>
    run(
      Effect.gen(function* () {
        const { fs, root, designs } = yield* workspace({ "home.html": SCREEN });
        yield* fs.makeDirectory(`${root}/app`);
        yield* fs.symlink(`${root}/app`, `${root}/design/demo/parts`);
        const refused = yield* Effect.result(
          designs.write(
            {
              path: "design/demo",
              edits: [{ file: "parts/server.js", base: null, text: "owned" }],
            },
            null,
          ),
        );
        assert.strictEqual(
          refused._tag === "Failure" ? refused.failure.failure : "written",
          "outside_workspace",
        );
        assert.deepStrictEqual(yield* fs.readDirectory(`${root}/app`), []);
      }),
    ),
);

// witness: apps/server/src/zerops/design/designRead.ts | for (const pause of SETTLE_PAUSES_MS) { → for (const pause of SETTLE_PAUSES_MS.slice(0, 1)) {
it.effect(
  "DG-SETTLED: A screen still being written when it is read is sent only as it stands once its size and change time hold still; breaks: the canvas draws half a file and the person's next edit is made on it",
  () =>
    Effect.gen(function* () {
      const nodeFs = yield* FileSystem.FileSystem;
      const half = SCREEN.slice(0, 20);
      let firstRead = true;
      // The writer finishes the file just after the first read took its first half.
      const writing = FileSystem.FileSystem.of({
        ...nodeFs,
        readFile: (file) =>
          file.endsWith("/home.html") && firstRead
            ? Effect.tap(nodeFs.readFile(file), () => {
                firstRead = false;
                return nodeFs.writeFileString(file, SCREEN);
              })
            : nodeFs.readFile(file),
      });
      const { designs } = yield* workspace({ "home.html": half }).pipe(
        Effect.provideService(FileSystem.FileSystem, writing),
      );
      const read = yield* designs.read("design/demo");
      assert.strictEqual(read.state.files.get("home.html")?.text, SCREEN);
    }).pipe(run),
);

// witness: apps/server/src/zerops/design/designRead.ts | if (!kept) unread.push(file); → if (kept) unread.push(file);
it.effect(
  "DG-UNREAD: A screen that is there but does not read, with nothing read of it before, is named among the design's unread files, never left out unsaid; breaks: a page an agent is writing as its Mate starts is told to the canvas as gone",
  () =>
    Effect.gen(function* () {
      const nodeFs = yield* FileSystem.FileSystem;
      const denied = FileSystem.FileSystem.of({
        ...nodeFs,
        readFile: (file) =>
          file.endsWith("/home.html")
            ? Effect.fail(
                PlatformError.systemError({
                  _tag: "PermissionDenied",
                  module: "FileSystem",
                  method: "readFile",
                }),
              )
            : nodeFs.readFile(file),
      });
      const { designs } = yield* workspace({ "home.html": SCREEN, "plans.html": SCREEN }).pipe(
        Effect.provideService(FileSystem.FileSystem, denied),
      );
      const read = yield* designs.read("design/demo");
      assert.deepStrictEqual(
        { files: [...read.state.files.keys()], unread: read.state.unread },
        { files: ["plans.html"], unread: ["home.html"] },
      );
    }).pipe(run),
);

// witness: apps/server/src/zerops/design/designRead.ts | now.ctimeNs === seen.identity.ctimeNs; → true;
it.effect(
  "DG-REWRITTEN: A page rewritten in place with the same size and its modification time set back as it was is read again at the next look; breaks: after `cp -p`, `touch -r` or `tar x` over a page, the canvas keeps the page as it was",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const folder = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const page = `${folder}/home.html`;
      // 2026-01-01, in seconds.
      const long = 1_767_225_600;
      yield* fs.writeFileString(page, SCREEN.replace("Hello", "Alpha"));
      yield* fs.utimes(page, long, long);
      // Looked at well after its last change: nothing near the look makes it read again anyway.
      const written = yield* identityOf(page);
      yield* TestClock.setTime(Number(written!.ctimeNs / 1_000_000n) + 60_000);
      const before = yield* readDesign(folder, EMPTY_DESIGN);
      yield* fs.writeFileString(page, SCREEN.replace("Hello", "Omega"));
      yield* fs.utimes(page, long, long);
      const after = yield* readDesign(folder, before!);
      assert.include(after!.files.get("home.html")!.text, "Omega");
    }).pipe(run),
);

// witness: apps/server/src/zerops/design/designFiles.ts | (isDesignTextFile(file) || isDesignAssetFile(file)) && → true &&
it.effect(
  "DG-OTHERKINDS: A design's pages are read however many files of a kind Designs ignore stand beside them in its folder; breaks: a design holding an icon set in another format opens empty and says nothing, while the project still holds its pages",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const folder = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      // Listed before the pages, and more of them than a design is read with.
      yield* fs.makeDirectory(`${folder}/a-icons`);
      for (let icon = 0; icon < 450; icon++)
        yield* fs.writeFileString(`${folder}/a-icons/${String(icon).padStart(3, "0")}.eps`, "%!PS");
      yield* fs.writeFileString(`${folder}/home.html`, SCREEN);
      const read = yield* readDesign(folder, EMPTY_DESIGN);
      assert.deepStrictEqual([...read!.files.keys()], ["home.html"]);
    }).pipe(run),
);

// witness: apps/server/src/zerops/design/Designs.ts | yield* Deferred.await(turn.ended).pipe(Effect.timeoutOption(left)); → return Option.none();
it.effect(
  "DG-READTURN: Everybody who reads one design at the same moment is answered, each in turn, and while a read has run past its bound, as on a copy asleep, whoever asks hears at once that it did not answer and no read is started beside it; breaks: a design's history draws one picture of many, and its rows refuse to open",
  () =>
    Effect.gen(function* () {
      const nodeFs = yield* FileSystem.FileSystem;
      const asleep = yield* Deferred.make<void>();
      const begun = yield* Deferred.make<void>();
      let sleeps = false;
      let reads = 0;
      const copy = FileSystem.FileSystem.of({
        ...nodeFs,
        readFile: (file) =>
          Effect.suspend(() => {
            reads++;
            return sleeps
              ? Effect.andThen(Deferred.succeed(begun, undefined), Deferred.await(asleep)).pipe(
                  Effect.andThen(nodeFs.readFile(file)),
                )
              : nodeFs.readFile(file);
          }),
      });
      const { designs } = yield* workspace({ "home.html": SCREEN }).pipe(
        Effect.provideService(FileSystem.FileSystem, copy),
      );
      const read = Effect.map(Effect.result(designs.read("design/demo")), ({ _tag }) => _tag);
      const together = Array.from({ length: 5 }, () => read);
      assert.deepStrictEqual(
        yield* Effect.all(together, { concurrency: "unbounded" }),
        together.map(() => "Success"),
      );
      sleeps = true;
      const first = yield* Effect.forkScoped(read);
      yield* Deferred.await(begun);
      const second = yield* Effect.forkScoped(read);
      yield* TestClock.adjust("5 seconds");
      assert.deepStrictEqual(
        [yield* Fiber.join(first), yield* Fiber.join(second)],
        ["Failure", "Failure"],
      );
      const before = reads;
      assert.strictEqual(yield* read, "Failure");
      assert.strictEqual(reads, before);
    }).pipe(run),
);

// witness: apps/server/src/zerops/design/Designs.ts |           if (own !== undefined && !byCopy.has(own)) { →           if (false) {
it.effect(
  "DG-LISTFIRST: The first list a viewer is told holds the designs that are there, however long the server's own folder takes to be read; breaks: right after a Mate starts, or while it works hard, the list of designs turns into the page for starting a first one",
  () =>
    Effect.gen(function* () {
      const nodeFs = yield* FileSystem.FileSystem;
      const held = yield* Deferred.make<void>();
      const begun = yield* Deferred.make<void>();
      let reads = 0;
      const slow = FileSystem.FileSystem.of({
        ...nodeFs,
        readDirectory: (folder) =>
          folder.endsWith("/design")
            ? Effect.sync(() => reads++).pipe(
                Effect.andThen(Deferred.succeed(begun, undefined)),
                Effect.andThen(Deferred.await(held)),
                Effect.andThen(nodeFs.readDirectory(folder)),
              )
            : nodeFs.readDirectory(folder),
      });
      const { designs } = yield* workspace({ "home.html": SCREEN }).pipe(
        Effect.provideService(FileSystem.FileSystem, slow),
      );
      const told = yield* designs.list.pipe(Stream.runHead, Effect.forkScoped);
      yield* Deferred.await(begun);
      yield* TestClock.adjust("20 seconds");
      yield* Deferred.succeed(held, undefined);
      // The folder that did not answer is read again a moment later, and answers then. The disk is
      // real: the clock goes on until that read begins, however late, and stands while it answers.
      while (reads < 2 && told.pollUnsafe() === undefined) {
        yield* TestClock.adjust("100 millis");
        yield* Effect.promise(() => new Promise<void>((done) => setImmediate(done)));
      }
      assert.deepStrictEqual(
        Option.map(yield* Fiber.join(told), (list) => list.designs.map(({ path }) => path)),
        Option.some(["design/demo"]),
      );
    }).pipe(run),
);

// witness: apps/server/src/zerops/design/Designs.ts | changed === undefined || changed.has(design) → true
it.effect(
  "DG-LISTONE: A change in one design reads that design's folder again and no other's; breaks: every write in a design reads every design's folder, and in a project of many the list of designs is read and told over and over for a minute",
  () =>
    Effect.gen(function* () {
      const nodeFs = yield* FileSystem.FileSystem;
      const reads: Array<string> = [];
      const counted = FileSystem.FileSystem.of({
        ...nodeFs,
        readDirectory: (folder) =>
          Effect.andThen(
            Effect.sync(() => reads.push(folder)),
            nodeFs.readDirectory(folder),
          ),
      });
      const { fs, root, designs } = yield* workspace({ "home.html": SCREEN }).pipe(
        Effect.provideService(FileSystem.FileSystem, counted),
      );
      yield* fs.makeDirectory(`${root}/design/other`);
      yield* fs.writeFileString(`${root}/design/other/home.html`, SCREEN);
      const lists = yield* Queue.unbounded<ReadonlyArray<number>>();
      yield* designs.list.pipe(
        Stream.runForEach((list) =>
          Queue.offer(
            lists,
            list.designs.map(({ screens }) => screens),
          ),
        ),
        Effect.forkScoped,
      );
      assert.deepStrictEqual(yield* Queue.take(lists), [1, 1]);
      // A watch may fire once as it starts (macOS replays a folder's recent events): each write
      // after that reads its own design alone.
      const otherRead: Array<boolean> = [];
      for (let screen = 2; screen <= 6; screen++) {
        // The list rests after each telling (LIST_REST): the rest is over before the next write.
        yield* TestClock.adjust("1 second");
        reads.length = 0;
        const page = `${root}/design/demo/page-${String(screen)}.html`;
        yield* fs.writeFileString(page, SCREEN);
        // The write is told once the list's rest after its last telling is over, whichever came
        // last (another telling, the browser's answer): the clock goes on until it is, in steps,
        // the disk and its watch real between them.
        // The real time it waits, in live steps of 5 ms: 400 are two seconds.
        let steps = 0;
        for (;;) {
          const told = yield* Queue.poll(lists);
          if (Option.isSome(told) && told.value[0] === screen) break;
          if (Option.isNone(told)) {
            yield* TestClock.adjust("100 millis");
            yield* TestClock.withLive(Effect.sleep("5 millis"));
            steps++;
          }
          // macOS's watch now and then loses one write under load (Linux, where Mates run, does
          // not): one not told in two seconds is written once more.
          if (steps === 400) {
            yield* fs.writeFileString(page, SCREEN);
            steps = 0;
          }
        }
        otherRead.push(reads.some((folder) => folder.endsWith("/design/other")));
      }
      assert.strictEqual(
        otherRead.at(-1),
        false,
        `the other design was read: ${String(otherRead)}`,
      );
    }).pipe(run),
);

/** The folder watches this process holds open. */
const openWatches = () =>
  process.getActiveResourcesInfo().filter((resource) => resource === "FSEventWrap").length;
/** libuv closes a watch's handle a loop turn or two after `close()`: those turns, at most twenty. */
const watchesBackTo = (count: number) =>
  Effect.gen(function* () {
    for (let turn = 0; turn < 20 && openWatches() !== count; turn++) {
      yield* Effect.promise(() => new Promise<void>((done) => setImmediate(done)));
    }
    return openWatches();
  });

// witness: apps/server/src/zerops/design/Designs.ts | RcMap.make({ lookup: openDesign }) → RcMap.make({ lookup: openDesign, idleTimeToLive: Duration.infinity })
it.effect(
  "DG-WATCHCLOSES: Two viewers of one design share its one set of folder watches, and the watches close when the last viewer leaves; breaks: every canvas opened leaves a watch behind until the Mate runs out of them",
  () =>
    run(
      Effect.gen(function* () {
        const { designs } = yield* workspace({
          "home.html": SCREEN,
          "parts/card.html": "<template></template>",
        });
        const before = openWatches();
        const view = Effect.gen(function* () {
          const first = yield* Deferred.make<DesignEvent>();
          const fiber = yield* designs.subscribe("design/demo").pipe(
            Stream.runForEach((event) => Deferred.succeed(first, event)),
            Effect.forkScoped,
          );
          assert.strictEqual((yield* Deferred.await(first))._tag, "snapshot");
          return fiber;
        });
        const one = yield* view;
        const watching = openWatches() - before;
        const two = yield* view;
        assert.isAbove(watching, 0);
        assert.strictEqual(openWatches() - before, watching);
        yield* Fiber.interrupt(one);
        assert.strictEqual((yield* watchesBackTo(before)) - before, watching);
        yield* Fiber.interrupt(two);
        assert.strictEqual(yield* watchesBackTo(before), before);
      }),
    ),
);

// witness: apps/server/src/zerops/design/designFiles.ts | extension: ".svg", matches: isSvg → extension: ".svgz", matches: isSvg
it.effect(
  "DG-SVGPICTURE: An SVG in a design is a picture a screen loads by its address, one found on disk and one a person puts in alike; breaks: a logo in a screen draws as a broken picture, or dropping it in is refused",
  () =>
    run(
      Effect.gen(function* () {
        const logo =
          '<?xml version="1.0"?>\n<!-- drawn by hand -->\n<svg viewBox="0 0 8 8"></svg>\n';
        const { designs } = yield* workspace({ "home.html": SCREEN, "assets/logo.svg": logo });
        const put = yield* designs.putAsset(
          {
            path: "design/demo",
            name: "Our Mark.svg",
            base64: Buffer.from(logo).toString("base64"),
          },
          null,
        );
        const first = yield* designs.subscribe("design/demo").pipe(Stream.take(1), Stream.runHead);
        const snapshot = Option.getOrThrow(first);
        assert.strictEqual(put.file, "assets/our-mark.svg");
        assert.deepStrictEqual(
          snapshot._tag === "snapshot"
            ? snapshot.assets.map((asset) => asset.file).toSorted()
            : null,
          ["assets/logo.svg", "assets/our-mark.svg"],
        );
      }),
    ),
);

/** A 2 × 1 WebP picture as cwebp writes it, and a PNG's first bytes. */
const WEBP = Buffer.from(
  "524946461e000000574542505650384c110000002f010000000750b22257a6ff8188e87f0000",
  "hex",
).toString("base64");
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").toString("base64");

// witness: apps/server/src/zerops/design/Designs.ts |           if (kind === "tile") return; →           if (kind !== null) return;
it.effect(
  "DG-PHOTOFILE: A photo's file goes into the design under the exact name its editor gives: a tile there already is taken as it stands, a state written already is refused and keeps what it holds, a name outside a photo's folder or a file of another kind (a tile no PNG, a flat picture no WebP) is refused; breaks: a second Done writes over the state an undo or a colleague's page shows, or a photo's tile lands where a page's picture stands",
  () =>
    run(
      Effect.gen(function* () {
        const { fs, root, designs } = yield* workspace({ "home.html": SCREEN });
        const put = (file: string, base64 = file.endsWith(".png") ? PNG : WEBP) =>
          designs.putPhotoFile({ path: "design/demo", file, base64 }, null).pipe(Effect.result);
        const tile = "assets/egret.photo/t-0123456789abcdef.png";
        const flat = "assets/egret.photo/egret-1.webp";
        assert.deepStrictEqual((yield* put(tile))._tag, "Success");
        assert.deepStrictEqual((yield* put(tile))._tag, "Success");
        assert.deepStrictEqual((yield* put(flat))._tag, "Success");
        const again = yield* put(
          flat,
          Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPother").toString("base64"),
        );
        assert.strictEqual(again._tag === "Failure" ? again.failure.failure : null, "not_now");
        assert.deepStrictEqual(
          [...(yield* fs.readFile(`${root}/design/demo/${flat}`))],
          [...Buffer.from(WEBP, "base64")],
        );
        for (const refused of [
          "assets/egret.webp",
          "home.html",
          "assets/egret.photo/t-XYZ.png",
          "assets/egret.photo/heron-1.webp",
        ]) {
          const r = yield* put(refused);
          assert.strictEqual(r._tag === "Failure" ? r.failure.failure : null, "not_a_design_file");
        }
        for (const [file, base64] of [
          [tile.replace("0123", "9999"), WEBP],
          ["assets/egret.photo/egret-2.webp", PNG],
        ] as const) {
          const r = yield* put(file, base64);
          assert.strictEqual(r._tag === "Failure" ? r.failure.failure : null, "not_a_design_file");
        }
      }),
    ),
);

/** A TrueType file of two tables from literals: a name table calling it `family`, an OS/2 saying `weight`. */
const fontFile = (family: string, weight: number): Uint8Array => {
  const be16 = (...values: number[]) =>
    values.flatMap((value) => [(value >> 8) & 0xff, value & 0xff]);
  const be32 = (value: number) => [...be16(value >>> 16), ...be16(value & 0xffff)];
  const words = [...family].flatMap((letter) => be16(letter.charCodeAt(0)));
  const name = [...be16(0, 1, 18), ...be16(3, 1, 0x409, 1, words.length, 0), ...words];
  const os2 = Array.from({ length: 64 }, () => 0);
  os2.splice(4, 2, ...be16(weight));
  const tag = (text: string) => [...text].map((letter) => letter.charCodeAt(0));
  const head = 12 + 2 * 16;
  return new Uint8Array([
    ...be32(0x00010000),
    ...be16(2, 0, 0, 0),
    ...tag("name"),
    ...be32(0),
    ...be32(head),
    ...be32(name.length),
    ...tag("OS/2"),
    ...be32(0),
    ...be32(head + name.length),
    ...be32(os2.length),
    ...name,
    ...os2,
  ]);
};

// witness: apps/server/src/zerops/design/Designs.ts |     const font = FONT_FILE.test(file) ? readFontFile(bytes) : null; →     const font = null;
it.effect(
  "DG-FONTNAMED: A font put in a design is answered with the family and the weight its own file names, whatever the file is called, and a picture with its name alone; breaks: the page calls a font by its file's name, so a.ttf is the family A and two weights of one family land as two families",
  () =>
    run(
      Effect.gen(function* () {
        const { designs } = yield* workspace({ "home.html": SCREEN });
        const font = yield* designs.putAsset(
          {
            path: "design/demo",
            name: "a.ttf",
            base64: Buffer.from(fontFile("Brand Serif", 600)).toString("base64"),
          },
          null,
        );
        assert.deepStrictEqual(font, {
          file: "assets/a.ttf",
          font: { family: "Brand Serif", weight: "600", style: "normal" },
        });
        const picture = yield* designs.putAsset(
          {
            path: "design/demo",
            name: "mark.svg",
            base64: Buffer.from('<svg viewBox="0 0 8 8"></svg>').toString("base64"),
          },
          null,
        );
        assert.deepStrictEqual(picture, { file: "assets/mark.svg" });
      }),
    ),
);

// witness: apps/server/src/zerops/design/Designs.ts |                 ? { ...edit, base: asset.value.bytes } →                 ? edit
it.effect(
  "DG-DELETEALL: A design is deleted by one write that names every file and picture it holds as it is shown, a font's licence among them, and a picture changed since keeps them all; breaks: a design with one picture in it can never be deleted, or a font's licence stays behind alone",
  () =>
    run(
      Effect.gen(function* () {
        const { fs, root, designs } = yield* workspace({
          "home.html": SCREEN,
          "assets/mark.svg": '<svg viewBox="0 0 8 8"></svg>',
          "assets/serif-OFL.txt": "SIL Open Font License",
        });
        const shown = yield* designs.subscribe("design/demo").pipe(
          Stream.filter((event) => event._tag === "snapshot"),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
        );
        const removals = [
          ...shown.files.map(({ file, revision }) => ({ file, base: revision, text: null })),
          ...shown.assets.map(({ file, revision }) => ({ file, base: revision, text: null })),
        ];
        const stale = yield* designs.write(
          {
            path: "design/demo",
            edits: removals.map((edit) =>
              edit.file === "assets/mark.svg" ? { ...edit, base: "another" } : edit,
            ),
          },
          null,
        );
        assert.strictEqual(stale._tag, "conflict");
        assert.isTrue(yield* fs.exists(`${root}/design/demo/home.html`));
        const gone = yield* designs.write({ path: "design/demo", edits: removals }, null);
        assert.strictEqual(gone._tag, "written");
        assert.deepStrictEqual(
          yield* Effect.forEach(["home.html", "assets/mark.svg", "assets/serif-OFL.txt"], (file) =>
            fs.exists(`${root}/design/demo/${file}`),
          ),
          [false, false, false],
        );
      }),
    ),
);

// witness: apps/server/src/zerops/design/Designs.ts |       const licence = `assets/${font.id}-${fetched.licence.name}`; →       const licence = `licences/${font.id}-${fetched.licence.name}`;
it.effect(
  "DG-OPENFONT-TAKE: An open font taken into a design stands in its assets, each file answered with the family and weight it names itself, and its licence's text stands beside them under the family's name; breaks: the font draws but its licence is nowhere in the person's repository, or the page has to guess a file's weight from its name",
  () =>
    run(
      Effect.gen(function* () {
        const open = {
          id: "brand-serif",
          family: "Brand Serif",
          category: "serif",
          weights: [600],
          italic: false,
          folder: "ofl/brandserif",
        };
        const { fs, root, designs } = yield* workspace(
          { "home.html": SCREEN },
          {
            list: Effect.succeed([open]),
            sample: () => Effect.fail(new OpenFontsAway()),
            files: () =>
              Effect.succeed({
                files: [{ name: "BrandSerif[wght].ttf", bytes: fontFile("Brand Serif", 600) }],
                licence: { name: "OFL.txt", bytes: encode("SIL Open Font License") },
              }),
          },
        );
        assert.deepStrictEqual(yield* designs.findFonts({ query: "brand" }), {
          fonts: [
            {
              id: "brand-serif",
              family: "Brand Serif",
              category: "serif",
              weights: [600],
              italic: false,
            },
          ],
        });
        const taken = yield* designs.takeFont({ path: "design/demo", id: "brand-serif" }, null);
        assert.deepStrictEqual(taken, {
          family: "Brand Serif",
          files: [
            {
              file: "assets/brandserif-wght.ttf",
              font: { family: "Brand Serif", weight: "600", style: "normal" },
            },
          ],
        });
        assert.isTrue(yield* fs.exists(`${root}/design/demo/assets/brand-serif-OFL.txt`));
      }),
    ),
);

// witness: apps/server/src/zerops/design/Designs.ts | : snapshotOf(designPath, state, address.prefix)), → : snapshotOf(designPath, (yield* placeArrivals(new Set(state.files.keys())), state), address.prefix)),
it.effect(
  "DG-READNOWRITE: Opening a design whose screens have neither a place nor a row writes nothing into it; the canvas lays them out from the file as it is; breaks: two Mates that open one design each write rows with their own clock, and their design.json never agree",
  () =>
    run(
      Effect.gen(function* () {
        const { fs, root, designs } = yield* workspace({
          "design.json": `{"name":"Demo"}`,
          "home.html": SCREEN,
          "checkout.html": SCREEN.replace("Home", "Checkout"),
        });
        const first = yield* Deferred.make<DesignEvent>();
        yield* designs.subscribe("design/demo").pipe(
          Stream.runForEach((event) => Deferred.succeed(first, event)),
          Effect.forkScoped,
        );
        yield* Deferred.await(first);
        assert.strictEqual(
          yield* fs.readFileString(`${root}/design/demo/design.json`),
          `{"name":"Demo"}`,
        );
      }),
    ),
);

// witness: apps/server/src/zerops/design/Designs.ts | ) => [...files.filter((file) => !rowed.some((each) => each.file === file.file)), ...rowed]; → ) => [...files];
it.effect(
  "DG-ARRIVES-ROWED: A screen written into a design is told to its viewers in one change with the row it stands in; breaks: a page brought in shows at the end of the last row, and at some later change of the design jumps to a row of its own under it, out of the person's view",
  () =>
    run(
      Effect.gen(function* () {
        const { designs } = yield* workspace({
          "design.json": `{"name":"Demo"}`,
          "home.html": SCREEN,
        });
        const first = yield* Deferred.make<DesignEvent>();
        const next = yield* Deferred.make<DesignEvent>();
        yield* designs.subscribe("design/demo").pipe(
          Stream.runForEach((event) =>
            Effect.andThen(Deferred.succeed(first, event), (isFirst) =>
              isFirst ? Effect.void : Deferred.succeed(next, event),
            ),
          ),
          Effect.forkScoped,
        );
        yield* Deferred.await(first);
        yield* designs.write(
          {
            path: "design/demo",
            edits: [{ file: "news.html", base: null, text: SCREEN.replace("Home", "News") }],
          },
          null,
        );
        const told = yield* Deferred.await(next);
        assert.strictEqual(told._tag, "changed");
        if (told._tag !== "changed") return;
        assert.deepStrictEqual(told.files.map((file) => file.file).toSorted(), [
          "design.json",
          "news.html",
        ]);
        const manifest = JSON.parse(
          told.files.find((file) => file.file === "design.json")!.text,
        ) as { rows?: Record<string, unknown> };
        assert.containsAllKeys(manifest.rows ?? {}, ["news.html"]);
      }),
    ),
);

// witness: apps/server/src/zerops/design/designDisk.ts | return last?.revision === revision ? last.hand : undefined; → return last?.hand;
it.effect(
  "DG-WHOSE: Contents the server put in a design's file are the hand's it put them there for, a later hand's once that wrote over them, and any other contents are nobody's of the server's, so this Mate's own agent's; breaks: what an agent drew over another Mate's screen reads as the other Mate's, and its run says it drew nothing",
  () =>
    run(
      Effect.gen(function* () {
        const { root } = yield* workspace({ "design.json": "{}" });
        const disk = yield* makeDesignDisk;
        const folder = `${root}/design/demo`;
        const taken = encode("<title>From Opal</title>");
        const drawn = encode("<title>By hand</title>");
        yield* disk.write(folder, [{ file: "home.html", base: null, bytes: taken }], "project");
        assert.strictEqual(disk.originOf(folder, "home.html", revisionOf(taken)), "project");
        yield* disk.write(
          folder,
          [{ file: "home.html", base: revisionOf(taken), bytes: drawn }],
          "person",
        );
        assert.strictEqual(disk.originOf(folder, "home.html", revisionOf(drawn)), "person");
        assert.strictEqual(
          disk.originOf(folder, "home.html", revisionOf(encode("<title>By the agent</title>"))),
          undefined,
        );
      }),
    ),
);

// witness: packages/shared/src/design/format.ts |       !versions.has(file) && →       true &&
it.effect(
  "DG-VERSIONROW: A screen's versions arriving get no row written: they stand in a row under their screen, derived from its place; breaks: an agent's versions of Home land in the row of new screens, out of view, instead of under Home",
  () =>
    run(
      Effect.gen(function* () {
        const { fs, root, designs } = yield* workspace({ "design.json": "{}" });
        const first = yield* Deferred.make<DesignEvent>();
        yield* designs.subscribe("design/demo").pipe(
          Stream.runForEach((event) => Deferred.succeed(first, event)),
          Effect.forkScoped,
        );
        yield* Deferred.await(first);
        yield* designs.write(
          {
            path: "design/demo",
            edits: [
              { file: "home.html", base: null, text: SCREEN },
              { file: "home.v2.html", base: null, text: SCREEN },
              { file: "home.v3.html", base: null, text: SCREEN },
              { file: "cart.html", base: null, text: SCREEN.replace("Home", "Cart") },
            ],
          },
          null,
        );
        const rows = JSON.parse(yield* fs.readFileString(`${root}/design/demo/design.json`))
          .rows as Record<string, { at: number; n: number }>;
        assert.deepStrictEqual(Object.keys(rows).toSorted(), ["cart.html", "home.html"]);
      }),
    ),
);

// witness: apps/server/src/zerops/design/Designs.ts |       event.type === "turn.aborted" || →       false ||
it("DG-TURNENDS: A conversation's turn ends for the designs however it ends, done, stopped by the person, or with its agent's process, and by nothing else; breaks: a turn stopped with Stop stays open until the server starts again, and every later write of a page it deleted is put back while the design says saved", () => {
  const event = (type: string) => ({ type, threadId: "t1" }) as unknown as SpiEvent;
  const of = Designs.agentCall((thread) => (thread === "t1" ? "c1" : undefined));
  for (const type of ["turn.completed", "turn.aborted", "session.exited"])
    assert.deepStrictEqual(of(event(type)), [{ _tag: "turned", conversation: "c1" }], type);
  // A turn's start begins it, ending nothing.
  assert.deepStrictEqual(of(event("turn.started")), [{ _tag: "begun", conversation: "c1" }]);
  for (const type of ["session.started", "runtime.error"])
    assert.deepStrictEqual(of(event(type)), [], type);
});

// witness: apps/server/src/zerops/design/Designs.ts |     if (wrote.size > 0) { →     if (false) {
it("DG-SCRIPTKEPT: A script file one call of a turn writes by heredoc is read by its words when a later call of that turn runs it, from where that call stands, and no longer after the turn's end; breaks: an agent that writes its edit into /tmp/e.py and runs it next is never seen to change the page in place, and her line it edits on the page as it stood is refused", () => {
  const D = "/var/www/app-designs/design/shop";
  const of = Designs.agentCall(() => "c1");
  let n = 0;
  const call = (command: string, type = "item.completed") =>
    of(
      enrichedEvent({
        type,
        provider: "claudeAgent",
        threadId: "t1",
        itemId: `i${++n}`,
        payload: {
          itemType: "command_execution",
          status: "completed",
          data: { toolName: "Bash", input: { command } },
        },
      } as unknown as Parameters<typeof enrichedEvent>[0]).event,
    );
  const changed = (calls: ReturnType<typeof call>) =>
    calls.flatMap((one) =>
      one._tag === "ended" ? [...(one.looks.get("shop")?.changed ?? [])] : [],
    );
  call(
    `cat > /tmp/e.py <<'P'\np='${D}/home.html'\ns=open(p).read()\nopen(p,'w').write(s.replace('a','b'))\nP`,
  );
  const ran = changed(call("python3 -I /tmp/e.py"));
  of({ type: "turn.completed", threadId: "t1" } as unknown as SpiEvent);
  const after = changed(call("python3 -I /tmp/e.py"));
  assert.deepStrictEqual([ran, after], [["home.html"], []]);
});

// witness: apps/server/src/spi/fileUse.ts |     event.type !== "item.updated" →     true
it("DG-CALLRUNS: Every driver's call that changes a page in place says so while it runs, from its input: Claude's and OpenCode's at the update that gives the input whole, Codex's, Grok's and Antigravity's at their start; a start without its input yet says nothing; breaks: a Claude agent's edit waits for its call's end, and a script that writes the page and then looks at the saved page in the same call finds its write missing", () => {
  const D = "/var/www/app-designs/design/shop";
  const H = `${D}/home.html`;
  const of = Designs.agentCall(() => "c1");
  let n = 0;
  /** What one running call of `provider` says it changes in place in `shop`. */
  const runs = (provider: string, type: string, itemType: string, data: unknown) => {
    const event = {
      type,
      provider,
      threadId: `t-${provider}`,
      itemId: `i${++n}`,
      payload: { itemType, status: "inProgress", data },
    } as unknown as Parameters<typeof enrichedEvent>[0];
    const [one] = of(enrichedEvent(event).event);
    return one?._tag === "running" ? [...(one.changes.get("shop") ?? [])] : null;
  };
  assert.deepStrictEqual(
    [
      runs("claudeAgent", "item.started", "file_change", { toolName: "Edit", input: {} }),
      runs("claudeAgent", "item.updated", "file_change", {
        toolName: "Edit",
        input: { file_path: H, old_string: "a", new_string: "b" },
        inputComplete: true,
      }),
      runs("codex", "item.started", "command_execution", {
        item: {
          type: "commandExecution",
          id: "x",
          command: "/bin/zsh -lc 'sed -i s/a/b/ home.html'",
          cwd: D,
          commandActions: [],
          status: "inProgress",
        },
      }),
      runs("opencode", "item.updated", "file_change", {
        tool: "edit",
        state: { status: "running", input: { filePath: H, oldString: "a", newString: "b" } },
      }),
      runs("grok", "item.started", "file_change", {
        toolCallId: "g3",
        kind: "edit",
        rawInput: { variant: "Edit", file_path: H, old_string: "a", new_string: "b" },
      }),
      runs("antigravity", "item.started", "file_change", {
        toolCallId: "a4",
        kind: "edit",
        title: "replace_file_content",
        rawInput: {
          TargetFile: H,
          ReplacementChunks: [{ TargetContent: "a", ReplacementContent: "b" }],
        },
      }),
    ],
    [null, ["home.html"], ["home.html"], ["home.html"], ["home.html"], ["home.html"]],
  );
});

// witness: apps/server/src/spi/fileUse.ts |         shell: unwrapShell(command), →         shell: command,
it("DG-DRIVERS: Every driver's read of a page, read of some of its lines, edit, patch and shell command show it to the designs alike, whole, in part, or taken and written back, an answer its driver cut in part, a command's relative names read in the folder its call began in or, where a driver keeps one shell per thread, where its last command left it, and in no folder not known; breaks: a Codex or Antigravity agent is never seen to look at a page, so all a person changed stands against its writes and the change she asks of it is dropped", () => {
  const D = "/var/www/app-designs/design/shop";
  const H = `${D}/home.html`;
  const none: Array<string> = [];
  const whole = { whole: ["home.html"], part: ["home.html"] };
  const part = { whole: none, part: ["home.html"] };
  const edited = part;
  const of = Designs.agentCall(() => "c1");
  let n = 0;
  /** What one completed call of `provider` in `thread` showed of the design `shop`. */
  const shown = (provider: string, thread: string, itemType: string, data: unknown) => {
    const event = {
      type: "item.completed",
      provider,
      threadId: thread,
      itemId: `i${++n}`,
      payload: { itemType, status: "completed", data },
    } as unknown as Parameters<typeof enrichedEvent>[0];
    const [ended] = of(enrichedEvent(event).event);
    const one = ended?._tag === "ended" ? ended.looks.get("shop") : undefined;
    return one === undefined ||
      (one.whole.length + one.part.length === 0 && !one.wholeAny && !one.partAny)
      ? null
      : { whole: [...one.whole], part: [...one.part] };
  };
  const rows: ReadonlyArray<readonly [string, ReturnType<typeof shown>, ReturnType<typeof shown>]> =
    [
      // Claude, recorded (the design runs' tool inputs); MultiEdit from code alone.
      [
        "claude read",
        shown("claudeAgent", "t-claude", "dynamic_tool_call", {
          toolName: "Read",
          input: { file_path: H },
        }),
        whole,
      ],
      [
        "claude range",
        shown("claudeAgent", "t-claude", "dynamic_tool_call", {
          toolName: "Read",
          input: { file_path: H, offset: 1, limit: 40 },
        }),
        part,
      ],
      [
        "claude edit",
        shown("claudeAgent", "t-claude", "file_change", {
          toolName: "Edit",
          input: { file_path: H, old_string: "a", new_string: "b" },
        }),
        edited,
      ],
      [
        "claude multiedit",
        shown("claudeAgent", "t-claude", "file_change", {
          toolName: "MultiEdit",
          input: { file_path: H, edits: [{ old_string: "a", new_string: "b" }] },
        }),
        edited,
      ],
      [
        "claude shell with cd",
        shown("claudeAgent", "t-claude", "command_execution", {
          toolName: "Bash",
          input: { command: `cd ${D} && cat home.html` },
        }),
        whole,
      ],
      [
        "claude shell in the folder left",
        shown("claudeAgent", "t-claude", "command_execution", {
          toolName: "Bash",
          input: { command: "sed -n 1,20p home.html" },
        }),
        part,
      ],
      [
        "claude shell, no folder yet",
        shown("claudeAgent", "t-claude2", "command_execution", {
          toolName: "Bash",
          input: { command: "cat home.html" },
        }),
        null,
      ],
      // Claude Code 2.1.357's own mark of a cut output (its binary's strings).
      [
        "claude cut answer",
        shown("claudeAgent", "t-claude", "command_execution", {
          toolName: "Bash",
          input: { command: `cd ${D} && cat home.html` },
          result: {
            content: "<!doctype html>\n\n... [41234 characters truncated] ...\n\n</html>",
            is_error: false,
          },
        }),
        part,
      ],
      // Codex 0.142.5 keeps 10 000 tokens of an output for its agent: its own prompt, in its binary.
      [
        "codex long answer",
        shown("codex", "t-codex", "command_execution", {
          item: {
            type: "commandExecution",
            id: "x",
            command: "/bin/zsh -lc 'cat home.html'",
            cwd: D,
            commandActions: [],
            aggregatedOutput: "<p>x</p>\n".repeat(1500),
            status: "completed",
          },
        }),
        part,
      ],
      // Codex: codex-cli 0.142.5's own app-server schema (`codex app-server generate-json-schema`), CodexAdapter's payload.
      [
        "codex shell",
        shown("codex", "t-codex", "command_execution", {
          item: {
            type: "commandExecution",
            id: "x",
            command: "/bin/zsh -lc 'cat home.html'",
            cwd: D,
            commandActions: [
              { type: "read", command: "cat home.html", name: "home.html", path: H },
            ],
            status: "completed",
          },
        }),
        whole,
      ],
      [
        "codex range",
        shown("codex", "t-codex", "command_execution", {
          item: {
            type: "commandExecution",
            id: "x",
            command: `/bin/zsh -lc "sed -n '1,40p' home.html"`,
            cwd: D,
            commandActions: [
              { type: "read", command: "sed -n '1,40p' home.html", name: "home.html", path: H },
            ],
            status: "completed",
          },
        }),
        part,
      ],
      [
        "codex shell with cd",
        shown("codex", "t-codex", "command_execution", {
          item: {
            type: "commandExecution",
            id: "x",
            command: `/bin/zsh -lc 'cd ${D} && cat home.html'`,
            cwd: "/var/www",
            commandActions: [],
            status: "completed",
          },
        }),
        whole,
      ],
      [
        "codex patch",
        shown("codex", "t-codex", "file_change", {
          item: {
            type: "fileChange",
            id: "x",
            changes: [{ path: H, kind: { type: "update", move_path: null }, diff: "@@\n-a\n+b\n" }],
            status: "completed",
          },
        }),
        edited,
      ],
      // OpenCode: read, edit and apply_patch inputs as the activity unit's fixtures hold them; bash from code alone.
      [
        "opencode read",
        shown("opencode", "t-oc", "dynamic_tool_call", {
          tool: "read",
          state: { status: "completed", input: { filePath: H } },
        }),
        whole,
      ],
      [
        "opencode range",
        shown("opencode", "t-oc", "dynamic_tool_call", {
          tool: "read",
          state: { status: "completed", input: { filePath: H, offset: 0, limit: 40 } },
        }),
        part,
      ],
      [
        "opencode edit",
        shown("opencode", "t-oc", "file_change", {
          tool: "edit",
          state: { status: "completed", input: { filePath: H, oldString: "a", newString: "b" } },
        }),
        edited,
      ],
      [
        "opencode patch",
        shown("opencode", "t-oc", "file_change", {
          tool: "apply_patch",
          state: {
            status: "completed",
            input: {
              patchText: `*** Begin Patch\n*** Update File: ${H}\n@@\n-a\n+b\n*** End Patch`,
            },
          },
        }),
        edited,
      ],
      [
        "opencode shell with cd",
        shown("opencode", "t-oc", "command_execution", {
          tool: "bash",
          state: {
            status: "completed",
            input: { command: `cd ${D} && cat home.html`, description: "Shows Home" },
          },
        }),
        whole,
      ],
      [
        "opencode shell, each call afresh",
        shown("opencode", "t-oc", "command_execution", {
          tool: "bash",
          state: {
            status: "completed",
            input: { command: "cat home.html", description: "Shows Home" },
          },
        }),
        null,
      ],
      // Grok Build, from code alone (its `variant` inputs as GrokAdapter and XAiAcpExtension read them).
      [
        "grok read",
        shown("grok", "t-grok", "dynamic_tool_call", {
          toolCallId: "g1",
          kind: "read",
          rawInput: { variant: "Read", file_path: H },
          locations: [{ path: H }],
        }),
        whole,
      ],
      [
        "grok range",
        shown("grok", "t-grok", "dynamic_tool_call", {
          toolCallId: "g2",
          kind: "read",
          rawInput: { variant: "Read", file_path: H, offset: 1, limit: 40 },
        }),
        part,
      ],
      [
        "grok edit",
        shown("grok", "t-grok", "file_change", {
          toolCallId: "g3",
          kind: "edit",
          rawInput: { variant: "Edit", file_path: H, old_string: "a", new_string: "b" },
        }),
        edited,
      ],
      [
        "grok shell with cd",
        shown("grok", "t-grok", "command_execution", {
          toolCallId: "g4",
          kind: "execute",
          rawInput: { variant: "Bash", command: `cd ${D} && cat home.html`, description: "Show" },
        }),
        whole,
      ],
      [
        "grok shell, folder not said",
        shown("grok", "t-grok", "command_execution", {
          toolCallId: "g5",
          kind: "execute",
          rawInput: { variant: "Bash", command: "cat home.html" },
        }),
        null,
      ],
      // Antigravity: run_command as the ACP unit's fixture holds it; view_file and replace_file_content from code alone.
      [
        "agy shell in its Cwd",
        shown("antigravity", "t-agy", "command_execution", {
          toolCallId: "a1",
          kind: "execute",
          title: "run_command",
          rawInput: { CommandLine: "cat home.html", Cwd: D },
        }),
        whole,
      ],
      [
        "agy read",
        shown("antigravity", "t-agy", "dynamic_tool_call", {
          toolCallId: "a2",
          kind: "read",
          title: "view_file",
          rawInput: { AbsolutePath: H },
        }),
        whole,
      ],
      [
        "agy range",
        shown("antigravity", "t-agy", "dynamic_tool_call", {
          toolCallId: "a3",
          kind: "read",
          title: "view_file",
          rawInput: { AbsolutePath: H, StartLine: 1, EndLine: 40 },
        }),
        part,
      ],
      [
        "agy edit",
        shown("antigravity", "t-agy", "file_change", {
          toolCallId: "a4",
          kind: "edit",
          title: "replace_file_content",
          rawInput: {
            TargetFile: H,
            ReplacementChunks: [{ TargetContent: "a", ReplacementContent: "b" }],
          },
        }),
        edited,
      ],
      // Cursor, from code alone: ACP's own locations and diff content.
      [
        "cursor read",
        shown("cursor", "t-cursor", "dynamic_tool_call", {
          toolCallId: "u1",
          kind: "read",
          locations: [{ path: H }],
        }),
        whole,
      ],
      [
        "cursor edit",
        shown("cursor", "t-cursor", "file_change", {
          toolCallId: "u2",
          kind: "edit",
          content: [{ type: "diff", path: H, oldText: "a", newText: "b" }],
        }),
        edited,
      ],
    ];
  for (const [label, got, want] of rows) assert.deepStrictEqual(got, want, label);
  // A driver nobody taught: its tool item said, never silently nothing.
  const unknown = enrichedEvent({
    type: "item.completed",
    provider: "newagent",
    threadId: "t-new",
    itemId: "i-new",
    payload: { itemType: "command_execution", status: "completed", data: { cmd: "cat home.html" } },
  } as unknown as Parameters<typeof enrichedEvent>[0]);
  assert.isAbove(unknown.unread.length, 0);
});

// witness: apps/server/src/zerops/design/Designs.ts |         names: namedWith(designsNamedIn(event.payload), looks), →         names: designsNamedIn(event.payload),
it("DG-NAMEDCWD: A command that writes a page by a name relative to the folder it runs in names that design and that page, its folder its own cd or where its thread's shell was left, so the write is taken as its agent's; breaks: an agent that cd's into a design and writes the headline a person asked for has no writer, her headline stands against it, and the change she asked for is dropped", () => {
  const D = "/var/www/app-designs/design/shop";
  const of = Designs.agentCall(() => "c1");
  let n = 0;
  const named = (command: string) => {
    const event = {
      type: "item.completed",
      provider: "claudeAgent",
      threadId: "t1",
      itemId: `i${++n}`,
      payload: {
        itemType: "command_execution",
        status: "completed",
        data: { toolName: "Bash", input: { command } },
      },
    } as unknown as Parameters<typeof enrichedEvent>[0];
    const [ended] = of(enrichedEvent(event).event);
    return ended?._tag === "ended" ? ended.names.find((one) => one.name === "shop") : undefined;
  };
  assert.deepStrictEqual(named(`cd ${D} && cat > rest.html <<'E'\n<p>x</p>\nE`), {
    name: "shop",
    files: ["rest.html"],
    any: false,
  });
  assert.deepStrictEqual(named("printf '<p>x</p>' > notes.html"), {
    name: "shop",
    files: ["notes.html"],
    any: false,
  });
});

// witness: apps/server/src/zerops/design/Designs.ts |   event.type === "turn.started" || →   false ||
it("DG-DRAFTMOVES: The Designs are looked at again when a turn starts or ends and after zcp's call on a Draft, by no other call; breaks: a returned Draft is handed over again without the newest saved Design", () => {
  const event = (type: string, name?: string) =>
    ({ type, ...(name === undefined ? {} : { toolCall: { name } }) }) as unknown as SpiEvent;
  assert.isTrue(Designs.mayMoveDrafts(event("turn.started")));
  assert.isTrue(Designs.mayMoveDrafts(event("turn.completed")));
  assert.isTrue(Designs.mayMoveDrafts(event("item.completed", "zerops_workflow")));
  assert.isFalse(Designs.mayMoveDrafts(event("item.completed", "Read")));
  assert.isFalse(Designs.mayMoveDrafts(event("item.started", "zerops_workflow")));
});

// witness: apps/server/src/zerops/design/Designs.ts | const nextVersion = () => ++shown; → const nextVersion = () => shown;
it.effect(
  "DG-VERSIONGROWS: Every state a Mate shows of a design and every answer to a write takes the next number of the server's run, so a write answered with nobody watching after a viewer left still outnumbers what that viewer was told, and a new viewer's first word outnumbers the answer; breaks: a person's own change is thrown away as older by their canvas until the next reload",
  () =>
    run(
      Effect.gen(function* () {
        const { designs } = yield* workspace({ "home.html": SCREEN });
        const first = (path: string) =>
          designs
            .subscribe(path)
            .pipe(Stream.take(1), Stream.runHead, Effect.map(Option.getOrThrow));
        const seen = yield* first("design/demo");
        const answer = yield* designs.write(
          {
            path: "design/demo",
            edits: [
              {
                file: "home.html",
                base: revisionOf(encode(SCREEN)),
                text: SCREEN.replace("Hello", "Hi"),
              },
            ],
          },
          null,
        );
        assert.isAbove(answer.version, "version" in seen ? seen.version : -1);
        const again = yield* first("design/demo");
        assert.isAbove("version" in again ? again.version : -1, answer.version);
      }),
    ),
);

// witness: apps/server/src/zerops/design/Designs.ts | ...(who === undefined || file.who !== undefined ? {} : { who }), → ...{},
it.effect(
  "DG-PERSONHAND: A person's write is told to the design's viewers naming that person in `who`, and this Mate's agent's write names nobody; breaks: two people at one Mate never learn that the other deleted or changed their work, since the canvas tells only another hand",
  () =>
    run(
      Effect.gen(function* () {
        const { designs } = yield* workspace({ "home.html": SCREEN });
        const told = yield* Queue.unbounded<DesignEvent>();
        yield* designs.subscribe("design/demo").pipe(
          Stream.runForEach((event) => Queue.offer(told, event)),
          Effect.forkScoped,
        );
        assert.strictEqual((yield* Queue.take(told))._tag, "snapshot");
        const ben = { kind: "person", id: "u-ben", name: "Ben" } as const;
        const write = (from: string, to: string, by: typeof ben | null) =>
          Effect.andThen(
            designs.write(
              {
                path: "design/demo",
                edits: [{ file: "home.html", base: revisionOf(encode(from)), text: to }],
              },
              by,
            ),
            Queue.take(told),
          );
        const byBen = SCREEN.replace("Hello", "Hi");
        const after = yield* write(SCREEN, byBen, ben);
        assert.deepStrictEqual(
          after._tag === "changed" ? after.files.map(({ who }) => who) : after._tag,
          [[ben]],
        );
        const byAgent = yield* write(byBen, SCREEN, null);
        assert.deepStrictEqual(
          byAgent._tag === "changed" ? byAgent.files.map(({ who }) => who) : byAgent._tag,
          [undefined],
        );
      }),
    ),
);

// witness: apps/server/src/zerops/design/Designs.ts |                           const hands = whoRemoved?.get(file) ?? who; →                           const hands = whoRemoved?.get(file);
it.effect(
  "DG-REMOVALHAND: A person's write that takes a page away is told to the design's viewers naming that person's hand on the removal, as on a file; breaks: Ben deletes the page Ana drew on and her canvas cannot say who did, so it says nothing",
  () =>
    run(
      Effect.gen(function* () {
        const { designs } = yield* workspace({ "home.html": SCREEN, "about.html": SCREEN });
        const told = yield* Queue.unbounded<DesignEvent>();
        yield* designs.subscribe("design/demo").pipe(
          Stream.runForEach((event) => Queue.offer(told, event)),
          Effect.forkScoped,
        );
        assert.strictEqual((yield* Queue.take(told))._tag, "snapshot");
        const ben = { kind: "person", id: "u-ben", name: "Ben" } as const;
        yield* designs.write(
          {
            path: "design/demo",
            edits: [{ file: "home.html", base: revisionOf(encode(SCREEN)), text: null }],
          },
          ben,
        );
        const gone = yield* Queue.take(told);
        assert.deepStrictEqual(
          gone._tag === "changed" ? [gone.removed, gone.removedBy] : gone._tag,
          [["home.html"], [{ file: "home.html", by: "person", who: [ben] }]],
        );
      }),
    ),
);

// witness: apps/server/src/zerops/design/Designs.ts | const name = designNamed(written); → const name = written.includes("/") ? designNamed(written) : null;
it.effect(
  "DG-BARENAME: A design asked for by its name alone, as an agent takes the guide's folder, is the one in the designs' own folder, and a name no design has is told missing; breaks: an agent asks for its page by the design's name, is told it is no design's folder, and says it could not look at what it drew",
  () =>
    run(
      Effect.gen(function* () {
        const { designs } = yield* workspace({ "home.html": SCREEN });
        const shown = (path: string) =>
          designs.subscribe(path).pipe(
            Stream.take(1),
            Stream.runHead,
            Effect.match({
              onFailure: () => "refused",
              onSuccess: (event) =>
                Option.isSome(event) && event.value._tag === "snapshot"
                  ? event.value.files.map(({ text }) => text).join()
                  : "nothing",
            }),
          );
        assert.strictEqual(yield* shown("demo"), SCREEN);
        assert.strictEqual(yield* shown("nowhere"), yield* shown("design/nowhere"));
      }),
    ),
);

// witness: apps/server/src/zerops/design/Designs.ts | if (found === undefined || found.home !== home || !isDesignName(found.name)) return calls; → if (found === undefined || found.home !== home || found.conversation !== undefined || !isDesignName(found.name)) return calls;
it("DG-WRITINGNOW: A file a conversation's call begins to write counts for its design from that moment, in the design's own folder or in the conversation's copy of it, and nothing outside the project's designs does; the call's end lets go of it, and its turn's end of every call of its thread; breaks: an agent drawing in its own copy never opens the new design, or a design stays marked as being written after its turn", () => {
  const home = "/var/www/app-designs/";
  const file = (call: string, path: string): Designs.WritingNow => ({
    _tag: "file",
    thread: "t-juno",
    conversation: "c-juno",
    call,
    path,
    text: "<body>",
    whole: false,
  });
  const names = (calls: Designs.WritingCalls) =>
    Object.fromEntries([...calls].map(([call, { pages }]) => [call, [...pages.keys()].toSorted()]));
  let calls: Designs.WritingCalls = new Map();
  calls = Designs.writingNow(calls, file("w1", `${home}design/old-pier/home.html`), home);
  calls = Designs.writingNow(
    calls,
    file("w2", `${home}.drawing/c-juno/design/kiln-days/theme.css`),
    home,
  );
  const outside = Designs.writingNow(calls, file("w3", "/var/www/api/src/home.html"), home);
  assert.strictEqual(outside, calls);
  assert.deepStrictEqual(names(calls), { w1: ["old-pier"], w2: ["kiln-days"] });
  calls = Designs.writingNow(
    calls,
    { _tag: "ended", thread: "t-juno", call: "w1", failed: false },
    home,
  );
  assert.deepStrictEqual(names(calls), { w2: ["kiln-days"] });
  calls = Designs.writingNow(
    calls,
    { _tag: "ended", thread: "t-juno", call: null, failed: true },
    home,
  );
  assert.deepStrictEqual(names(calls), {});
});

// witness: apps/server/src/zerops/design/Designs.ts |     } else writing.set(name, wrote); →     } else if (!input.listed(name)) writing.set(name, wrote);
it("DG-WRITINGMARKS: A design a conversation's call wrote in is told as that conversation's for a moment after the call ended, whether its folder is listed by then or not, and no longer once that moment is over; a design made a moment ago whose folder never came is said; breaks: a quick turn writes a new design in one command that ends before the list is read, and its design never opens from its words", () => {
  const lately = new Map([
    ["aspen-note", { writing: ["c-juno"], until: 5_000 }],
    ["rowan-lodge", { writing: ["c-mira"], until: 1_000 }],
  ]);
  const marks = Designs.writingMarks({
    writers: new Map([["kiln", ["c-ben"]]]),
    lately,
    listed: (name) => name === "aspen-note" || name === "kiln",
    now: 2_000,
  });
  assert.deepStrictEqual(Object.fromEntries(marks.writing), {
    kiln: ["c-ben"],
    "aspen-note": ["c-juno"],
  });
  assert.deepStrictEqual(marks.over, ["rowan-lodge"]);
  assert.deepStrictEqual(marks.late, ["rowan-lodge"]);
});

// witness: apps/server/src/zerops/design/Designs.ts |   const start = file.inShell && shell !== undefined ? shell : file.began; →   const start = file.began;
it("DG-WRITTENWHERE: A page a call names relatively is where the call stands: a command in the thread's shell where its last command left that shell, the session's folder before any did, then its own cds; a file call where the session began; none where the shell's folder is not known; breaks: after an earlier cd into a copy, Claude's cat > home.html is read in /var/www and its design never opens", () => {
  const file = (path: string, cd: string | null = null, inShell = true) => ({
    path,
    cd,
    inShell,
    began: "/var/www",
  });
  const copy = "/var/www/app-designs/.drawing/c1/design/bench-night";
  assert.strictEqual(Designs.pathWritten(file("home.html"), copy), `${copy}/home.html`);
  assert.strictEqual(
    Designs.pathWritten(file("../aspen-note/home.html"), copy),
    "/var/www/app-designs/.drawing/c1/design/aspen-note/home.html",
  );
  assert.strictEqual(
    Designs.pathWritten(file("app-designs/design/x/home.html"), undefined),
    "/var/www/app-designs/design/x/home.html",
  );
  assert.strictEqual(Designs.pathWritten(file("home.html"), null), null);
  assert.strictEqual(
    Designs.pathWritten(file("home.html", "/var/www/app-designs/design/x"), null),
    "/var/www/app-designs/design/x/home.html",
  );
  assert.strictEqual(
    Designs.pathWritten(file("app-designs/design/x/home.html", null, false), copy),
    "/var/www/app-designs/design/x/home.html",
  );
});

// witness: apps/server/src/zerops/design/Designs.ts |     if (event.fileUse?.carried === true) shells.set(event.threadId, leftIn ?? null); →     if (event.fileUse?.carried === true && leftIn !== undefined) shells.set(event.threadId, leftIn);
it("DG-SHELLLEFT: Where a thread's shell stands is what its commands left: the folder of a cd it followed, nowhere known after a cd to a variable, and the session's folder before any command; breaks: a cd to a variable leaves the folder the command before had said, and the next page an agent writes is read in the wrong design", () => {
  const of = Designs.agentCall(() => "c1");
  let n = 0;
  const ran = (command: string) =>
    of(
      enrichedEvent({
        type: "item.completed",
        provider: "claudeAgent",
        threadId: "t1",
        itemId: `i${String(++n)}`,
        payload: {
          itemType: "command_execution",
          status: "completed",
          data: { toolName: "Bash", input: { command } },
        },
      } as unknown as Parameters<typeof enrichedEvent>[0]).event,
    );
  of.began("t1", "/var/www");
  assert.strictEqual(of.shellOf("t1"), undefined);
  ran("cd app-designs/.drawing/c1/design/bench-night && ls");
  assert.strictEqual(of.shellOf("t1"), "/var/www/app-designs/.drawing/c1/design/bench-night");
  ran("cd $HOME");
  assert.strictEqual(of.shellOf("t1"), null);
});
