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

/** How each row's world goes before c2 writes p0.html anew. */
interface Row {
  /** p0.html: a page c1 makes, Plans c1 renames, or a page Ana makes on her canvas. */
  readonly by: "make" | "rename" | "person";
  /** Ana types in c1's page before c2 writes. */
  readonly ana: boolean;
  /**
   * c2 reads the page a put-in brought it (whole), or only lists the folder; or changes it where it
   * stands (`sed -i`), its write taken before its call's end says so; or so while its call runs,
   * which said at its start that it changes the page in place (`runs`).
   */
  readonly look: "none" | "read" | "list" | "sed" | "runs";
  /** c2's copy is first made after c1's page came, not put in later. */
  readonly late?: true;
}

/** One row: what stands at p0.html and at the free name, and what c2 hears at its next words. */
const play = (row: Row) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    yield* mate.project.copyFor("c1", ["shop"], false).pipe(Effect.tap(({ said }) => said));
    if (row.late !== true)
      yield* mate.project.copyFor("c2", ["shop"], false).pipe(Effect.tap(({ said }) => said));
    if (row.by === "person")
      yield* mate.designs.write(
        {
          path: PATH,
          edits: [
            { file: "p0.html", base: null, text: page("Box", '<div class="box">Her box</div>\n') },
          ],
        } as never,
        ANA as never,
      );
    else if (row.by === "make") {
      yield* fs.writeFileString(
        `${mate.copyOf("c1")}/p0.html`,
        page("Cart", "<h1>Cart one</h1>\n"),
      );
      yield* fs.writeFileString(
        `${mate.copyOf("c1")}/design.json`,
        manifest(["home.html", "plans.html", "p0.html"]),
      );
    } else {
      yield* fs.rename(`${mate.copyOf("c1")}/plans.html`, `${mate.copyOf("c1")}/p0.html`);
      yield* fs.writeFileString(
        `${mate.copyOf("c1")}/design.json`,
        manifest(["home.html", "p0.html"]),
      );
    }
    yield* Effect.sleep("500 millis");
    yield* mate.project.turnEnded("c1");
    yield* Effect.sleep("800 millis");
    if (row.ana) {
      const text = yield* fs.readFileString(`${mate.design}/p0.html`);
      yield* mate.designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "p0.html",
              base: revisionOf(new TextEncoder().encode(text)),
              text: text.replace("</h1>", "</h1>\n<p>Ana's words</p>"),
            },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.sleep("800 millis");
    }
    // c2's next words bring c1's page into its copy.
    yield* mate.project.copyFor("c2", ["shop"], false).pipe(Effect.tap(({ said }) => said));
    if (row.look === "sed" || row.look === "runs") {
      const at = `${mate.copyOf("c2")}/p0.html`;
      const text = yield* fs.readFileString(at);
      if (row.look === "runs") yield* mate.project.callRuns("c2", new Map([["shop", ["p0.html"]]]));
      // Written anew and renamed into place, as a watch sees at once.
      yield* fs.writeFileString(
        `${at}.new`,
        text.replace(row.by === "person" ? "Her box" : "Cart one", "Cart two"),
      );
      yield* fs.rename(`${at}.new`, at);
      yield* Effect.sleep("600 millis");
      yield* mate.project.callEnded(
        "c2",
        designLooksIn(
          {
            shell: "sed -i 's/Cart one/Cart two/' p0.html",
            cwd: mate.copyOf("c2"),
            read: [],
            edited: [],
            written: [],
          },
          undefined,
          undefined,
        ).looks,
      );
    } else if (row.look !== "none")
      yield* mate.project.callEnded(
        "c2",
        new Map([
          [
            "shop",
            row.look === "read"
              ? {
                  named: ["p0.html"],
                  whole: ["p0.html"],
                  wholeAny: false,
                  part: [],
                  partAny: false,
                }
              : { named: [""], whole: [], wholeAny: false, part: [], partAny: false },
          ],
        ]),
      );
    if (row.look !== "sed" && row.look !== "runs")
      yield* fs.writeFileString(
        `${mate.copyOf("c2")}/p0.html`,
        page("Cart", "<h1>Cart two</h1>\n"),
      );
    yield* Effect.sleep("500 millis");
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("1200 millis");
    const files = (yield* fs.readDirectory(mate.design)).filter((one) => one.endsWith(".html"));
    const holding = (words: string) =>
      Effect.map(
        Effect.forEach(files, (one) =>
          Effect.map(fs.readFileString(`${mate.design}/${one}`), (text) =>
            text.includes(words) ? [one] : [],
          ),
        ),
        (found) => found.flat().toSorted(),
      );
    const { renamed } = yield* mate.project
      .copyFor("c2", ["shop"], false)
      .pipe(Effect.tap(({ said }) => said));
    return {
      first: yield* holding(
        row.by === "make" ? "Cart one" : row.by === "rename" ? "Our plans" : "Her box",
      ),
      second: yield* holding("Cart two"),
      ana: yield* holding("Ana's words"),
      told: renamed.map(
        ({ from, to, apart }) => `${from} → ${to}${apart === true ? " apart" : ""}`,
      ),
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |             (!(was?.given ?? []).includes(file) && !madeSince); →             true;
it.live(
  "DG-NAMETAKEN: A conversation that writes a page at a name whose page a put-in brought it and it never read (another conversation's new page or one it renamed there, with Ana's words in it or not, Ana's own new page, the folder only listed) makes a page of its own at a free name, told its name at its next words, and the page that stood keeps its name and every word; one that read that page writes it whole, as ever; breaks: an agent's `cat >` onto a page it never saw takes away another agent's page and nobody is told",
  () =>
    Effect.gen(function* () {
      const rows: ReadonlyArray<Row> = [
        { by: "make", ana: false, look: "none" },
        { by: "rename", ana: false, look: "none" },
        { by: "make", ana: true, look: "none" },
        { by: "make", ana: false, look: "list" },
        { by: "make", ana: false, look: "read" },
        { by: "person", ana: false, look: "none" },
      ];
      const ends = yield* Effect.forEach(rows, play);
      assert.deepStrictEqual(ends, [
        { first: ["p0.html"], second: ["p0-2.html"], ana: [], told: ["p0.html → p0-2.html apart"] },
        { first: ["p0.html"], second: ["p0-2.html"], ana: [], told: ["p0.html → p0-2.html apart"] },
        {
          first: ["p0.html"],
          second: ["p0-2.html"],
          ana: ["p0.html"],
          told: ["p0.html → p0-2.html apart"],
        },
        { first: ["p0.html"], second: ["p0-2.html"], ana: [], told: ["p0.html → p0-2.html apart"] },
        { first: [], second: ["p0.html"], ana: [], told: [] },
        { first: ["p0.html"], second: ["p0-2.html"], ana: [], told: ["p0.html → p0-2.html apart"] },
      ]);
    }).pipe(Effect.provide(layer)),
  120_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |               ? madeByAnotherAgent(file) →               ? false
it.live(
  "DG-NAMETAKENMADE: A conversation whose copy is first made while another conversation's agent's new page stands unsaved there, and that writes a page at that name, makes a page of its own at a free name and is told it; the making is a look at what a save holds, not at another agent's unsaved page; breaks: an agent's `cat >` in a copy made a moment after another agent's page came takes that page away, and nobody is told",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* play({ by: "make", ana: false, look: "none", late: true }), {
        first: ["p0.html"],
        second: ["p0-2.html"],
        ana: [],
        told: ["p0.html → p0-2.html apart"],
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         const waits = !decides && copy !== undefined && atWork.has(copy); →         const waits = false;
it.live(
  "DG-NAMETAKENINPLACE: A conversation that changes where it stands a page a put-in brought it and it never read whole (`sed -i`, a script that reads and writes it, an edit), its write seen before its call ends, changes that page: the change stands on it under its name, no page apart, nothing said of a name; breaks: an agent's one-class change of another agent's new component goes into a second component no page uses, and it is told its page was renamed",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* play({ by: "make", ana: false, look: "sed" }), {
        first: [],
        second: ["p0.html"],
        ana: [],
        told: [],
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |             inPlace.has(file) || →             false ||
it.live(
  "DG-BROUGHTINPLACE: A conversation whose copy was made before Ana's page came (a design brought in from a file: its pages come after it stands) changes that page where it stands with a call that says so as it begins (a script that reads the page and writes it back): the change stands on her page under its name, no page apart, nothing said of a name; breaks: an agent's first change of a design just brought in becomes a second page beside it, and the page never gets it",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* play({ by: "person", ana: false, look: "runs" }), {
        first: [],
        second: ["p0.html"],
        ana: [],
        told: [],
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);
