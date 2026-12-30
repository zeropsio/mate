import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Stream from "effect/Stream";
import type { DesignClash, Principal } from "@t3tools/contracts";
import { fileNow, type OpStep } from "@t3tools/shared/design/ops";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import { DesignCopies, layer as copiesLayer } from "../../spi/designCopies.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const GIT_ENV = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
};

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

/**
 * Juno, a Mate whose project's repository is a bare one beside it: its designs and Ana's canvas of
 * Shop, its pages Ana's and saved.
 */
const juno = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const vcs = yield* VcsProcess.VcsProcess;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const git = (cwd: string, ...args: ReadonlyArray<string>) =>
    vcs.run({ operation: "test", command: "git", args, cwd, env: { ...process.env, ...GIT_ENV } });
  yield* git(root, "init", "-q", "--bare", "-b", "main", "hq.git");
  yield* git(root, "init", "-q", "-b", "main", "seed");
  yield* fs.writeFileString(`${root}/seed/README.md`, "x\n");
  yield* git(`${root}/seed`, "add", ".");
  yield* git(`${root}/seed`, "commit", "-q", "-m", "first");
  yield* git(`${root}/seed`, "push", "-q", `${root}/hq.git`, "main");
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
      standing: () => Effect.succeed("working"),
      open: ({ branch }: { readonly branch: string }) =>
        Effect.succeed({ _tag: "opened", number: 8, branch, joined: true }),
      close: () => Effect.void,
      handOverAgain: () => Effect.succeed(true),
    },
    branchOf: () => Effect.succeed(null),
    askOf: () => Effect.succeed({ by: "person" as const }),
    remote: () =>
      Effect.succeed({ _tag: "remote", remote: { url: `${root}/hq.git`, env: {} } } as const),
  } as unknown as Parameters<typeof Project.make>[0]);
  const copies = Context.get(yield* Layer.build(copiesLayer), DesignCopies);
  const designs = yield* Designs.make({
    root: ws,
    disk,
    copies: Effect.succeed([]),
    settled: Stream.never,
    guide: Effect.succeed("x"),
    drawing: Stream.never,
    project: { home: "app-designs", designs: project, link },
  } as unknown as Parameters<typeof Designs.make>[0]).pipe(
    Effect.provideService(DesignCopies, copies),
  );
  yield* project.ready;
  // What Ana's canvas is told of what did not stand of hers.
  const clashes: Array<DesignClash> = [];
  // Each page as her canvas was last shown it.
  const shown = new Map<
    string,
    { readonly text: string; readonly revision: string; readonly ids: ReadonlyArray<string> }
  >();
  const heard: Array<() => void> = [];
  yield* Effect.forkScoped(
    Stream.runForEach(designs.subscribe(PATH), (event) =>
      Effect.sync(() => {
        for (const file of (event as { readonly files?: ReadonlyArray<never> }).files ?? []) {
          const one = file as {
            readonly file: string;
            readonly text?: string;
            readonly revision: string;
            readonly ids?: ReadonlyArray<string>;
          };
          if (one.text !== undefined)
            shown.set(one.file, { text: one.text, revision: one.revision, ids: one.ids ?? [] });
        }
        if (event._tag !== "changed" || event.clashes === undefined) return;
        clashes.push(...event.clashes);
        for (const done of heard.splice(0)) done();
      }),
    ),
  );
  /** Until Ana's canvas was told of `file`. */
  const toldOf = (file: string) =>
    Effect.callback<void>((resume) => {
      const look = () => {
        if (clashes.some((one) => one.file === file)) resume(Effect.void);
        else heard.push(look);
      };
      look();
    });
  /** A conversation's words, by whom; its copies are made before them. */
  const words = (conversation: string, text: string, whose: Principal | undefined) =>
    Effect.flatMap(copies.answer, (answer) =>
      answer!
        .beforeWords(conversation, text, false, whose)
        .pipe(Effect.flatMap(({ text, said }) => Effect.as(said, text))),
    );
  /** A conversation's agent writes `file` whole in its copy, then its turn ends. */
  const writes = (conversation: string, files: Readonly<Record<string, string>>) =>
    Effect.gen(function* () {
      const copy = `${ws}/app-designs/.drawing/${conversation}/design/shop`;
      for (const [file, text] of Object.entries(files))
        yield* fs.writeFileString(`${copy}/${file}`, text);
      yield* project.turnEnded(conversation);
    });
  yield* designs.write(
    {
      path: PATH,
      edits: [
        { file: "design.json", base: null, text: manifest(["p0.html", "q0.html", "r0.html"]) },
        { file: "p0.html", base: null, text: page('<div class="box">Her box</div>\n') },
        { file: "q0.html", base: null, text: page('<div class="card">Her card</div>\n') },
        { file: "r0.html", base: null, text: page('<p class="note">Her note</p>\n') },
      ],
    } as never,
    ANA as never,
  );
  let last: string | null = null;
  /** Until Shop is saved again: a page saved is no page of one conversation's alone. */
  const saved = designs.list.pipe(
    Stream.filterMap(({ designs: all }) => {
      const at = all.find(({ path }) => path === PATH)?.saved;
      return at?._tag === "saved" && at.at !== null && at.at !== last
        ? Result.succeed(at.at)
        : Result.failVoid;
    }),
    Stream.runHead,
    Effect.map((at) => {
      last = Option.getOrNull(at);
    }),
  );
  yield* saved;
  return { words, writes, toldOf, saved, clashes, ws, designs, shown };
});

