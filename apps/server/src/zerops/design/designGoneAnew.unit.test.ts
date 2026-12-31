import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as PlatformError from "effect/PlatformError";
import * as Stream from "effect/Stream";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import { designLooksIn } from "./designLooks.ts";
import { revisionOf } from "./designFiles.ts";
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

const PATH = "app-designs/design/shop";
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (title: string, body: string) =>
  `<!doctype html>\n<html>\n<head><title>${title}</title></head>\n<body class="bg-white">\n${body}</body>\n</html>\n`;
const manifest = (screens: ReadonlyArray<string>) =>
  `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens }] })}\n`;

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

const juno = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const ws = `${root}/Juno`;
  yield* fs.makeDirectory(ws, { recursive: true });
  const link = Context.get(yield* Layer.build(Link.layer), Link.DesignLink);
  const disk = yield* makeDesignDisk;
  const project = yield* Project.make({
    home: `${ws}/app-designs`,
    state: `${ws}/state`,
    disk,
    link,
    agentDrew: () => Effect.void,
    mate: Effect.succeed({ kind: "mate", id: "id-Juno", name: "Juno" } as const),
    hq: {
      changes: Effect.succeed({ drafts: [], landings: [] }),
      standing: () => Effect.succeed(null),
      open: () => Effect.succeed({ _tag: "silent" }),
      close: () => Effect.void,
      handOverAgain: () => Effect.void,
    },
    branchOf: () => Effect.succeed(null),
    personAsked: () => Effect.succeed(true),
    askOf: () => Effect.succeed({ by: "person" as const }),
    remote: () =>
      Effect.succeed({ _tag: "remote", remote: { url: `${root}/hq.git`, env: {} } } as const),
  } as unknown as Parameters<typeof Project.make>[0]);
  const designs = yield* Designs.make({
    root: ws,
    disk,
    copies: Effect.succeed([]),
    settled: Stream.never,
    guide: Effect.succeed("x"),
    project: { home: "app-designs", designs: project, link },
  } as unknown as Parameters<typeof Designs.make>[0]);
  yield* Effect.forkScoped(Stream.runDrain(designs.subscribe(PATH)));
  yield* designs.write(
    {
      path: PATH,
      edits: [
        { file: "design.json", base: null, text: manifest(["home.html", "plans.html"]) },
        { file: "home.html", base: null, text: page("Home", "<h1>Shop</h1>\n") },
        { file: "plans.html", base: null, text: page("Plans", "<h1>Our plans</h1>\n") },
      ],
    } as never,
    ANA as never,
  );
  yield* Effect.sleep("2000 millis");
  return {
    project,
    designs,
    ws,
    design: `${ws}/app-designs/design/shop`,
    copyOf: (c: string) => `${ws}/app-designs/.drawing/${c}/design/shop`,
  };
});

interface Row {
  /** Who took plans.html away: another conversation (c2), or Ana on her canvas. */
  readonly by: "c2" | "ana";
  /** c3 made plans.html again before c1 writes. */
  readonly remade?: true;
  /** c1 writes it whole, or changes it where it stands (`sed -i`). */
  readonly how: "whole" | "sed";
}

const MINE = page("Plans", "<h1>Plans of mine</h1>\n");

