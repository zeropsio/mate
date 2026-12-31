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
import { contentId, revisionOf } from "./designFiles.ts";
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";
import { runsOf } from "@t3tools/shared/design/edit";
import { editOps } from "@t3tools/shared/design/editOps";
import { fileNow, idsOf, type OpStep } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";
import { markWords } from "@t3tools/shared/design/wordMarks";

const PATH = "app-designs/design/kettle";
const SEAT = "id-Juno.tab";
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const BOX =
  '<div data-k="k1" class="absolute left-[40px] top-[40px] w-[160px] h-[60px] bg-[#336699]">k1</div>';

/**
 * One Mate of a project whose link relays: its designs, and every design-change it tells. `peers`:
 * the project's other Mates as HQ names them.
 */
const mateWith = (peers?: Effect.Effect<ReadonlyMap<string, string>>) =>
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
      ...(peers === undefined ? {} : { peers }),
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
    const told: Array<string> = [];
    const toldFiles: Array<string> = [];
    yield* Effect.forkScoped(
      link.relay((frame) =>
        Effect.sync(() => {
          if (frame.type === "design-change")
            for (const file of frame.files) {
              if ((file.ops ?? []).length > 0) toldFiles.push(file.path);
              for (const step of file.ops ?? []) told.push(`${step.seat}:${String(step.clock)}`);
            }
        }),
      )({ writes: true, moves: true, hands: false }),
    );
    return { designs, told, toldFiles, project, ws, link };
  });
