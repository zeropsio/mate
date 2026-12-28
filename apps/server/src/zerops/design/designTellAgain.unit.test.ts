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
const BEN = { kind: "person", id: "u-ben", name: "Ben" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         if (runs.length > 0 && handOf(runs.at(-1)![0]!) === handOf(one)) runs.at(-1)!.push(one); →         if (runs.length > 0) runs.at(-1)!.push(one);
it.live(
  "DG-TELLAGAIN: Ana and then Ben change Juno's page while no link carries it, and the link comes back: the steps told again go as one change for each hand in their order, so the other Mates hear Ana's step as hers and Ben's as his; breaks: after an outage both steps go out under Ben's name, and a colleague is told Ben changed what Ana did",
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
      yield* Effect.sleep("2500 millis");
      let clock = 100;
      const act = (who: typeof ANA | typeof BEN, from: string, to: string) =>
        Effect.gen(function* () {
          const held = told.get("home.html")!;
          const stamp = { seat: `id-Juno.${who.id}`, clock: ++clock };
          const text = held.text.replace(from, to);
          const ops = diffOps(
            { text: held.text, ids: new Map(held.ids.map((id, n) => [n, id])) },
            text,
            stamp as never,
          );
          yield* designs.write(
            {
              path: PATH,
              edits: [{ file: "home.html", base: held.revision, text, steps: [{ ...stamp, ops }] }],
            } as never,
            who as never,
          );
          yield* Effect.sleep("300 millis");
        });
      yield* act(ANA, "Old", "New");
      yield* act(BEN, "Body", "Text");
      // The link comes back: what it tells of Juno's steps, by hand.
      const frames: Array<ReadonlyArray<readonly [string, ReadonlyArray<string>]>> = [];
      yield* Effect.forkScoped(
        link.relay((frame) =>
          Effect.sync(() => {
            if (frame.type === "design-change")
              frames.push(
                frame.files.map((file) => [
                  file.by?.name ?? "agent",
                  (file.ops ?? []).map((step) => step.seat),
                ]),
              );
          }),
        )({ writes: true, moves: true, hands: false }),
      );
      yield* Effect.sleep("1500 millis");
      // Of the steps told again, the two canvases' (the design's making is Juno's own).
      const canvases = frames
        .flat()
        .map(([by, seats]) => [by, seats.filter((seat) => seat.startsWith("id-Juno.u-"))] as const)
        .filter(([, seats]) => seats.length > 0);
      assert.deepStrictEqual(canvases, [
        ["Ana", ["id-Juno.u-ana"]],
        ["Ben", ["id-Juno.u-ben"]],
      ]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  20_000,
);
