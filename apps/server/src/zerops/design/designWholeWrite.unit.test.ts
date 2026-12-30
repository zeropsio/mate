import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { fileOps, idsOf } from "@t3tools/shared/design/ops";
import { DesignChangeFile } from "@t3tools/shared/mateLink";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import * as Link from "./designLink.ts";
import { heardSteps, liveFiles } from "./designLive.ts";
import { packSteps, unpackSteps } from "./designSave.ts";
import { DesignRecord, EMPTY_RECORD } from "./designRecord.ts";
import { saysAnew } from "./designWholeWrite.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

const PATH = "app-designs/design/cabin";
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Photos</title></head>\n<body class="bg-page text-ink">\n${body}</body>\n</html>\n`;
const drawn = (who: string) =>
  `<main class="p-6"><h1>Add photos</h1><p>${who}</p><img src="a.png" alt=""></main>\n`;

/** Juno, a Mate whose HQ does not answer, with Ana's near-empty frame of photos.html. */
const juno = (frame: string) =>
  Effect.gen(function* () {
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
            text: `${JSON.stringify({ name: "Cabin", pages: [{ name: "Main", screens: ["photos.html"] }] })}\n`,
          },
          { file: "photos.html", base: null, text: page(frame) },
        ],
      } as never,
      ANA as never,
    );
    yield* Effect.forkScoped(Stream.runDrain(designs.subscribe(PATH)));
    yield* Effect.sleep("2500 millis");
    return { project, ws };
  });

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |             ...(anew ? { saw: page.holds } : {}), →             ...{},
it.live(
  "DG-ONEWHOLE: Two conversations that each write Ana's near-empty photos.html whole in their copies at once leave the design's page as the later one drew it, alone; the earlier one's next words bring that page into its copy and say once whose it is; breaks: the page stands twice over and the two agents correct each other for minutes",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { project, ws } = yield* juno('<div class="h-16"></div>\n');
      const copyOf = (c: string) => `${ws}/app-designs/.drawing/${c}/design/cabin/photos.html`;
      yield* project.copyFor("c1", ["cabin"], false).pipe(Effect.tap(({ said }) => said));
      yield* project.copyFor("c2", ["cabin"], false).pipe(Effect.tap(({ said }) => said));
      for (const c of ["c1", "c2"]) yield* fs.writeFileString(copyOf(c), page(drawn(c)));
      yield* project.turnEnded("c1");
      yield* Effect.sleep("1000 millis");
      yield* project.turnEnded("c2");
      yield* Effect.sleep("1000 millis");
      const text = yield* fs.readFileString(`${ws}/app-designs/design/cabin/photos.html`);
      // Which of the two came later is the take's: its watch may read either copy first. The other
      // one's next words bring the later page into its copy, and say once whose it is.
      const [later, earlier] = text.includes("<p>c2</p>") ? ["c2", "c1"] : ["c1", "c2"];
      const { kept } = yield* project
        .copyFor(earlier, ["cabin"], false)
        .pipe(Effect.tap(({ said }) => said));
      const again = yield* project
        .copyFor(earlier, ["cabin"], false)
        .pipe(Effect.tap(({ said }) => said));
      assert.deepStrictEqual(
        [
          text.split("<h1>Add photos</h1>").length - 1,
          text.includes(`<p>${later}</p>`),
          text.includes(`<p>${earlier}</p>`),
        ],
        [1, true, false],
      );
      assert.deepStrictEqual(
        [kept, again.kept, (yield* fs.readFileString(copyOf(earlier))).includes(`<p>${later}</p>`)],
        [
          [
            "Another conversation of yours wrote photos.html whole since you wrote it, and that page stands in place of yours. Read it, and do not write it whole again unless you are asked to.",
          ],
          [],
          true,
        ],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

const BASE = (body: string) => {
  const text = page(body);
  return { text, ids: idsOf(text, "base") };
};
const anew = (body: string, after: string) =>
  saysAnew("photos.html", BASE(body), fileOps("photos.html", BASE(body), page(after), STAMP));
const STAMP = { seat: "id-Juno", clock: 9 };

// witness: apps/server/src/zerops/design/designWholeWrite.ts |     return !words && !PICTURES.has(element.tag); →     return false;
it("DG-SAYSANEW: A page written whole over a blank screen, a bare frame or an empty header it keeps says the page anew; one that keeps a header with its title, or a picture, or edits one part, does not; breaks: two agents' pages from one empty frame stand twice, or a hero and a footer edit made at once lose one of them", () => {
  assert.deepStrictEqual(
    [
      anew("", drawn("a")),
      anew('<div class="h-16"></div>\n', drawn("a")),
      anew("<header></header>\n", `<header class="h-12">${drawn("a")}</header>\n`),
      anew('<div class="h-16"></div>\n', `<div class="h-16"></div>\n${drawn("a")}`),
      anew("<header><h1>Cabin</h1></header>\n", `<header><h1>Cabin</h1></header>\n${drawn("a")}`),
      anew('<img src="a.png" alt="">\n', `<img src="a.png" alt="">\n${drawn("a")}`),
      anew(
        "<section><h2>Hero</h2></section>\n<footer><p>Foot</p></footer>\n",
        "<section><h2>Hero, new</h2><p>More</p></section>\n<footer><p>Foot</p></footer>\n",
      ),
    ],
    [true, true, true, true, false, false, false],
  );
});

const SAW = [["id-Mira.k2", "1-3"]] as const;

// witness: apps/server/src/zerops/design/designLive.ts |     step.seat === change.mate || step.seat.startsWith(`${change.mate}.`) ? [{ ...step, file }] : [], →     step.seat === change.mate || step.seat.startsWith(`${change.mate}.`) ? [{ seat: step.seat, clock: step.clock, file, ops: step.ops }] : [],
it("DG-SAWTRAVELS: A step travels whole, what a page said anew was made on with it, wherever it goes: the design-change frame that carries it, the step heard from it, and the record that keeps it; breaks: one Mate lets the later page stand alone while another, or the same one after a restart, shows both", () => {
  const step = { seat: "id-Juno", clock: 4, file: "photos.html", ops: [], saw: SAW };
  const { files } = liveFiles([
    {
      path: "photos.html",
      before: null,
      was: null,
      text: page(""),
      blob: "0".repeat(40),
      by: null,
      steps: [step],
    },
  ]);
  const sent = Schema.decodeUnknownSync(DesignChangeFile)(JSON.parse(JSON.stringify(files[0])));
  const heard = heardSteps({ mate: "id-Juno" }, "photos.html", sent.ops ?? []);
  const kept = Schema.decodeUnknownSync(DesignRecord)(
    JSON.parse(JSON.stringify({ ...EMPTY_RECORD, mine: [{ step }] })),
  );
  assert.deepStrictEqual([heard, kept.mine.map(({ step: one }) => one)], [[step], [step]]);
});

// witness: apps/server/src/zerops/design/designSave.ts |       steps.map(({ step, by }) => ({ ...step, ...(by === undefined ? {} : { by }) })), →       steps.map(({ step: { seat, clock, file, ops }, by }) => ({ seat, clock, file, ops, ...(by === undefined ? {} : { by }) })),
it("DG-SAWSAVED: A save carries each step whole, so a page said anew keeps what that page was made on, so the step it brings back in every Mate's log still lets the later page stand alone; breaks: two agents' pages stand twice again once the design is saved", () => {
  const step = { seat: "id-Juno", clock: 3, file: "home.html", ops: [], saw: SAW };
  assert.deepStrictEqual(
    (unpackSteps(packSteps([{ step }])) ?? []).map(({ step: one }) => one),
    [step],
  );
});