const play = (row: Row) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const words = (c: string) =>
      mate.project.copyFor(c, ["shop"], false).pipe(Effect.tap(({ said }) => said));
    yield* words("c1");
    if (row.by === "c2") {
      yield* words("c2");
      yield* fs.remove(`${mate.copyOf("c2")}/plans.html`);
      yield* Effect.sleep("500 millis");
      yield* mate.project.turnEnded("c2");
    } else {
      const text = yield* fs.readFileString(`${mate.design}/plans.html`);
      yield* mate.designs.write(
        {
          path: PATH,
          edits: [
            { file: "plans.html", base: revisionOf(new TextEncoder().encode(text)), text: null },
          ],
        } as never,
        ANA as never,
      );
    }
    // Its removal taken in, whoever made it.
    yield* until(Effect.map(recordHolds(mate.design, "plans.html"), (there) => !there));
    if (row.remade === true) {
      yield* words("c3");
      yield* fs.writeFileString(
        `${mate.copyOf("c3")}/plans.html`,
        page("Plans", "<h1>Plans of c3</h1>\n"),
      );
      yield* Effect.sleep("500 millis");
      yield* mate.project.turnEnded("c3");
      yield* until(recordHolds(mate.design, "plans.html"));
    }
    // c1's turn is still open: its copy still holds plans.html as it came.
    const at = `${mate.copyOf("c1")}/plans.html`;
    const text =
      row.how === "whole"
        ? MINE
        : (yield* fs.readFileString(at)).replace("Our plans", "Our plans, more");
    yield* fs.writeFileString(`${at}.new`, text);
    yield* fs.rename(`${at}.new`, at);
    yield* Effect.sleep("600 millis");
    yield* mate.project.callEnded(
      "c1",
      designLooksIn(
        {
          shell:
            row.how === "whole" ? "cat > plans.html <<'E'\nx\nE" : "sed -i 's/a/b/' plans.html",
          cwd: mate.copyOf("c1"),
          read: [],
          edited: [],
          written: [],
        },
        undefined,
        undefined,
      ).looks,
    );
    yield* Effect.sleep("300 millis");
    yield* mate.project.turnEnded("c1");
    yield* Effect.sleep("1200 millis");
    const files = (yield* fs.readDirectory(mate.design)).filter((one) => one.endsWith(".html"));
    const holding = (words: string) =>
      Effect.map(
        Effect.forEach(files, (one) =>
          Effect.map(fs.readFileString(`${mate.design}/${one}`), (t) =>
            t.includes(words) ? [one] : [],
          ),
        ),
        (found) => found.flat().toSorted(),
      );
    const one = yield* words("c1");
    const two = row.by === "c2" ? yield* words("c2") : { kept: [] as ReadonlyArray<string> };
    return {
      mine: yield* holding(row.how === "whole" ? "Plans of mine" : "Our plans, more"),
      c3: yield* holding("Plans of c3"),
      c1: [...one.renamed.map(({ from, to }) => `${from} → ${to}`), ...one.kept],
      c2: two.kept,
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |               !keysHere.has(file)) →               false)
it.live(
  "DG-WRITTENAFTERGONE: A conversation whose turn is open writes whole a page its copy holds that another conversation took away meanwhile: its page stands at that name as a new page, it hears that the other took the page away and its write stands as a new page, and the other hears at its next words that the page was made anew after it took it away; breaks: the agent's page goes into no save and its turn's end says nothing of its writes",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* play({ by: "c2", how: "whole" }), {
        mine: ["plans.html"],
        c3: [],
        c1: [
          "Another conversation of yours took away plans.html; what you wrote stands as a new page.",
        ],
        c2: ["Another conversation of yours made plans.html anew after you took it away."],
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |           if (hers || (backSaid(drop) && inPlace.has(file))) { →           if (false) {
it.live(
  "DG-GONESTANDS: A page Ana took away, written whole by a conversation whose turn is open, and a page another conversation took away that a conversation changes where it stood (`sed -i`), are not brought back: the removal stands, and the writer hears at its next words that the page was taken away and what it wrote did not go in; breaks: Ana's removal is undone by an agent that never saw it, or the agent's write goes nowhere and it is told nothing",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        [yield* play({ by: "ana", how: "whole" }), yield* play({ by: "c2", how: "sed" })],
        [
          {
            mine: [],
            c3: [],
            c1: ["Ana took away plans.html, and that stands; what you wrote there did not go in."],
            c2: [],
          },
          {
            mine: [],
            c3: [],
            c1: [
              "Another conversation of yours took away plans.html, and that stands; what you wrote there did not go in.",
            ],
            c2: [],
          },
        ],
      );
    }).pipe(Effect.provide(layer)),
  120_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |           const seen = meant !== undefined || (!(was?.given ?? []).includes(file) && !madeSince); →           const seen = meant !== undefined || !(was?.given ?? []).includes(file);
it.live(
  "DG-GONEREMADE: A page another conversation took away and a third made again at that name, written whole by a conversation whose turn opened before both, is the third's page at that name: the writer's page stands apart under a free name, told so; breaks: the writer's page is diffed against the page taken away and goes into no save",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* play({ by: "c2", how: "whole", remade: true }), {
        mine: ["plans-2.html"],
        c3: ["plans.html"],
        c1: ["plans.html → plans-2.html"],
        c2: ["Another conversation of yours made plans.html anew after you took it away."],
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);

/** B: c1 adds a line to plans.html, c2 takes the page away; C: c1 moves home.html on, c3 writes it from memory. */
/** Until `holds` says so, however busy it is here; twenty seconds at most, then the case fails. */
const until = (holds: Effect.Effect<boolean, PlatformError.PlatformError, FileSystem.FileSystem>) =>
  Effect.gen(function* () {
    for (let look = 0; look < 400; look += 1) {
      if (yield* holds.pipe(Effect.orElseSucceed(() => false))) return;
      yield* Effect.sleep("50 millis");
    }
    return yield* Effect.die(new Error("what the case waits for never held"));
  });

/** Whether Shop's record holds `file` as a page now: what was taken in, not the disk. */
const recordHolds = (design: string, file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const text = yield* fs.readFileString(
      design.replace("/app-designs/design/shop", "/state/design-records/shop.json"),
    );
    return (
      (JSON.parse(text) as { readonly folder: Readonly<Record<string, unknown>> }).folder[file] !==
      undefined
    );
  });

const playOther = (kind: "B" | "C", first: "move" | "write" = "move") =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const words = (c: string) =>
      mate.project.copyFor(c, ["shop"], false).pipe(Effect.tap(({ said }) => said));
    const put = (c: string, file: string, text: string) =>
      Effect.gen(function* () {
        const at = `${mate.copyOf(c)}/${file}`;
        yield* fs.writeFileString(`${at}.new`, text);
        yield* fs.rename(`${at}.new`, at);
        yield* Effect.sleep("600 millis");
      });
    const inDesign = (file: string) => recordHolds(mate.design, file);
    // Its call ends, as an agent's `mv` or write ends on a Mate: what it did in its copy is taken
    // then, whether a watch saw it before or not (one armed late misses it).
    const callEnded = (c: string, named: ReadonlyArray<string>) =>
      mate.project.callEnded(
        c,
        new Map([["shop", { named, whole: [], wholeAny: false, part: [], partAny: false }]]),
      );
    if (kind === "B") {
      yield* words("c1");
      const text = yield* fs.readFileString(`${mate.copyOf("c1")}/plans.html`);
      yield* put("c1", "plans.html", text.replace("</h1>", "</h1>\n<p>Line of c1</p>"));
      yield* until(
        Effect.map(fs.readFileString(`${mate.design}/plans.html`), (now) =>
          now.includes("Line of c1"),
        ),
      );
      yield* words("c2");
      yield* fs.remove(`${mate.copyOf("c2")}/plans.html`);
      yield* Effect.sleep("500 millis");
      yield* mate.project.turnEnded("c2");
      yield* until(Effect.map(inDesign("plans.html"), (there) => !there));
      yield* mate.project.turnEnded("c1");
    } else if (first === "write") {
      // The other's write taken in first, then the move made on the page as c1's copy held it.
      yield* words("c3");
      const memory = yield* fs.readFileString(`${mate.copyOf("c3")}/home.html`);
      yield* words("c1");
      yield* put("c3", "home.html", memory.replace("</h1>", "</h1>\n<p>Memory</p>"));
      yield* callEnded("c3", ["home.html"]);
      yield* fs.rename(`${mate.copyOf("c1")}/home.html`, `${mate.copyOf("c1")}/pJuno7.html`);
      yield* callEnded("c1", ["home.html", "pJuno7.html"]);
      yield* mate.project.turnEnded("c3");
      yield* mate.project.turnEnded("c1");
    } else {
      yield* words("c3");
      const memory = yield* fs.readFileString(`${mate.copyOf("c3")}/home.html`);
      yield* words("c1");
      yield* fs.rename(`${mate.copyOf("c1")}/home.html`, `${mate.copyOf("c1")}/pJuno7.html`);
      yield* callEnded("c1", ["home.html", "pJuno7.html"]);
      yield* put("c3", "home.html", memory.replace("</h1>", "</h1>\n<p>Memory</p>"));
      yield* callEnded("c3", ["home.html"]);
      yield* mate.project.turnEnded("c3");
      yield* mate.project.turnEnded("c1");
    }
    yield* Effect.sleep("1200 millis");
    const files = (yield* fs.readDirectory(mate.design)).filter((one) => one.endsWith(".html"));
    return {
      files: files.toSorted(),
      c1: (yield* words("c1")).kept,
      other: (yield* words(kind === "B" ? "c2" : "c3")).kept,
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         for (const { conversation, key, word } of along) { →         for (const { conversation, key, word } of []) {
it.live(
  "DG-GONEWITHTOLD: A conversation whose turn is open adds a line to plans.html; another conversation, given that line, takes the page away: the removal stands, and the first hears at its next words, once, that the other took away plans.html where it had added to it; breaks: its agent believes its line stands on a page that is gone",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* playOther("B"), {
        files: ["home.html"],
        c1: ["Another conversation of yours took away plans.html, where you had added to it."],
        other: [],
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |               notIn[key] = Option.isSome(movedTo) →               notIn[key] = Option.isSome(Option.none())
it.live(
  "DG-MOVEDREMADE: A conversation whose turn is open moves home.html to pJuno7.html; another, whose copy was made before, writes home.html whole from memory: both pages stand, the mover hears that home.html was made again after it moved it, and the writer that home.html had been moved to pJuno7.html and its write made it anew; taken in the other order (the write first), the mover hears the same, never that home.html was not deleted; breaks: two pages stand under two names and neither agent knows why",
  () =>
    Effect.gen(function* () {
      const files = ["home.html", "pJuno7.html", "plans.html"];
      const moved =
        "Another conversation of yours made home.html again after you moved it to pJuno7.html.";
      assert.deepStrictEqual(
        [yield* playOther("C", "move"), yield* playOther("C", "write")],
        [
          {
            files,
            c1: [moved],
            other: ["home.html had been moved to pJuno7.html; your write made it anew."],
          },
          // The write taken in before the move: it changed a page that stood, and is told nothing.
          { files, c1: [moved], other: [] },
        ],
      );
    }).pipe(Effect.provide(layer)),
  60_000,
);
