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

/** The keys of c1's copy's record as it stands on disk now. */
const keysOf = (ws: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const record = JSON.parse(yield* fs.readFileString(`${ws}/state/design-records/shop.json`)) as {
      readonly copies?: Record<string, Record<string, unknown>>;
    };
    return Object.keys(record.copies?.["c1"] ?? {}).toSorted();
  });

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                     coming: undefined, →                     coming: undefined, took: undefined,
it.live(
  "DG-COPYRECORD: A copy's record holding every kind of fact (what it was made with, a page a later put-in brought it, a picture it put into the design, a page set aside for its writer) keeps each through a take of its write and a look of its agent, each going only by its own rule; breaks: a take rebuilt from a list of fields forgets one, and with it a writer's write across a stop or a word its agent was owed",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const settle = Effect.sleep("1200 millis");
      yield* mate.project.copyFor("c1", ["shop"], false).pipe(Effect.tap(({ said }) => said));
      // A page a later put-in brings: Ana's new one.
      yield* mate.designs.write(
        {
          path: PATH,
          edits: [{ file: "p1.html", base: null, text: page("Box", "<div>Her box</div>\n") }],
        } as never,
        ANA as never,
      );
      yield* settle;
      yield* mate.project.copyFor("c1", ["shop"], false).pipe(Effect.tap(({ said }) => said));
      // A picture it puts into the design.
      yield* fs.makeDirectory(`${mate.copyOf("c1")}/assets`, { recursive: true });
      yield* fs.writeFileString(`${mate.copyOf("c1")}/assets/a.svg`, "<svg/>\n");
      yield* settle;
      yield* mate.project.turnEnded("c1");
      yield* settle;
      // A page set aside for its writer: Ana changes Home, and its next words put it in at work.
      yield* mate.project.copyFor("c1", ["shop"], false).pipe(Effect.tap(({ said }) => said));
      const home = yield* fs.readFileString(`${mate.design}/home.html`);
      yield* mate.designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "home.html",
              base: revisionOf(new TextEncoder().encode(home)),
              text: home.replace("</h1>", "</h1>\n<p>Ana</p>"),
            },
          ],
        } as never,
        ANA as never,
      );
      yield* settle;
      yield* mate.project.copyFor("c1", ["shop"], false).pipe(Effect.tap(({ said }) => said));
      const made = yield* keysOf(mate.ws);
      // A take of its write, then a look of its agent.
      yield* fs.writeFileString(
        `${mate.copyOf("c1")}/plans.html`,
        page("Plans", "<h1>Our plans now</h1>\n"),
      );
      yield* settle;
      const taken = yield* keysOf(mate.ws);
      yield* mate.project.callEnded(
        "c1",
        new Map([
          ["shop", { named: [], whole: ["home.html"], wholeAny: false, part: [], partAny: false }],
        ]),
      );
      const looked = yield* keysOf(mate.ws);
      const facts = ["asides", "given", "madeWith", "took"];
      assert.deepStrictEqual(
        [made, taken, looked].map((keys) => facts.filter((one) => keys.includes(one))),
        [facts, facts, facts],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);
