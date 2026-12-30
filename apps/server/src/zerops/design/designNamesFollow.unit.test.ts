import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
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

/** What c2 does at p0.html once its own write there is a page apart at p0-2.html. */
type Act = "none" | "rm" | "mv" | "write";

/**
 * c1 makes p0.html; c2, never having seen it, writes p0.html whole: its page is kept apart at
 * p0-2.html (`DG-NAMETAKEN`) and the put-in at its turn's end lays its copy out so. Then `act` at
 * p0.html in c2's copy: after its words told it so (`told`), or before them, by a process it left
 * running (`before`). Its words three times in all where told.
 */
const story = (act: Act, when: "told" | "before") =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const c2 = mate.copyOf("c2");
    yield* mate.project.copyFor("c1", ["shop"], false).pipe(Effect.tap(({ said }) => said));
    yield* mate.project.copyFor("c2", ["shop"], false).pipe(Effect.tap(({ said }) => said));
    yield* fs.writeFileString(`${mate.copyOf("c1")}/p0.html`, page("Cart", "<h1>Cart one</h1>\n"));
    yield* fs.writeFileString(
      `${mate.copyOf("c1")}/design.json`,
      manifest(["home.html", "plans.html", "p0.html"]),
    );
    yield* Effect.sleep("500 millis");
    yield* mate.project.turnEnded("c1");
    yield* Effect.sleep("800 millis");
    yield* mate.project.copyFor("c2", ["shop"], false).pipe(Effect.tap(({ said }) => said));
    yield* fs.writeFileString(`${c2}/p0.html`, page("Cart", "<h1>Cart two</h1>\n"));
    yield* Effect.sleep("500 millis");
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("1200 millis");
    const told: Array<ReadonlyArray<string>> = [];
    const words = Effect.gen(function* () {
      const { renamed } = yield* mate.project
        .copyFor("c2", ["shop"], false)
        .pipe(Effect.tap(({ said }) => said));
      told.push(renamed.map(({ from, to }) => `${from} → ${to}`));
    });
    if (when === "told") yield* words;
    if (act === "rm") yield* fs.remove(`${c2}/p0.html`);
    if (act === "mv") yield* fs.rename(`${c2}/p0.html`, `${c2}/p9.html`);
    if (act === "write")
      yield* fs.writeFileString(`${c2}/p0.html`, page("Cart", "<h1>Cart three</h1>\n"));
    yield* Effect.sleep("500 millis");
    if (when === "before") yield* words;
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("1200 millis");
    yield* words;
    if (when === "told") {
      yield* mate.project.turnEnded("c2");
      yield* Effect.sleep("800 millis");
      yield* words;
    }
    return { ...(yield* where(mate.design)), told };
  }).pipe(Effect.scoped);