const mate = mateWith();

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         if (left.length > 0 && (yield* options.link.live)) { →         if (false) {
it.live(
  "DG-TOLDTAKEN: A canvas's act and its undo taken in one write, which leave the page as it stood, are told to the other Mates as the write is taken, not with the next write or pass; breaks: a colleague's canvas shows her box drawn for seconds after she took it back, until the next save",
  () =>
    Effect.gen(function* () {
      const { designs, told } = yield* mate;
      const first = yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Kettle", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
            },
            { file: "home.html", base: null, text: page("") },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.forkScoped(Stream.runDrain(designs.subscribe(PATH)));
      // The design settles here and is open, as under a canvas.
      yield* Effect.sleep("2500 millis");
      const base =
        first._tag === "written"
          ? (first.files?.find((file) => file.file === "home.html")?.revision ?? null)
          : null;
      const act = {
        seat: SEAT,
        clock: 1,
        ops: [{ op: "insert", id: `s:${SEAT}:1:0`, html: BOX, parent: "body", after: null }],
      };
      const undo = { seat: SEAT, clock: 2, ops: [{ op: "undo", of: { seat: SEAT, clock: 1 } }] };
      yield* designs.write(
        {
          path: PATH,
          edits: [{ file: "home.html", base, text: page(""), steps: [act, undo] }],
        } as never,
        ANA as never,
      );
      // Told with the write: a moment for the relay to carry it, far less than a pass's second.
      yield* Effect.sleep("100 millis");
      assert.deepStrictEqual(
        [...new Set(told.filter((stamp) => stamp.startsWith(`${SEAT}:`)))].toSorted(),
        [`${SEAT}:1`, `${SEAT}:2`],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  20_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |       if (rest.length > 0) { →       if (false) {
it.live(
  "DG-TOLDCOPY: A conversation's write in its copy whose step lands on another page of the design (its new Cart kept apart as cart-2.html, Ana's Cart came first) is told to the other Mates as it is taken; breaks: a colleague's canvas lacks the agent's page until the next save",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { designs, toldFiles, project, ws } = yield* mate;
      yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Kettle", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
            },
            { file: "home.html", base: null, text: page("") },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.forkScoped(Stream.runDrain(designs.subscribe(PATH)));
      yield* Effect.sleep("2500 millis");
      yield* project.copyFor("c1", ["kettle"], false).pipe(Effect.tap(({ said }) => said));
      yield* designs.write(
        { path: PATH, edits: [{ file: "cart.html", base: null, text: page(BOX) }] } as never,
        ANA as never,
      );
      yield* Effect.sleep("500 millis");
      // Its agent makes its own Cart in its copy, never having seen Ana's.
      yield* fs.writeFileString(
        `${ws}/app-designs/.drawing/c1/design/kettle/cart.html`,
        page("<p>Agent cart</p>\n"),
      );
      const kept = `${ws}/app-designs/design/kettle/cart-2.html`;
      for (let waited = 0; waited < 5000 && !(yield* fs.exists(kept)); waited += 20)
        yield* Effect.sleep("20 millis");
      yield* Effect.sleep("100 millis");
      assert.deepStrictEqual(
        [yield* fs.exists(kept), toldFiles.includes("cart-2.html")],
        [true, true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  20_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                 copy === undefined ? "project" : null, →                 "project",
it.live(
  "DG-COPYHAND: A conversation's write in its copy that takes Ana's boxes away (the page written whole without them, a removal in place, the page removed) is told to her canvas as its Mate's own agent's write, as one in the design's folder is, so she is offered them back; breaks: she reads that the agent deleted her boxes and finds no Bring it back",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { designs, project, ws } = yield* mate;
      const changes: Array<{ readonly by: unknown; readonly gone: boolean }> = [];
      yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Kettle", pages: [{ name: "Main", screens: ["home.html", "plans.html", "cart.html"] }] })}\n`,
            },
            ...["home.html", "plans.html", "cart.html"].map((file) => ({
              file,
              base: null,
              text: page(`<p>${file}</p>\n${BOX}\n`),
            })),
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.forkScoped(
        Stream.runForEach(designs.subscribe(PATH), (event) =>
          Effect.sync(() => {
            if (event._tag !== "changed") return;
            for (const file of event.files)
              if (file.file.endsWith(".html") && !file.text.includes('data-k="k1"'))
                changes.push({ by: file.by ?? "agent", gone: false });
            for (const one of event.removedBy ?? [])
              changes.push({ by: one.by ?? "agent", gone: true });
            for (const file of event.removed)
              if (!(event.removedBy ?? []).some((one) => one.file === file))
                changes.push({ by: "agent", gone: true });
          }),
        ),
      );
      yield* Effect.sleep("2500 millis");
      yield* project.copyFor("c1", ["kettle"], false).pipe(Effect.tap(({ said }) => said));
      // Its agent reads the three pages whole first: what it then takes away of hers is lawful.
      yield* project.callEnded(
        "c1",
        new Map([
          [
            "kettle",
            {
              named: [],
              whole: ["home.html", "plans.html", "cart.html"],
              wholeAny: false,
              part: [],
              partAny: false,
            },
          ],
        ]),
      );
      const copy = `${ws}/app-designs/.drawing/c1/design/kettle`;
      // Whole, without her box; her box removed in place; the page removed.
      yield* fs.writeFileString(`${copy}/home.html.new`, page("<p>home.html</p>\n"));
      yield* fs.rename(`${copy}/home.html.new`, `${copy}/home.html`);
      yield* fs.writeFileString(`${copy}/plans.html`, page("<p>plans.html</p>\n"));
      yield* fs.remove(`${copy}/cart.html`);
      yield* project.turnEnded("c1");
      yield* Effect.sleep("1500 millis");
      assert.deepStrictEqual(
        changes.map(({ by, gone }) => `${String(by)}${gone ? " gone" : ""}`).toSorted(),
        ["agent", "agent", "agent gone"],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  20_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                         { ...moved.get(file), conversation: copy, who: [own] }, →                         { ...moved.get(file), conversation: copy },
it.live(
  "DG-COPYNAMED: A conversation's write in its copy is told to the canvas as this Mate's, by its name, beside its conversation: a canvas with no hand of that conversation in sight (its turn over by then) still says who wrote it; breaks: Ana reads that someone brought back the box she deleted, when it was her own Mate's agent",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { designs, project, ws } = yield* mate;
      const told: Array<unknown> = [];
      yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Kettle", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
            },
            { file: "home.html", base: null, text: page("<p>Home</p>\n") },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.forkScoped(
        Stream.runForEach(designs.subscribe(PATH), (event) =>
          Effect.sync(() => {
            if (event._tag !== "changed") return;
            for (const file of event.files)
              if (file.file === "home.html" && file.text.includes("Memory"))
                told.push({ by: file.by, who: file.who, conversation: file.conversation });
          }),
        ),
      );
      yield* Effect.sleep("2500 millis");
      yield* project.copyFor("c1", ["kettle"], false).pipe(Effect.tap(({ said }) => said));
      yield* fs.writeFileString(
        `${ws}/app-designs/.drawing/c1/design/kettle/home.html`,
        page("<p>Home</p>\n<p>Memory</p>\n"),
      );
      yield* project.turnEnded("c1");
      yield* Effect.sleep("1500 millis");
      assert.deepStrictEqual(told, [
        { by: undefined, who: [{ kind: "mate", id: "id-Juno", name: "Juno" }], conversation: "c1" },
      ]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  20_000,
);

// witness: apps/server/src/zerops/design/Designs.ts |           return hand === undefined || (hand.by === undefined && hand.who === undefined) →           return hand === undefined || hand.by === undefined
it.live(
  "DG-COPYGONENAMED: A conversation's removal of a page in its copy is told to the canvas as this Mate's, by its name, as its writes are: a canvas with no hand of that conversation in sight still says who took the page away; breaks: Ana reads that someone deleted her page, when it was her own Mate's agent",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { designs, project, ws } = yield* mate;
      const told: Array<unknown> = [];
      yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Kettle", pages: [{ name: "Main", screens: ["home.html", "cart.html"] }] })}\n`,
            },
            { file: "home.html", base: null, text: page("<p>Home</p>\n") },
            { file: "cart.html", base: null, text: page("<p>Cart</p>\n") },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.forkScoped(
        Stream.runForEach(designs.subscribe(PATH), (event) =>
          Effect.sync(() => {
            if (event._tag === "changed" && event.removed.includes("cart.html"))
              told.push(event.removedBy ?? []);
          }),
        ),
      );
      yield* Effect.sleep("2500 millis");
      yield* project.copyFor("c1", ["kettle"], false).pipe(Effect.tap(({ said }) => said));
      yield* project.callEnded(
        "c1",
        new Map([
          [
            "kettle",
            { named: [], whole: ["cart.html"], wholeAny: false, part: [], partAny: false },
          ],
        ]),
      );
      yield* fs.remove(`${ws}/app-designs/.drawing/c1/design/kettle/cart.html`);
      yield* project.turnEnded("c1");
      yield* Effect.sleep("1500 millis");
      assert.deepStrictEqual(told, [
        [{ file: "cart.html", who: [{ kind: "mate", id: "id-Juno", name: "Juno" }] }],
      ]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  20_000,
);

// witness: apps/server/src/zerops/design/designSteps.ts |   const seen = (id: string) => read.has(id) || madeWith.has(id); →   const seen = (id: string) => read.has(id);
it.live(
  "DG-INCOPY: A conversation's whole write takes away what was in its copy as the copy was made, read or not (a skeleton section, its other pages' too), and what it read since; what a later put-in brought (another conversation's section) and it never read stands; Ana's box keeps the law: unread it stands, read since her change it goes; breaks: a generator's page stands beside the skeleton it replaced, or another helper's new section goes without a word",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { designs, project, ws } = yield* mate;
      const pages = ["a.html", "b.html", "c.html", "d.html", "e.html"];
      const skeleton = (file: string, more = "") =>
        page(`<p>${file}</p>\n<section>Skeleton</section>\n${more}`);
      yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Kettle", pages: [{ name: "Main", screens: pages }] })}\n`,
            },
            ...pages.map((file) => ({ file, base: null, text: skeleton(file) })),
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.forkScoped(Stream.runDrain(designs.subscribe(PATH)));
      yield* Effect.sleep("2500 millis");
      // Ana draws her box on d and e, on each as it stands here.
      for (const file of ["d.html", "e.html"]) {
        const at = `${ws}/app-designs/design/kettle/${file}`;
        for (let tries = 0; tries < 20; tries++) {
          const drawn = yield* designs.write(
            {
              path: PATH,
              edits: [
                {
                  file,
                  base: revisionOf(yield* fs.readFile(at)),
                  text: skeleton(file, `${BOX}\n`),
                },
              ],
            } as never,
            ANA as never,
          );
          if (drawn._tag === "written") break;
        }
      }
      yield* Effect.sleep("500 millis");
      const copyOf = (c: string) => `${ws}/app-designs/.drawing/${c}/design/kettle`;
      const looked = (c: string, whole: ReadonlyArray<string>) =>
        project.callEnded(
          c,
          new Map([["kettle", { named: [], whole, wholeAny: false, part: [], partAny: false }]]),
        );
      // Juno's copy is made; then Mira's conversation adds a section to b and c.
      yield* project.copyFor("juno", ["kettle"], false).pipe(Effect.tap(({ said }) => said));
      yield* project.copyFor("mira", ["kettle"], false).pipe(Effect.tap(({ said }) => said));
      for (const file of ["b.html", "c.html"]) {
        const at = `${copyOf("mira")}/${file}`;
        const text = yield* fs.readFileString(at);
        yield* fs.writeFileString(at, text.replace("</body>", "<section>Other</section>\n</body>"));
      }
      yield* project.turnEnded("mira");
      yield* Effect.sleep("500 millis");
      // A later put-in brings it to Juno's copy; he reads c whole, and e (after Ana's box).
      yield* project.turnEnded("juno");
      yield* looked("juno", ["c.html", "e.html"]);
      // His generator writes every page whole: its own section, nothing else.
      for (const file of pages)
        yield* fs.writeFileString(
          `${copyOf("juno")}/${file}`,
          page(`<p>${file}</p>\n<section>Drawn</section>\n`),
        );
      yield* Effect.sleep("300 millis");
      yield* project.turnEnded("juno");
      yield* Effect.sleep("1000 millis");
      const ends = yield* Effect.forEach(pages, (file) =>
        Effect.map(fs.readFileString(`${ws}/app-designs/design/kettle/${file}`), (text) =>
          ["Skeleton", "Other", "k1", "Drawn"].filter((one) => text.includes(`>${one}<`)),
        ),
      );
      assert.deepStrictEqual(ends, [
        ["Drawn"],
        ["Other", "Drawn"],
        ["Drawn"],
        ["k1", "Drawn"],
        ["Drawn"],
      ]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |             ...(taker === undefined ? {} : { by: taker }), →             ...{},
it.live(
  "DG-UNDONAMED: Ana's undo of her recolour of a box Ben deleted since is told to her as not taken back by Ben's hand, the one that took the box: her Mate names who changed it after her; breaks: she reads that it can't be taken back any more, nobody named, while her canvas says at the press that it is no longer there",
  () =>
    Effect.gen(function* () {
      const { designs } = yield* mate;
      const BEN = { kind: "person", id: "u-ben", name: "Ben" } as const;
      const BEN_SEAT = "id-Juno.ben";
      const first = yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Kettle", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
            },
            { file: "home.html", base: null, text: page("") },
          ],
        } as never,
        ANA as never,
      );
      const clashes: Array<{ kind: string; who: ReadonlyArray<{ name?: string }> }> = [];
      let revision =
        first._tag === "written"
          ? (first.files?.find((file) => file.file === "home.html")?.revision ?? null)
          : null;
      yield* Effect.forkScoped(
        Stream.runForEach(designs.subscribe(PATH), (event) =>
          Effect.sync(() => {
            const one = event as unknown as {
              clashes?: ReadonlyArray<{ kind: string; who: ReadonlyArray<{ name?: string }> }>;
            };
            clashes.push(...(one.clashes ?? []));
          }),
        ),
      );
      yield* Effect.sleep("2500 millis");
      const box = `s:${SEAT}:1:0`;
      const wider = BOX.replace('bg-[#336699]"', 'bg-[#336699] rounded"');
      const write = (
        by: typeof ANA | typeof BEN,
        text: string,
        step: { seat: string; clock: number; ops: ReadonlyArray<unknown> },
      ) =>
        Effect.map(
          designs.write(
            {
              path: PATH,
              edits: [{ file: "home.html", base: revision, text, steps: [step] }],
            } as never,
            by as never,
          ),
          (wrote) => {
            if (wrote._tag === "written")
              revision =
                wrote.files?.find((file) => file.file === "home.html")?.revision ?? revision;
          },
        );
      yield* write(ANA, page(`${BOX}\n`), {
        seat: SEAT,
        clock: 1,
        ops: [{ op: "insert", id: box, html: BOX, parent: "body", after: null }],
      });
      yield* write(ANA, page(`${wider}\n`), {
        seat: SEAT,
        clock: 2,
        ops: [{ op: "class", id: box, name: "rounded", to: true, from: false }],
      });
      yield* write(BEN, page(""), {
        seat: BEN_SEAT,
        clock: 3,
        ops: [{ op: "delete", id: box, was: wider, ids: [box], parent: "body", after: null }],
      });
      yield* write(ANA, page(""), {
        seat: SEAT,
        clock: 4,
        ops: [{ op: "undo", of: { seat: SEAT, clock: 2 } }],
      });
      yield* Effect.sleep("1500 millis");
      assert.deepStrictEqual(
        clashes
          .filter(({ kind }) => kind === "since")
          .map(({ who }) => who.map(({ name }) => name)),
        [["Ben"]],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

/** Ana's and Ben's canvases on one Mate, each step written as its canvas sends it. */
const room = Effect.gen(function* () {
  const { designs } = yield* mate;
  const BEN = { kind: "person", id: "u-ben", name: "Ben" } as const;
  const first = yield* designs.write(
    {
      path: PATH,
      edits: [
        {
          file: "design.json",
          base: null,
          text: `${JSON.stringify({ name: "Kettle", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
        },
        { file: "home.html", base: null, text: page("") },
      ],
    } as never,
    ANA as never,
  );
  const said: Array<{ kind: string; label: string; gone: boolean; who: Array<string> }> = [];
  // What each since-note is of, as a canvas words it: a thing, or the words of a line.
  const of: Array<{ who: Array<string>; label: string; of?: string; tag?: string }> = [];
  let revision =
    first._tag === "written"
      ? (first.files?.find((file) => file.file === "home.html")?.revision ?? null)
      : null;
  let text = page("");
  yield* Effect.forkScoped(
    Stream.runForEach(designs.subscribe(PATH), (event) =>
      Effect.sync(() => {
        const one = event as unknown as {
          clashes?: ReadonlyArray<{
            kind: string;
            label: string;
            gone?: true;
            who: ReadonlyArray<{ name: string }>;
            of?: string;
            tag?: string;
          }>;
        };
        for (const clash of one.clashes ?? [])
          said.push({
            kind: clash.kind,
            label: clash.label,
            gone: clash.gone === true,
            who: clash.who.map(({ name }) => name),
          });
        for (const clash of one.clashes ?? [])
          if (clash.kind === "since")
            of.push({
              who: clash.who.map(({ name }) => name),
              label: clash.label,
              ...(clash.of === undefined ? {} : { of: clash.of }),
              ...(clash.tag === undefined ? {} : { tag: clash.tag }),
            });
      }),
    ),
  );
  yield* Effect.sleep("2500 millis");
  const step = (who: "Ana" | "Ben", clock: number, ops: ReadonlyArray<unknown>) =>
    Effect.gen(function* () {
      const wrote = yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "home.html",
              base: revision,
              text,
              steps: [{ seat: who === "Ana" ? SEAT : "id-Juno.ben", clock, ops }],
            },
          ],
        } as never,
        (who === "Ana" ? ANA : BEN) as never,
      );
      const home =
        wrote._tag === "written" ? wrote.files?.find((one) => one.file === "home.html") : undefined;
      revision = home?.revision ?? revision;
      text = home?.text ?? text;
      yield* Effect.sleep("300 millis");
    });
  return {
    step,
    since: () => said.filter(({ kind }) => kind === "since"),
    sinceOf: () => of,
    text: () => text,
  };
});

/** Box n, k-named, with `look` added to its classes where given. */
const boxOf = (n: number, look = "") =>
  `<div data-k="k${String(n)}" class="absolute left-[${String(200 * n)}px] top-[40px] w-[160px] h-[60px] bg-[#336699]${look}">k${String(n)}</div>`;
const idOf = (n: number) => `s:${SEAT}:${String(n)}:0`;
const deletion = (n: number) => [
  {
    op: "delete",
    id: idOf(n),
    was: boxOf(n, " rounded"),
    ids: [idOf(n)],
    parent: "body",
    after: null,
  },
];

// witness: apps/server/src/zerops/design/designSteps.ts |       ? { ...one, gone: true } →       ? one
it.live(
  "DG-NOTHINGBACK: An undo of a change on a thing somebody deleted is told as nothing to take back, by whom: Ana recolours her box, Ben deletes it, she undoes and is told Ben deleted it; once Ben takes his deletion back the box stands without her colour, as the fold has it; her undo of a recolour of three boxes, one of them deleted by Ben, takes the two back and tells one line of the third; breaks: she reads that her undo was refused, a change she can no longer see, or the two stay coloured with the third",
  () =>
    Effect.gen(function* () {
      const one = yield* Effect.scoped(
        Effect.gen(function* () {
          const { step, since, text } = yield* room;
          yield* step("Ana", 1, [
            { op: "insert", id: idOf(1), html: boxOf(1), parent: "body", after: null },
          ]);
          yield* step("Ana", 2, [
            { op: "class", id: idOf(1), name: "rounded", to: true, from: false },
          ]);
          yield* step("Ben", 3, deletion(1));
          yield* step("Ana", 4, [{ op: "undo", of: { seat: SEAT, clock: 2 } }]);
          yield* step("Ben", 5, [{ op: "undo", of: { seat: "id-Juno.ben", clock: 3 } }]);
          return {
            since: since(),
            box: text().includes(">k1<"),
            rounded: text().includes("rounded"),
          };
        }),
      );
      const three = yield* Effect.scoped(
        Effect.gen(function* () {
          const { step, since, text } = yield* room;
          for (const n of [1, 2, 3])
            yield* step("Ana", n, [
              { op: "insert", id: idOf(n), html: boxOf(n), parent: "body", after: null },
            ]);
          yield* step(
            "Ana",
            4,
            [1, 2, 3].map((n) => ({
              op: "class",
              id: idOf(n),
              name: "rounded",
              to: true,
              from: false,
            })),
          );
          const coloured = text().split("rounded").length - 1;
          yield* step("Ben", 5, deletion(2));
          yield* step("Ana", 6, [{ op: "undo", of: { seat: SEAT, clock: 4 } }]);
          return {
            since: since(),
            coloured,
            boxes: [1, 3].map((n) => text().includes(`>k${String(n)}<`)),
            rounded: text().includes("rounded"),
          };
        }),
      );
      assert.deepStrictEqual(
        { one, three },
        {
          one: {
            since: [{ kind: "since", label: "k1", gone: true, who: ["Ben"] }],
            box: true,
            rounded: false,
          },
          three: {
            since: [{ kind: "since", label: "k2", gone: true, who: ["Ben"] }],
            coloured: 3,
            boxes: [true, true],
            rounded: false,
          },
        },
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

/** Ana's heading, as her canvas puts it in, and her bold on "By pi" as her field writes it. */
const heading = `s:${SEAT}:1:0`;
const headingHtml = '<h1 class="text-5xl">By picture</h1>';
const boldOps = (): ReadonlyArray<unknown> => {
  const laid = fileNow("home.html", { text: page(""), ids: idsOf(page(""), "c0") }, [
    {
      seat: SEAT,
      clock: 1,
      file: "home.html",
      ops: [{ op: "insert", id: heading, html: headingHtml, parent: "body", after: null }],
    } as OpStep,
  ]).file!;
  const tree = readScreen(laid.text);
  const node = [...tree.nodes.values()].find((one) => one.tag === "h1")!.id;
  const out = markWords({
    tree,
    runs: runsOf(laid.text, tree, node),
    from: 0,
    to: 5,
    mark: { toggle: "bold" },
    base: {},
    theme: null,
  })!;
  const ops = editOps(
    laid,
    { kind: "words", node, runs: out.runs, made: out.made },
    { seat: SEAT, clock: 2 },
    () => null,
  );
  if (!Array.isArray(ops)) throw new Error("her bold found its ids apart");
  return ops;
};
const bold = `s:${SEAT}:2:0`;
/** Ben's typing as his field writes the heading's words: in her bold, or after it in the line. */
const typed = (inside: boolean) => [
  {
    op: "runs",
    id: heading,
    from: [{ node: bold, runs: ["By pi"] }, "cture"],
    to: inside
      ? [{ node: bold, runs: ["By pi bent1"] }, "cture"]
      : [{ node: bold, runs: ["By pi"] }, "cture bent1"],
  },
];

/**
 * Ana bolds "By pi" and undoes it, Ben typing " bent1" in the heading before her undo (in her
 * bold, or after it in the line), heard here before her undo: what she is told of her undo, and
 * the heading as it stands.
 */
const turned = (inside: boolean) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { step, sinceOf, text } = yield* room;
      yield* step("Ana", 1, [
        { op: "insert", id: heading, html: headingHtml, parent: "body", after: null },
      ]);
      yield* step("Ana", 2, boldOps());
      yield* step("Ben", 3, typed(inside));
      yield* step("Ana", 4, [{ op: "undo", of: { seat: SEAT, clock: 2 } }]);
      yield* Effect.sleep("1000 millis");
      return {
        since: sinceOf().map(({ who, of, label, tag }) =>
          of === "words" ? `${who.join()}: the words of ${tag ?? ""}` : `${who.join()}: ${label}`,
        ),
        words: /<h1[^>]*>(.*)<\/h1>/u.exec(text())?.[1]?.replace(/ data-[a-z-]+="[^"]*"/gu, ""),
      };
    }),
  );

// witness: packages/shared/src/design/ops.ts |     return same ? op.id : undefined; →     return undefined;
it.live(
  "DG-UNDOLINE: Ana's undo of her bold, kept by Ben's typing: his typing in her bold names her bold, his typing beside it in the line names the heading's words, never her bold; breaks: Ana reads that Ben changed “By pi”, her bold, which he never touched",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* Effect.all([turned(true), turned(false)]), [
        { since: ["Ben: By pi bent1"], words: "<strong>By pi bent1</strong>cture" },
        { since: ["Ben: the words of h1"], words: "<strong>By pi</strong>cture bent1" },
      ]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

/**
 * Ana draws a box; Mira, a Mate whose save this Mate never read, deletes it over the link: whom
 * Ana's canvas is told it was, with HQ naming the project's Mates (`peers`) or not.
 */
const deletedByMira = (peers?: Effect.Effect<ReadonlyMap<string, string>>) =>
  Effect.gen(function* () {
    const { designs, link, ws } = yield* mateWith(peers);
    const first = yield* designs.write(
      {
        path: PATH,
        edits: [
          {
            file: "design.json",
            base: null,
            text: `${JSON.stringify({ name: "Kettle", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
          },
          { file: "home.html", base: null, text: page("") },
        ],
      } as never,
      ANA as never,
    );
    const whose: Array<string> = [];
    yield* Effect.forkScoped(
      Stream.runForEach(designs.subscribe(PATH), (event) =>
        Effect.sync(() => {
          if (event._tag === "changed")
            for (const clash of event.clashes ?? [])
              for (const one of clash.who) if (one.kind === "mate") whose.push(one.name);
        }),
      ),
    );
    yield* Effect.sleep("2500 millis");
    const base =
      first._tag === "written"
        ? (first.files?.find((file) => file.file === "home.html")?.revision ?? null)
        : null;
    const act = {
      seat: SEAT,
      clock: 1,
      ops: [{ op: "insert", id: `s:${SEAT}:1:0`, html: BOX, parent: "body", after: null }],
    };
    yield* designs.write(
      {
        path: PATH,
        edits: [{ file: "home.html", base, text: page(`${BOX}\n`), steps: [act] }],
      } as never,
      ANA as never,
    );
    yield* Effect.sleep("1500 millis");
    const left = page("");
    yield* link.heard({
      type: "design-change",
      mate: "id-Mira",
      run: "run-1",
      design: "kettle",
      seq: 1,
      files: [
        {
          path: "home.html",
          content: left,
          blob: contentId(new TextEncoder().encode(left)),
          ops: [
            {
              seat: "id-Mira",
              clock: 5,
              ops: [
                {
                  op: "delete",
                  id: `s:${SEAT}:1:0`,
                  was: BOX,
                  ids: [`s:${SEAT}:1:0`],
                  parent: "body",
                  after: null,
                },
              ],
            },
          ],
        },
      ],
    } as never);
    yield* Effect.sleep("2000 millis");
    const fs = yield* FileSystem.FileSystem;
    const gone = !(yield* fs.readFileString(`${ws}/${PATH}/home.html`)).includes("k1");
    return { told: [...new Set(whose)], gone };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |       yield* namedByHq(change.mate); →       yield* Effect.void;
it.live(
  "DG-MATENAMEDBYHQ: Ana's box deleted by Mira, a Mate whose save this Mate never read: her canvas is told it was Mira, by the name HQ gives the project's Mates; where HQ names nobody, another Mate; where HQ is slow or away nothing waits for it, the box goes and she is told it was another Mate; breaks: the first act of a Mate new to the design is told as Another Mate's, just when she most wants to know who",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        [
          yield* deletedByMira(Effect.succeed(new Map([["id-Mira", "Mira"]]))),
          yield* deletedByMira(),
          // HQ slow or away: nothing waits for it, the change is taken and told without the name.
          yield* deletedByMira(Effect.never),
        ],
        [
          { told: ["Mira"], gone: true },
          { told: ["Another Mate"], gone: true },
          { told: ["Another Mate"], gone: true },
        ],
      );
    }).pipe(Effect.provide(layer)),
  60_000,
);
