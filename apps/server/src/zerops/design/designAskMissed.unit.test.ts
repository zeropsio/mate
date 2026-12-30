import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { diffOps } from "@t3tools/shared/design/ops";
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
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |       if (asksSteps(change)) { →       if (asksSteps(change) && change.mate === "") {
it.live(
  "DG-ASKMISSED: Ana's step at Juno waits unsaved while Mira, back from a stop, opens the design: Juno's link names it open and then asks the others, and Juno, asked by Mira, tells Ana's step again as hers; breaks: Mira never hears Ana's step until Juno's save, which may be a minute away, and Ben's canvas lacks her work all that while",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const ws = `${root}/Juno`;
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
      yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
            },
            { file: "home.html", base: null, text: page("<h1>Old</h1>\n<p>Body</p>\n") },
          ],
        } as never,
        ANA as never,
      );
      // Her canvas: what it was told of the page; a person's change goes as her step.
      const told = new Map<
        string,
        { text: string; revision: string; ids: ReadonlyArray<string> }
      >();
      yield* Effect.forkScoped(
        designs.subscribe(PATH).pipe(
          Stream.runForEach((event) =>
            Effect.sync(() => {
              const one = event as unknown as {
                files?: ReadonlyArray<{
                  file: string;
                  text: string;
                  revision: string;
                  ids: ReadonlyArray<string>;
                }>;
              };
              for (const file of one.files ?? []) told.set(file.file, file);
            }),
          ),
        ),
      );
      const frames: Array<{ readonly asks: boolean; readonly steps: ReadonlyArray<string> }> = [];
      yield* Effect.forkScoped(
        link.relay((frame) =>
          Effect.sync(() => {
            if (frame.type === "designs-open") frames.push({ asks: false, steps: ["open"] });
            if (frame.type === "design-change")
              frames.push({
                asks: frame.files.some(({ path }) => path === ".mate-ask"),
                steps: frame.files.flatMap(({ ops }) =>
                  (ops ?? [])
                    .map(({ seat }) => seat)
                    .filter((seat) => seat.startsWith("id-Juno.u-")),
                ),
              });
          }),
        )({ writes: true, moves: true, hands: false }),
      );
      yield* Effect.sleep("2500 millis");
      const held = told.get("home.html")!;
      const stamp = { seat: "id-Juno.u-ana", clock: 101 };
      const text = held.text.replace("Old", "New");
      yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "home.html",
              base: held.revision,
              text,
              steps: [
                {
                  ...stamp,
                  ops: diffOps(
                    { text: held.text, ids: new Map(held.ids.map((id, n) => [n, id])) },
                    text,
                    stamp as never,
                  ),
                },
              ],
            },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.sleep("500 millis");
      // Juno's link said the design open as it came up: the question went after it.
      const opening = frames.flatMap(({ asks, steps }) =>
        asks ? ["ask"] : steps[0] === "open" ? ["open"] : [],
      );
      // Mira asks: Juno tells Ana's unsaved step again.
      frames.length = 0;
      yield* link.heard({
        type: "design-change",
        mate: "id-Mira",
        run: "run-1",
        design: "shop",
        seq: 1,
        files: [
          { path: ".mate-ask", content: "", blob: "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391" },
        ],
      });
      yield* Effect.sleep("1000 millis");
      assert.deepStrictEqual(
        { opening, answer: frames.flatMap(({ steps }) => steps) },
        { opening: ["open", "ask"], answer: ["id-Juno.u-ana"] },
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  20_000,
);