/** The design's pages, each by the cart it shows. */
const where = (design: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const files = (yield* fs.readDirectory(design))
      .filter((one) => /^p\d.*\.html$/u.test(one))
      .toSorted();
    return {
      pages: yield* Effect.forEach(files, (one) =>
        Effect.map(
          fs.readFileString(`${design}/${one}`),
          (text) => `${one}: ${/Cart \w+/u.exec(text)?.[0] ?? "none"}`,
        ),
      ),
    };
  });

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                   ({ design, from, meant }) => design === name && copy.pages?.[from] === meant, →                   () => false,
it.live(
  "DG-NAMEFOLLOWS: A conversation told that its page is called by a new name now (kept apart where another's new page held its name) means by the old name the page its copy holds there now: its `rm` deletes that page and its `mv` moves it, and its own page stands; breaks: an agent told its page is p0-2.html deletes p0.html, and its own page goes while the other stays",
  () =>
    Effect.gen(function* () {
      const ends = yield* Effect.forEach(
        [
          ["rm", "told"],
          ["mv", "told"],
        ] as const,
        ([act, when]) => story(act, when),
      );
      assert.deepStrictEqual(ends, [
        { pages: ["p0-2.html: Cart two"], told: [["p0.html → p0-2.html"], [], []] },
        {
          pages: ["p0-2.html: Cart two", "p9.html: Cart one"],
          told: [["p0.html → p0-2.html"], [], []],
        },
      ]);
    }).pipe(Effect.provide(layer)),
  120_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                 delete pages[from]; →                 pages[from] = pages[from]!;
it.live(
  'DG-NAMEONCE: A page kept apart under a new name is named to its conversation once, at the words after the put-in that laid its copy out so, and not at the words after the put-ins that follow; breaks: the same line "your page p0.html is called p0-2.html now" at every message',
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* story("none", "told"), {
        pages: ["p0-2.html: Cart two", "p0.html: Cart one"],
        told: [["p0.html → p0-2.html"], [], []],
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                 if (seen !== undefined) read[to] = seen; →                 if (seen !== undefined) read[from] = seen;
it.live(
  "DG-NAMEWRITE: A conversation told that its page is called by a new name now that writes the old name whole writes on the page its copy holds there, which it never saw: a page of its own at a free name, told it, and both pages before it stand; breaks: its write lands on its own page kept apart, or nowhere",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* story("write", "told"), {
        pages: ["p0-2.html: Cart two", "p0-3.html: Cart three", "p0.html: Cart one"],
        told: [["p0.html → p0-2.html"], ["p0.html → p0-3.html"], []],
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);

/** A steer comes in the turn whose write was kept apart, before its copy is laid out so; it writes p0.html again. */
const steered = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const mate = yield* juno;
  const c2 = mate.copyOf("c2");
  yield* mate.project.copyFor("c1", ["shop"], false).pipe(Effect.tap(({ said }) => said));
  yield* mate.project.copyFor("c2", ["shop"], false).pipe(Effect.tap(({ said }) => said));
  yield* fs.writeFileString(`${mate.copyOf("c1")}/p0.html`, page("Cart", "<h1>Cart one</h1>\n"));
  yield* Effect.sleep("500 millis");
  yield* mate.project.turnEnded("c1");
  yield* Effect.sleep("800 millis");
  yield* mate.project.copyFor("c2", ["shop"], false).pipe(Effect.tap(({ said }) => said));
  yield* fs.writeFileString(`${c2}/p0.html`, page("Cart", "<h1>Cart two</h1>\n"));
  yield* Effect.sleep("1500 millis");
  const steer = yield* mate.project
    .copyFor("c2", ["shop"], true)
    .pipe(Effect.tap(({ said }) => said));
  yield* fs.writeFileString(`${c2}/p0.html`, page("Cart", "<h1>Cart three</h1>\n"));
  yield* Effect.sleep("500 millis");
  yield* mate.project.turnEnded("c2");
  yield* Effect.sleep("1200 millis");
  const next = yield* mate.project
    .copyFor("c2", ["shop"], false)
    .pipe(Effect.tap(({ said }) => said));
  return {
    ...(yield* where(mate.design)),
    told: [steer, next].map(({ renamed }) => renamed.map(({ from, to }) => `${from} → ${to}`)),
  };
}).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |               return to === null || to === from || copy.files[to] === undefined →               return to === null || to === from
it.live(
  "DG-NAMEBEFORE: Until its conversation is told the new name, the old one means its own page: a write or `rm` of a process left running after its turn, before its next words, is on its own page kept apart; a steer in the turn that kept it apart, its copy still holding it under the old name, tells nothing, its next write there is on its own page, and the words after the turn's put-in tell it; breaks: a write meant for its own page lands on the page that took its name",
  () =>
    Effect.gen(function* () {
      const ends = yield* Effect.forEach(
        [
          ["rm", "before"],
          ["write", "before"],
        ] as const,
        ([act, when]) => story(act, when),
      );
      assert.deepStrictEqual(
        [...ends, yield* steered],
        [
          { pages: ["p0.html: Cart one"], told: [[], []] },
          {
            pages: ["p0-2.html: Cart three", "p0.html: Cart one"],
            told: [["p0.html → p0-2.html"], []],
          },
          {
            pages: ["p0-2.html: Cart three", "p0.html: Cart one"],
            told: [[], ["p0.html → p0-2.html"]],
          },
        ],
      );
    }).pipe(Effect.provide(layer)),
  120_000,
);
