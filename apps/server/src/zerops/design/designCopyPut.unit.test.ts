import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as PlatformError from "effect/PlatformError";

import { makeCopyPut } from "./designCopyPut.ts";
import { contentId } from "./designFiles.ts";

const PAGE = "<h1>Shop</h1>\n<p>Open daily</p>\n";
/** A file's text, null where there is none. */
const textAt = (at: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) =>
    fs.readFileString(at).pipe(Effect.orElseSucceed(() => null)),
  );
const encode = (text: string) => new TextEncoder().encode(text);
const refused = (method: string, at: string) =>
  Effect.fail(
    PlatformError.systemError({
      _tag: "PermissionDenied",
      module: "FileSystem",
      method,
      pathOrDescriptor: at,
    }),
  );

// witness: apps/server/src/zerops/design/designCopyPut.ts | if (kept !== null) yield* back(kept, target); → if (kept === null) yield* back(kept, target);
it.effect(
  "DG-COPYREFUSED: A put-in into Ana's conversation's copy that the disk refuses halfway, a link refused for another reason than a page made there or the page moved aside not to be read, leaves her page in its place as it was and answers the failure; breaks: the copy's page stays missing, and the next look takes Ana's conversation to have deleted it from the design",
  () =>
    Effect.gen(function* () {
      const real = yield* FileSystem.FileSystem;
      const rows: ReadonlyArray<{
        readonly why: string;
        readonly link?: (from: string, to: string) => boolean;
        readonly read?: (at: string) => boolean;
      }> = [
        { why: "the link refused", link: (from) => from.endsWith(".mate-write") },
        { why: "the aside unreadable", read: (at) => at.endsWith(".mate-was") },
      ];
      for (const row of rows) {
        const disk = FileSystem.FileSystem.of({
          ...real,
          link: (from, to) => (row.link?.(from, to) ? refused("link", to) : real.link(from, to)),
          readFile: (at) => (row.read?.(at) ? refused("readFile", at) : real.readFile(at)),
        });
        const folder = yield* real.makeTempDirectoryScoped();
        const page = `${folder}/home.html`;
        yield* real.writeFileString(page, PAGE);
        const { put } = yield* makeCopyPut.pipe(Effect.provideService(FileSystem.FileSystem, disk));
        const answer = yield* Effect.result(
          put(page, encode("<h1>Shop</h1>\n<p>Open nightly</p>\n"), contentId(encode(PAGE))),
        );
        assert.strictEqual(answer._tag, "Failure", row.why);
        assert.strictEqual(yield* textAt(page), PAGE, row.why);
        assert.deepStrictEqual(yield* real.readDirectory(folder), ["home.html"], row.why);
      }
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/design/designCopyPut.ts | else yield* back(at, target); → else yield* fs.remove(at).pipe(Effect.ignore);
it.effect(
  "DG-COPYSTOPPED: A Mate stopped between moving a page of Ana's conversation's copy aside and linking the new one in finds that page back in its place before it looks at any copy, a staged file gone, and an aside beside its page kept and named for the copy's record to judge; breaks: at the next start the page is missing from the copy, and the design takes it as deleted by Ana's conversation",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const copies = yield* fs.makeTempDirectoryScoped();
      const copy = `${copies}/c1/design/shop`;
      yield* fs.makeDirectory(`${copy}/parts`, { recursive: true });
      // Stopped between the aside and the link: no page in its place.
      yield* fs.writeFileString(`${copy}/.home.html.mate-was`, PAGE);
      yield* fs.writeFileString(`${copy}/.home.html.mate-write`, "<h1>Shop</h1>");
      // Stopped after the link: the page stands beside its aside.
      yield* fs.writeFileString(`${copy}/parts/card.html`, "<template>new</template>");
      yield* fs.writeFileString(`${copy}/parts/.card.html.mate-was`, "<template>old</template>");
      const standing = yield* (yield* makeCopyPut).putBack(copies);
      assert.strictEqual(yield* textAt(`${copy}/home.html`), PAGE);
      assert.deepStrictEqual(standing, [
        { aside: `${copy}/parts/.card.html.mate-was`, target: `${copy}/parts/card.html` },
      ]);
      assert.strictEqual(
        yield* fs.readFileString(`${copy}/parts/card.html`),
        "<template>new</template>",
      );
      assert.deepStrictEqual((yield* fs.readDirectory(copy, { recursive: true })).toSorted(), [
        "home.html",
        "parts",
        "parts/.card.html.mate-was",
        "parts/card.html",
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
