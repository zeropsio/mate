import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import * as Link from "./designLink.ts";
import { makeDesignMakes } from "./designMakes.ts";
import * as Designs from "./Designs.ts";
import type { MadeAsk, MadeHq } from "./madeHq.ts";
import { makeMediaTool } from "./makeMediaVerb.ts";
import * as Project from "./ProjectDesigns.ts";

const PATH = "app-designs/design/slow-ferry";
/** A picture's first bytes, as HQ hands a made one over. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const HOME = `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n<img class="absolute left-[0px] top-[0px] w-[640px] h-[400px]" src="assets/egret.png">\n</body>\n</html>\n`;

/** Mira's Mate with Ana's Slow ferry and its egret, Mira's conversation c1 drawing in its copy. */
const mira = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const ws = `${root}/Mira`;
  yield* fs.makeDirectory(ws, { recursive: true });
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
          text: `${JSON.stringify({ name: "Slow ferry", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
        },
        { file: "home.html", base: null, text: HOME },
      ],
    } as never,
    ANA as never,
  );
  const design = `${ws}/${PATH}`;
  yield* fs.makeDirectory(`${design}/assets`, { recursive: true });
  yield* fs.writeFile(`${design}/assets/egret.png`, PNG);
  yield* Effect.forkScoped(Stream.runDrain(designs.subscribe(PATH)));
  // Mira's words name it: her conversation's copy of it stands.
  yield* project.copyFor("c1", ["slow-ferry"], false).pipe(Effect.tap(({ said }) => said));
  return { ws, designs, design, copy: `${ws}/app-designs/.drawing/c1/design/slow-ferry` };
});

/** HQ as the spec answers it: a key that pays, one picture model; each ask waits in `asked`. */
const hqOf = Effect.gen(function* () {
  const asked = yield* Queue.unbounded<MadeAsk>();
  let made = 0;
  const hq: MadeHq = {
    offer: () =>
      Effect.succeed({
        _tag: "answered",
        value: {
          payer: "organisation",
          models: [
            {
              id: "quill-3",
              name: "Quill 3",
              kind: "picture",
              acts: ["new", "another", "change", "wider", "cutout"],
              ratios: ["1:1"],
              aboutUsd: 0.04,
            },
          ],
        },
      }),
    ask: (ask) =>
      Effect.as(Queue.offer(asked, ask), {
        _tag: "answered",
        value: { id: `make-${String(++made)}`, price: 0.04 },
      }),
    list: Effect.succeed({ _tag: "answered", value: [] }),
    file: () =>
      Effect.succeed({ _tag: "answered", value: { bytes: PNG, contentType: "image/png" } }),
    upload: () => Effect.succeed({ _tag: "answered", value: "upload-1" }),
  };
  return { hq, asked };
});

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

// witness: packages/shared/src/design/format.ts |   return /^(?:\.\/)?(?:design\/)?([^/]+)$/u.exec(trimmed)?.[1] ?? null; →   return /^(?:\.\/)?([^/]+)$/u.exec(trimmed)?.[1] ?? null;
it.live(
  "DG-AGENT-MAKES: An agent's make_media reaches the design however the agent names it (its folder's name, design/<name>, the path from the Mate's root, the absolute path, the path of its own copy) and its picture however it names it, HQ is asked by the design's own path, and the made file stands in the agent's copy when the call answers; a name that is no design is refused before HQ is asked, with the names there are; breaks: an agent asked for a photo is refused four times and gives up",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* mira;
      const hq = yield* hqOf;
      let ids = 0;
      const newId = Effect.sync(
        () => `${String(++ids).padStart(7, "0")}a-0000-4000-8000-000000000000`,
      );
      const makes = yield* makeDesignMakes({
        hq: hq.hq,
        designs: mate.designs,
        mate: Effect.succeed({ name: "Mira" }),
        newId,
      });
      const tool = makeMediaTool({
        makes,
        askerOf: () => Effect.succeed(null),
        newId,
        threadId: ThreadId.make("c1/s/1"),
        conversation: "c1",
      });
      const named = [
        "slow-ferry",
        "design/slow-ferry",
        "app-designs/design/slow-ferry",
        mate.design,
        mate.copy,
      ];
      /** What HQ was asked, or the call's answer where it asked nothing: a refusal fails here. */
      const askedOr = (running: Fiber.Fiber<{ readonly text: string }>, named: string) =>
        Effect.raceFirst(
          Queue.take(hq.asked),
          Effect.flatMap(Fiber.join(running), (told) =>
            Effect.sync((): MadeAsk => assert.fail(`${named}: asked nothing: ${told.text}`)),
          ),
        );
      let at = 0;
      for (const design of named) {
        at += 1;
        const running = yield* Effect.forkChild(
          tool.run({ kind: "picture", act: "new", words: `A ferry, take ${String(at)}`, design }),
        );
        const ask = yield* askedOr(running, design);
        assert.strictEqual(ask.design, PATH, design);
        yield* makes.delivered({
          delivery: `d-${String(at)}`,
          id: `make-${String(at)}`,
          state: "made",
          kind: "picture",
          design: ask.design,
          file: ask.file,
        });
        const told = yield* Fiber.join(running);
        assert.isFalse(told.isError, told.text);
        const file = `${ask.file}.png`;
        assert.isTrue(yield* fs.exists(`${mate.copy}/${file}`), `${design}: ${file} in the copy`);
      }
      // Its picture by its name alone, and by the path in its copy.
      for (const from of ["egret.png", `${mate.copy}/assets/egret.png`]) {
        at += 1;
        const running = yield* Effect.forkChild(
          tool.run({ kind: "picture", act: "cutout", design: "slow-ferry", from }),
        );
        const ask = yield* askedOr(running, from);
        assert.strictEqual(ask.inputs.length, 1, from);
        yield* makes.delivered({
          delivery: `d-${String(at)}`,
          id: `make-${String(at)}`,
          state: "made",
          kind: "picture",
          design: ask.design,
          file: ask.file,
        });
        yield* Fiber.join(running);
      }
      // No design of that name: refused, with the one there is; HQ is asked nothing.
      const none = yield* tool.run({ kind: "picture", words: "A ferry", design: "fernwood" });
      assert.isTrue(none.isError);
      assert.include(none.text, "slow-ferry");
      assert.isTrue(Option.isNone(yield* Queue.poll(hq.asked)));
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);
