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
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

const PATH = "app-designs/design/summit";
const svg = (sky: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="${sky}"/></svg>\n`;
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const DAY = page(
  '<div class="absolute left-[0px] top-[0px] w-[1280px] h-[300px] bg-[#88aacc]">Peaks</div>\n',
);

/** Juno, a Mate whose HQ does not answer, with Ana's day page of Summit. */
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
  yield* designs.write(
    {
      path: PATH,
      edits: [
        {
          file: "design.json",
          base: null,
          text: `${JSON.stringify({ name: "Summit", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
        },
        { file: "home.html", base: null, text: DAY },
      ],
    } as never,
    ANA as never,
  );
  yield* Effect.forkScoped(Stream.runDrain(designs.subscribe(PATH)));
  yield* Effect.sleep("2500 millis");
  const inDesign = `${ws}/app-designs/design/summit/home.html`;
  const inCopy = `${ws}/app-designs/.drawing/c1/design/summit/home.html`;
  /** A turn of c1: its words, then what its commands write, then its end. */
  const turn = (write: Effect.Effect<void, PlatformError.PlatformError>) =>
    Effect.gen(function* () {
      yield* project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* write;
      yield* Effect.sleep("1500 millis");
      yield* project.turnEnded("c1");
      yield* Effect.sleep("1000 millis");
    });
  const read = (file: string) => fs.readFileString(file);
  const design = `${ws}/app-designs/design/summit`;
  const copy = `${ws}/app-designs/.drawing/c1/design/summit`;
  return { project, turn, inDesign, inCopy, read, design, copy };
});

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         const end = copyFileEnd(copy.files[file]?.id ?? null, id, shared?.files.get(file) ?? null); →         const end = id === (shared?.files.get(file) ?? null) ? "same" : "take";
it.live(
  "DG-PICTUREBASE: A picture of Summit goes by the contents it came into a conversation's copy with: one the copy left as it was never goes over the design's newer one, the design's newer one and a new picture come into the copy, and where both changed it the design's stands and the conversation is told once at its next words; breaks: the agent's evening pictures go back to day everywhere at its turn's end, and nobody is told",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const sky = (folder: string) =>
        fs.readFileString(`${folder}/assets/sky.svg`).pipe(Effect.orElseSucceed(() => "none"));
      const settle = Effect.sleep("1500 millis");
      yield* fs.makeDirectory(`${mate.design}/assets`, { recursive: true });
      yield* fs.writeFileString(`${mate.design}/assets/sky.svg`, svg("day"));
      yield* settle;
      // Its words: the day picture comes into its copy.
      yield* mate.project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      const given = yield* sky(mate.copy);
      // Its command, after a cd, gives the design's own picture the evening, and a stove.
      yield* fs.writeFileString(`${mate.design}/assets/sky.svg`, svg("evening"));
      yield* fs.writeFileString(`${mate.design}/assets/stove.svg`, svg("stove"));
      yield* settle;
      yield* mate.project.turnEnded("c1");
      yield* settle;
      const afterTurn = yield* sky(mate.design);
      const { kept: quiet } = yield* mate.project
        .copyFor("c1", ["summit"], false)
        .pipe(Effect.tap(({ said }) => said));
      const brought = [yield* sky(mate.copy), yield* fs.exists(`${mate.copy}/assets/stove.svg`)];
      // Both change it: night in its copy, dawn in the design's folder.
      yield* fs.writeFileString(`${mate.copy}/assets/sky.svg`, svg("night"));
      yield* fs.writeFileString(`${mate.design}/assets/sky.svg`, svg("dawn"));
      yield* settle;
      yield* mate.project.turnEnded("c1");
      yield* settle;
      const both = yield* sky(mate.design);
      const { kept } = yield* mate.project
        .copyFor("c1", ["summit"], false)
        .pipe(Effect.tap(({ said }) => said));
      const { kept: again } = yield* mate.project
        .copyFor("c1", ["summit"], false)
        .pipe(Effect.tap(({ said }) => said));
      assert.deepStrictEqual(
        [given, afterTurn, quiet, brought, both, yield* sky(mate.copy), kept, again],
        [
          svg("day"),
          svg("evening"),
          [],
          [svg("evening"), true],
          svg("dawn"),
          svg("dawn"),
          [
            "assets/sky.svg did not go in: it changed in the design after it came into your copy, and the design's stands; your copy holds it now. Look at it again before you say what it shows.",
          ],
          [],
        ],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |           photoFileKind(file) === "tile" || →           false ||
it.live(
  "DG-PHOTOCOPY: A conversation's copy of Summit holds a photo's flat picture, which its page shows, and none of the photo's tiles, which only the photo editor reads; breaks: every agent's copy fills with dozens of megabytes of tiles at each turn",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const folder = `${mate.design}/assets/egret.photo`;
      yield* fs.makeDirectory(folder, { recursive: true });
      yield* fs.writeFile(`${folder}/egret-1.webp`, new TextEncoder().encode("RIFF....WEBPflat"));
      yield* fs.writeFile(
        `${folder}/t-0123456789abcdef.png`,
        new TextEncoder().encode("\x89PNGtile"),
      );
      yield* Effect.sleep("1500 millis");
      yield* mate.project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      const held = (file: string) => fs.exists(`${mate.copy}/assets/egret.photo/${file}`);
      assert.deepStrictEqual(
        [yield* held("egret-1.webp"), yield* held("t-0123456789abcdef.png")],
        [true, false],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |           if (base !== undefined && was?.took?.[file] === base) replaced.push([file, theirs]); →           if (false) replaced.push([file, theirs]);
it.live(
  "DG-PICTURELOST: A conversation whose own logo went into Summit and was then replaced there by another's is told once at its next words whose stands now, as its copy is given that one; breaks: its agent says its logo is in the design while another's stands there, and nobody tells it",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const settle = Effect.sleep("1500 millis");
      const logo = (folder: string) => `${folder}/assets/logo.svg`;
      const copyOf = (c: string) => mate.copy.replace("/c1/", `/${c}/`);
      yield* fs.makeDirectory(`${mate.design}/assets`, { recursive: true });
      yield* fs.writeFileString(logo(mate.design), svg("first"));
      yield* settle;
      yield* mate.project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* fs.writeFileString(logo(mate.copy), svg("juno"));
      yield* settle;
      yield* mate.project.turnEnded("c1");
      yield* settle;
      yield* mate.project.copyFor("c2", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* fs.writeFileString(logo(copyOf("c2")), svg("mira"));
      yield* settle;
      yield* mate.project.turnEnded("c2");
      yield* settle;
      const stands = yield* fs.readFileString(logo(mate.design));
      const { kept } = yield* mate.project
        .copyFor("c1", ["summit"], false)
        .pipe(Effect.tap(({ said }) => said));
      const { kept: again } = yield* mate.project
        .copyFor("c1", ["summit"], false)
        .pipe(Effect.tap(({ said }) => said));
      assert.deepStrictEqual(
        [stands, yield* fs.readFileString(logo(mate.copy)), kept, again],
        [
          svg("mira"),
          svg("mira"),
          [
            "Another conversation of yours changed assets/logo.svg in the design after you did, and theirs stands; your copy holds it now. Look at it again before you say what it shows.",
          ],
          [],
        ],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |           if (atWork.has(conversation) && expected !== null) →           if (expected !== null)
it.live(
  "DG-NOASIDE: A conversation's turn that ends with another's change put into its copy leaves nothing of its own write set aside there: its write was taken, and no writer of it runs to want the old file; breaks: a hidden .home.html.mate-was stands in the copy for good, its words nowhere",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const settle = Effect.sleep("1500 millis");
      const copyOf = (c: string) => mate.copy.replace("/c1/", `/${c}/`);
      yield* mate.project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* mate.project.copyFor("c2", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* fs.writeFileString(
        `${copyOf("c2")}/home.html`,
        (yield* fs.readFileString(`${copyOf("c2")}/home.html`)).replace(">Peaks<", ">High peaks<"),
      );
      yield* fs.writeFileString(
        `${copyOf("c1")}/home.html`,
        (yield* fs.readFileString(`${copyOf("c1")}/home.html`)).replace("bg-white", "bg-[#fffaf0]"),
      );
      yield* settle;
      yield* mate.project.turnEnded("c1");
      yield* settle;
      yield* mate.project.turnEnded("c2");
      yield* settle;
      const left = (yield* fs.readDirectory(copyOf("c2"))).filter((one) => one.startsWith("."));
      const page = yield* fs.readFileString(`${copyOf("c2")}/home.html`);
      assert.deepStrictEqual(
        [left, page.includes(">High peaks<"), page.includes("bg-[#fffaf0]")],
        [[], true, true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);
