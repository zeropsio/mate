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

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |       if (newer && (!written || behind)) yield* askOthers(name); →       if (!written || behind) yield* askOthers(name);
it.live(
  "DG-ASKONCE: Juno's change reaches Mira with one page by its blob alone, too large for a frame: Mira asks once, and Juno's answer, the same change told again with the same page by its blob, asks nothing more; breaks: the two Mates ask and answer each other every second, a frame of up to 48 KiB each time, until Juno saves",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const ws = `${root}/Mira`;
      const link = Context.get(yield* Layer.build(Link.layer), Link.DesignLink);
      const disk = yield* makeDesignDisk;
      const project = yield* Project.make({
        home: `${ws}/app-designs`,
        state: `${ws}/state`,
        disk,
        link,
        agentDrew: () => Effect.void,
        mate: Effect.succeed({ kind: "mate", id: "id-Mira", name: "Mira" } as const),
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
      let asks = 0;
      let frame: Parameters<typeof link.heard>[0] | null = null;
      yield* Effect.forkScoped(
        link.relay((up) =>
          up.type === "design-change" && up.files.some(({ path }) => path === ".mate-ask")
            ? Effect.suspend(() => {
                asks += 1;
                // Juno answers after her settle: the same change told again, a page by its blob.
                return frame === null
                  ? Effect.void
                  : Effect.forkDetach(
                      Effect.andThen(Effect.sleep("1500 millis"), link.heard(frame)),
                    );
              })
            : Effect.void,
        )({ writes: true, moves: true, hands: false }),
      );
      yield* Effect.sleep("2500 millis");
      const held = told.get("home.html")!;
      const stamp = { seat: "id-Juno.u-ana", clock: 201 };
      const text = held.text.replace("Old", "New");
      frame = {
        type: "design-change",
        mate: "id-Juno",
        run: "run-1",
        design: "shop",
        seq: 201,
        files: [
          {
            path: "home.html",
            content: text,
            blob: "1111111111111111111111111111111111111111",
            ops: [
              {
                ...stamp,
                ops: diffOps(
                  { text: held.text, ids: new Map(held.ids.map((id, n) => [n, id])) },
                  text,
                  stamp as never,
                ),
              },
            ],
            by: { userId: "u-ana", name: "Ana" },
          },
          { path: "big.html", blob: "2222222222222222222222222222222222222222" },
        ],
      } as never;
      const before = asks;
      yield* link.heard(frame!);
      // Her question goes, her settle runs, Juno's answer comes, and its settle again.
      yield* Effect.sleep("4000 millis");
      assert.strictEqual(asks - before, 1);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);
