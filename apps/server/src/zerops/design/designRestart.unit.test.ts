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

const PATH = "app-designs/design/summit";
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const line = (words: string) => `<p class="absolute left-[40px] top-[40px]">${words}</p>\n`;
const note = (words: string) => `<p class="absolute left-[40px] top-[400px]">${words}</p>\n`;

/** Juno, a Mate whose HQ does not answer, on its workspace `ws`: started anew on the same disk. */
const juno = (ws: string, root: string) =>
  Effect.gen(function* () {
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
    yield* project.ready;
    return { project, designs };
  });

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |       else asides.set(at, { conversation, name, file, on: held, id: held.id }); →       else yield* fs.remove(at);
it.live(
  "DG-RESTARTASIDE: What an agent wrote into its page after a put-in moved it aside, the Mate then stopped and started again, is its write: taken at its turn's end beside the change the put-in brought; breaks: the start deletes the only text of the agent's last words",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const ws = `${root}/Juno`;
      yield* fs.makeDirectory(ws, { recursive: true });
      const inDesign = `${ws}/app-designs/design/summit/home.html`;
      const copy = `${ws}/app-designs/.drawing/c1/design/summit`;
      const settle = Effect.sleep("1500 millis");
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { project, designs } = yield* juno(ws, root);
          yield* designs.write(
            {
              path: PATH,
              edits: [
                {
                  file: "design.json",
                  base: null,
                  text: `${JSON.stringify({ name: "Summit", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
                },
                { file: "home.html", base: null, text: page(line("Peaks")) },
              ],
            } as never,
            ANA as never,
          );
          yield* Effect.sleep("2500 millis");
          yield* project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
          // Ana adds a note; the agent's next words put it into its copy, its page moved aside.
          yield* designs.write(
            {
              path: PATH,
              edits: [
                {
                  file: "home.html",
                  base: revisionOf(yield* fs.readFile(inDesign)),
                  text: page(`${line("Peaks")}${note("Ana's note")}`),
                },
              ],
            } as never,
            ANA as never,
          );
          yield* settle;
          yield* project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
          yield* settle;
          // Its writer held the page open: it writes there, aside, and the Mate stops.
          const aside = (yield* fs.readDirectory(copy)).find((one) => one.endsWith(".mate-was"));
          assert.isDefined(aside);
          yield* fs.writeFileString(`${copy}/${aside}`, page(line("High peaks")));
        }),
      );
      const { project } = yield* juno(ws, root);
      yield* settle;
      yield* project.turnEnded("c1");
      yield* settle;
      const text = yield* fs.readFileString(inDesign);
      assert.deepStrictEqual(
        [text.includes(">High peaks<"), text.includes(">Ana's note<")],
        [true, true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         takeAgain(`${found.conversation}${COPY_KEY}${name}`); →         void name;
it.live(
  "DG-RESTARTWATCH: A Mate started again while its agent works on in its copy takes what the agent writes there as it writes it, before any words or turn's end; breaks: after a restart in the middle of a turn the canvas shows nothing of the agent's work until it speaks again",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const ws = `${root}/Juno`;
      yield* fs.makeDirectory(ws, { recursive: true });
      const inDesign = `${ws}/app-designs/design/summit/home.html`;
      const inCopy = `${ws}/app-designs/.drawing/c1/design/summit/home.html`;
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { project, designs } = yield* juno(ws, root);
          yield* designs.write(
            {
              path: PATH,
              edits: [
                {
                  file: "design.json",
                  base: null,
                  text: `${JSON.stringify({ name: "Summit", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
                },
                { file: "home.html", base: null, text: page(line("Peaks")) },
              ],
            } as never,
            ANA as never,
          );
          yield* Effect.sleep("2500 millis");
          yield* project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
        }),
      );
      yield* juno(ws, root);
      yield* Effect.sleep("1500 millis");
      yield* fs.writeFileString(inCopy, page(line("High peaks")));
      yield* Effect.sleep("2000 millis");
      assert.include(yield* fs.readFileString(inDesign), ">High peaks<");
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |               if ((held?.unread.size ?? 0) > 0 || untaken.length > 0) →               if (false)
it.live(
  "DG-LEFTUNREAD: A left conversation's copy whose last write does not read when its copy goes stays until a later look takes that write into the design; breaks: the copy is deleted with the only text of the agent's last write",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const ws = `${root}/Juno`;
      yield* fs.makeDirectory(ws, { recursive: true });
      const inDesign = `${ws}/app-designs/design/summit/home.html`;
      const inCopy = `${ws}/app-designs/.drawing/c1/design/summit/home.html`;
      const { project, designs } = yield* juno(ws, root);
      yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Summit", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
            },
            { file: "home.html", base: null, text: page(line("Peaks")) },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.sleep("2500 millis");
      yield* project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* project.turnEnded("c1");
      // Its last write, as the copy goes, does not read.
      yield* fs.writeFileString(inCopy, page(line("High peaks")));
      yield* fs.chmod(inCopy, 0o000);
      yield* project.conversationGone("c1");
      const stays = yield* fs.exists(inCopy);
      if (stays) yield* fs.chmod(inCopy, 0o644);
      yield* project.conversationGone("c1");
      assert.deepStrictEqual(
        [
          stays,
          (yield* fs.readFileString(inDesign)).includes(">High peaks<"),
          yield* fs.exists(inCopy),
        ],
        [true, true, false],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/designDisk.ts |         if (path.basename(entry).startsWith(".") && entry.endsWith(STAGED)) →         if (false)
it.effect(
  "DG-DROPSTAGED: A Mate started after a stop in the middle of a write to a design's folder finds none of the files that write staged beside its pages, and every page as it stood; breaks: a staged design.json or page stays hidden in the folder after every such stop, more of them each time",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const designs = yield* fs.makeTempDirectoryScoped();
      yield* fs.makeDirectory(`${designs}/summit/parts`, { recursive: true });
      yield* fs.writeFileString(`${designs}/summit/home.html`, page(line("Peaks")));
      yield* fs.writeFileString(`${designs}/summit/.home.html.mate-write`, page(line("Hal")));
      yield* fs.writeFileString(`${designs}/summit/.design.json.mate-write`, "{");
      yield* fs.writeFileString(`${designs}/summit/parts/.card.html.mate-write`, "<template>");
      yield* (yield* makeDesignDisk).dropStaged(designs);
      assert.deepStrictEqual((yield* fs.readDirectory(designs, { recursive: true })).toSorted(), [
        "summit",
        "summit/home.html",
        "summit/parts",
      ]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
);