const PATH = "app-designs/design/shop";
const manifest = (screens: ReadonlyArray<string>) =>
  `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens }] })}\n`;
const AS_ANA = { kind: "person", subject: "zerops-user:u-ana" } as const;
const AS_BEN = { kind: "person", subject: "zerops-user:u-ben" } as const;

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                     askersOf(turnWhose.get(copy) ?? []), →                     [],
it.live(
  "DG-ANEWTOLD: Ana's saved pages written whole by Juno's agents that never read them: the one she asked for is told to nobody, the one Ben asked for and the one whose asker is not known (a turn begun before a start) are told to her as written anew by Juno, and the conversation whose own page another wrote over, every element left standing, is told at its next words that it was changed; breaks: Ana's page is replaced by an agent and she is never told, or she is told of the page she asked for",
  () =>
    Effect.gen(function* () {
      const mate = yield* juno;
      yield* mate.words("c1", "Add a cart page to app-designs/design/shop", AS_ANA);
      yield* mate.writes("c1", {
        "p1.html": page("<h1>Cart one</h1>\n"),
        "design.json": manifest(["p0.html", "q0.html", "r0.html", "p1.html"]),
      });
      yield* mate.saved;
      yield* mate.words("c2", "Redo app-designs/design/shop p0", AS_ANA);
      yield* mate.writes("c2", { "p0.html": page("<h1>Box two</h1>\n") });
      yield* mate.words("c3", "Redo app-designs/design/shop q0", AS_BEN);
      yield* mate.writes("c3", { "q0.html": page("<h1>Card two</h1>\n") });
      yield* mate.words("c4", "Redo app-designs/design/shop r0 and p1", undefined);
      yield* mate.writes("c4", {
        "r0.html": page("<h1>Note two</h1>\n"),
        "p1.html": page("<h1>Cart two</h1>\n"),
      });
      yield* mate.toldOf("r0.html");
      const next = yield* mate.words("c1", "Go on with app-designs/design/shop", AS_ANA);
      assert.deepStrictEqual(
        [
          mate.clashes.map(({ file, kind, anew, who, lost }) => [
            file,
            kind,
            anew,
            who.map(({ name }) => name),
            lost.map(({ name }) => name),
          ]),
          next.includes("Another conversation of yours changed p1.html since you wrote it."),
        ],
        [
          [
            ["q0.html", "gone", true, ["Juno"], ["Ana"]],
            ["r0.html", "gone", true, ["Juno"], ["Ana"]],
          ],
          true,
        ],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                   ...(whole →                   ...(true
it.live(
  "DG-ANEWCHANGED: Ana's saved card whose class Juno's agent changes in place for Ben, never having read the page, with every element left standing, is told to her as changed by Juno after her, never as her page written anew; breaks: she reads that her page was written anew and looks for it in History while it stands with one class changed",
  () =>
    Effect.gen(function* () {
      const mate = yield* juno;
      yield* mate.words("c3", "Make the card on app-designs/design/shop q0 red", AS_BEN);
      yield* mate.writes("c3", {
        "q0.html": page('<div class="card red">Her card</div>\n'),
      });
      yield* mate.toldOf("q0.html");
      assert.deepStrictEqual(
        mate.clashes.map(({ file, kind, anew, after, who, lost }) => [
          file,
          kind,
          anew,
          after,
          who.map(({ name }) => name),
          lost.map(({ name }) => name),
        ]),
        [["q0.html", "both", undefined, true, ["Juno"], ["Ana"]]],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/designRecord.ts |     ? !/<body[\s>]/iu.test(text) →     ? false
it.live(
  "DG-EMPTYMAKE: A new page an agent's write leaves empty (its file opened, its text still to come) is no page: its turn ends with the empty file still in its copy and none in the design, and the text it writes next is the page's make, its elements its own; breaks: the empty file is made a page, the text after it goes in as changes that fold to a page with nothing in it, and the agent's words stand nowhere",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const copy = `${mate.ws}/app-designs/.drawing/c1/design/shop/n1.html`;
      const design = `${mate.ws}/app-designs/design/shop/n1.html`;
      yield* mate.words("c1", "Add a page to app-designs/design/shop", AS_ANA);
      yield* mate.writes("c1", { "n1.html": "" });
      const underway = [yield* fs.readFileString(copy), yield* fs.exists(design)];
      yield* mate.words("c1", "Go on with app-designs/design/shop", AS_ANA);
      yield* mate.writes("c1", {
        "n1.html": page("<h1>New one</h1>\n<p>Its body</p>\n"),
        "design.json": manifest(["p0.html", "q0.html", "r0.html", "n1.html"]),
      });
      const record = JSON.parse(
        yield* fs.readFileString(`${mate.ws}/state/design-records/shop.json`),
      ) as { readonly mine: ReadonlyArray<{ readonly step: OpStep }> };
      const steps = record.mine.flatMap(({ step }) => (step.file === "n1.html" ? [step] : []));
      const folded = fileNow("n1.html", null, steps).file;
      assert.deepStrictEqual(
        [
          underway,
          steps.map(({ ops }) => ops.map(({ op }) => op)),
          folded?.text.includes("<p>Its body</p>"),
          folded?.ids.size,
        ],
        [["", false], [["make"]], true, 2],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |     stepWhole(step) →     true
it.live(
  "DG-STEPREFUSED: A step of Ana's that cannot be kept (an op that names no thing) is refused where it enters, her write answering that it was not taken, and her next step in the same write is taken and saved as ever; breaks: one bad step goes into the record, every later write of the design fails to be kept, and her Mate saves nothing more",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const p0 = mate.shown.get("p0.html")!;
      const seat = "id-Juno.tab";
      const answer = yield* Effect.exit(
        mate.designs.write(
          {
            path: PATH,
            edits: [
              {
                file: "p0.html",
                base: p0.revision,
                text: p0.text.replace("Her box", "Box two"),
                steps: [
                  { seat, clock: 1, ops: [{ op: "text", to: "Box one", from: "Her box" }] },
                  {
                    seat,
                    clock: 2,
                    ops: [{ op: "text", id: p0.ids[0], to: "Box two", from: "Her box" }],
                  },
                ],
              },
            ],
          } as never,
          ANA as never,
        ),
      );
      assert.deepStrictEqual(
        Exit.isSuccess(answer) && answer.value._tag === "written"
          ? answer.value.took.map(({ clock }) => clock)
          : "not kept",
        [2],
      );
      yield* mate.saved;
      const log = JSON.parse(
        yield* fs.readFileString(`${mate.ws}/state/design-records/shop+log.json`),
      ) as ReadonlyArray<{ readonly step: OpStep }>;
      assert.deepStrictEqual(
        [
          log.flatMap(({ step }) => (step.seat === seat ? [step.clock] : [])),
          (yield* fs.readFileString(`${mate.ws}/app-designs/design/shop/p0.html`)).includes(
            "Box two",
          ),
        ],
        [[2], true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/designRecord.ts |   designFileKind(file) !== "part" →   file !== "part"
it.live(
  "DG-NEWPART: An agent draws a component as its guide says, one template and no body, and a page that uses it: both come into the design at its turn's end; breaks: the page stands with “No component” in place of each block the agent drew once, and nobody is told",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const part = '<template name="Day pass">\n  <p class="font-bold">{name}</p>\n</template>\n';
      yield* mate.words("c1", "Add the passes to app-designs/design/shop", AS_ANA);
      yield* fs.makeDirectory(`${mate.ws}/app-designs/.drawing/c1/design/shop/parts`, {
        recursive: true,
      });
      yield* mate.writes("c1", {
        "parts/day-pass.html": part,
        "n1.html": page('<x-day-pass name="Week pass"></x-day-pass>\n'),
        "design.json": manifest(["p0.html", "q0.html", "r0.html", "n1.html"]),
      });
      const design = `${mate.ws}/app-designs/design/shop`;
      assert.deepStrictEqual(
        [
          yield* fs.exists(`${design}/n1.html`),
          yield* fs
            .readFileString(`${design}/parts/day-pass.html`)
            .pipe(Effect.orElseSucceed(() => "no component")),
        ],
        [true, part],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);
