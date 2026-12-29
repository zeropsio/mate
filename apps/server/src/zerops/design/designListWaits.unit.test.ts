import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;

/** Folders whose listing never answers (a code folder on a container asleep), by their start. */
const stalled = new Set<string>();
const stallingFs = Layer.effect(
  FileSystem.FileSystem,
  Effect.map(FileSystem.FileSystem, (inner) =>
    FileSystem.FileSystem.of({
      ...inner,
      readDirectory: (at, options) =>
        [...stalled].some((one) => at.startsWith(one))
          ? Effect.never
          : inner.readDirectory(at, options),
    }),
  ),
);
const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  stallingFs.pipe(Layer.provide(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

/** Whether this Mate's browser can read pages: its first answer, held as long as a case likes. */
let browserAnswers: Effect.Effect<boolean> = Effect.succeed(false);
/** A Mate with Shop in the project's designs and one more code folder, `svc`, a place of designs too. */
const mate = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const ws = `${root}/Juno`;
  yield* fs.makeDirectory(`${ws}/svc/design`, { recursive: true });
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
    askOf: () => Effect.succeed({ by: "person" as const }),
    remote: () =>
      Effect.succeed({ _tag: "remote", remote: { url: `${root}/hq.git`, env: {} } } as const),
  } as unknown as Parameters<typeof Project.make>[0]);
  const designs = yield* Designs.make({
    root: ws,
    disk,
    copies: Effect.succeed(["svc"]),
    settled: Stream.never,
    guide: Effect.succeed("x"),
    browser: { available: Effect.suspend(() => browserAnswers) },
    project: { home: "app-designs", designs: project, link },
  } as unknown as Parameters<typeof Designs.make>[0]);
  yield* project.ready;
  yield* designs.write(
    {
      path: "app-designs/design/shop",
      edits: [
        {
          file: "design.json",
          base: null,
          text: `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
        },
        { file: "home.html", base: null, text: page("<h1>Shop</h1>\n") },
      ],
    } as never,
    ANA as never,
  );
  /** The list a viewer is told first, within `ms`; none where it is not told by then. */
  const firstList = (ms: number) =>
    Stream.runHead(designs.list).pipe(
      Effect.timeoutOption(`${ms} millis`),
      Effect.map((told) =>
        Option.isSome(told) && Option.isSome(told.value)
          ? told.value.value.designs.map(({ path }) => path)
          : null,
      ),
    );
  return { firstList, ws };
});

// witness: apps/server/src/zerops/design/Designs.ts |           const toldOwn = yield* tell(placed, into); →           const toldOwn = false;
it.live(
  "DG-LISTOWN: A viewer who opens the list of designs is told the project's own designs within a second, while another code folder of this Mate (a part on a container asleep) never answers; its designs come when it does; breaks: the list waits for the folder asleep, and New design and every design's act spin for seconds without end",
  () =>
    Effect.gen(function* () {
      const { firstList, ws } = yield* mate;
      stalled.clear();
      stalled.add(`${ws}/svc`);
      assert.deepStrictEqual(yield* firstList(1000), ["app-designs/design/shop"]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

// witness: apps/server/src/zerops/design/Designs.ts |             const now = readOnce || lastList !== undefined ? [current] : []; →             const now = readOnce ? [current] : [];
it.live(
  "DG-LISTAGAIN: The list told once, its last viewer gone, and then the project's own designs' folder answers no more: the next viewer is told the list as it was last told, at once; breaks: every page loaded anew waits for a read that never ends, and the list stays empty until the Mate starts again",
  () =>
    Effect.gen(function* () {
      const { firstList, ws } = yield* mate;
      stalled.clear();
      const before = yield* firstList(5000);
      stalled.add(`${ws}/app-designs/design`);
      assert.deepStrictEqual(
        [before, yield* firstList(1000)],
        [["app-designs/design/shop"], ["app-designs/design/shop"]],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

// witness: apps/server/src/zerops/design/Designs.ts |         yield* Effect.forkScoped(pagesTold); →         yield* pagesTold;
it.live(
  "DG-LISTBROWSER: The first list after a start is told within a second while the Mate's browser has not yet said whether it can read pages (its first answer starts a process, seconds on a busy container); that it can is told when it answers; breaks: every first look at the designs after a Mate starts waits for the browser's answer",
  () =>
    Effect.gen(function* () {
      stalled.clear();
      browserAnswers = Effect.never;
      const { firstList } = yield* mate;
      const told = yield* firstList(1000);
      browserAnswers = Effect.succeed(false);
      assert.deepStrictEqual(told, ["app-designs/design/shop"]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);
