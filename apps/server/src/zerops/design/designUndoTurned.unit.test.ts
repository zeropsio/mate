import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { runsOf } from "@t3tools/shared/design/edit";
import { editOps } from "@t3tools/shared/design/editOps";
import { fileNow, idsOf, type OpStep } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";
import type { WordRun } from "@t3tools/shared/design/model";
import { markWords } from "@t3tools/shared/design/wordMarks";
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

const NAME = "kettle";
const PATH = `app-designs/design/${NAME}`;
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const BEN = { kind: "person", id: "u-ben", name: "Ben" } as const;
const ANA_SEAT = "id-Juno.tab";
const BEN_SEAT = "id-Mira.tab";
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

/** Ana's heading, as her canvas puts it in, and her bold on "By pi" as her field writes it. */
const heading = `s:${ANA_SEAT}:1:0`;
const headingHtml = '<h1 class="text-5xl">By picture</h1>';
const bold = `s:${ANA_SEAT}:2:0`;
const boldOps = () => {
  const laid = fileNow("home.html", { text: page(""), ids: idsOf(page(""), "c0") }, [
    {
      seat: ANA_SEAT,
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
    { seat: ANA_SEAT, clock: 2 },
    () => null,
  );
  if (!Array.isArray(ops)) throw new Error("her bold found its ids apart");
  return ops;
};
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
 * Ana at Juno, Ben at Mira, over a bare repository that stands for HQ, which tells each Mate a
 * branch's move. The design is made at Juno and saved, its page empty; Mira reads it from HQ. Each
 * step goes in as its canvas writes it, on the page as its seat last had it.
 */
const pair = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const vcs = yield* VcsProcess.VcsProcess;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const git = (cwd: string, ...args: ReadonlyArray<string>) =>
    vcs.run({
      operation: "test",
      command: "git",
      args,
      cwd,
      env: { ...process.env, ...GIT_ENV },
    });
  yield* git(root, "init", "-q", "--bare", "-b", "main", "hq.git");
  yield* git(root, "init", "-q", "-b", "main", "seed");
  yield* fs.writeFileString(`${root}/seed/README.md`, "x\n");
  yield* git(`${root}/seed`, "add", ".");
  yield* git(`${root}/seed`, "commit", "-q", "-m", "first");
  yield* git(`${root}/seed`, "push", "-q", `${root}/hq.git`, "main");
  const links = new Map<string, Link.DesignLink["Service"]>();
  const mate = (name: string) =>
    Effect.gen(function* () {
      const ws = `${root}/${name}`;
      const link = Context.get(yield* Layer.build(Link.layer), Link.DesignLink);
      const disk = yield* makeDesignDisk;
      const project = yield* Project.make({
        home: `${ws}/app-designs`,
        state: `${ws}/state`,
        disk,
        link,
        agentDrew: () => Effect.void,
        mate: Effect.succeed({ kind: "mate", id: `id-${name}`, name } as const),
        hq: {
          changes: Effect.succeed({ drafts: [], landings: [] }),
          standing: () => Effect.succeed("working"),
          open: ({ branch }: { readonly branch: string }) =>
            Effect.succeed({ _tag: "opened", number: 8, branch, joined: true }),
          close: () => Effect.void,
          handOverAgain: () => Effect.succeed(true),
        },
        branchOf: () => Effect.succeed(null),
        personAsked: () => Effect.succeed(true),
        askOf: () => Effect.succeed({ by: "person" as const }),
        remote: () =>
          Effect.succeed({
            _tag: "remote",
            remote: { url: `${root}/hq.git`, env: {} },
          } as const),
      } as unknown as Parameters<typeof Project.make>[0]);
      const designs = yield* Designs.make({
        root: ws,
        disk,
        copies: Effect.succeed([]),
        settled: Stream.never,
        guide: Effect.succeed("x"),
        project: { home: "app-designs", designs: project, link },
      } as unknown as Parameters<typeof Designs.make>[0]);
      links.set(name, link);
      yield* project.ready;
      /** This Mate's own steps no save holds yet, and the others' it holds live. */
      const unsaved = Effect.map(
        fs.readFileString(`${ws}/state/design-records/${NAME}.json`),
        (text) => {
          const record = JSON.parse(text) as {
            readonly mine: ReadonlyArray<unknown>;
            readonly theirs: ReadonlyArray<unknown>;
          };
          return record.mine.length + record.theirs.length;
        },
      );
      /** The heading as this Mate's folder holds it, its ids aside. */
      const heading = Effect.map(fs.readFileString(`${ws}/${PATH}/home.html`), (text) =>
        /<h1[^>]*>(.*)<\/h1>/u.exec(text)?.[1]?.replace(/ data-[a-z-]+="[^"]*"/gu, ""),
      );
      return { designs, project, unsaved, heading };
    });
  const juno = yield* mate("Juno");
  const mira = yield* mate("Mira");
  // HQ: each branch that moves is told to both Mates.
  const heads = new Map<string, string>();
  yield* Effect.forkScoped(
    Effect.forever(
      Effect.gen(function* () {
        yield* Effect.sleep("300 millis");
        const { stdout } = yield* git(
          `${root}/hq.git`,
          "for-each-ref",
          "--format=%(refname:short) %(objectname)",
          "refs/heads",
        );
        for (const line of stdout.split("\n").filter(Boolean)) {
          const [branch, head] = line.split(" ") as [string, string];
          if (heads.get(branch) === head) continue;
          heads.set(branch, head);
          for (const link of links.values())
            yield* link.heard({ type: "designs-moved", branch, head } as never);
        }
      }),
    ),
  );
  /** The page as HQ holds it on the design's branch. */
  const atHq = Effect.map(
    git(`${root}/hq.git`, "show", `design/${NAME}:design/${NAME}/home.html`),
    ({ stdout }) => stdout,
  );
  const revisions = new Map<string, string | null>();
  /** Steps of one seat in one write: a Mate's pass takes them together. */
  const steps = (
    at: typeof juno,
    who: typeof ANA | typeof BEN,
    seat: string,
    list: ReadonlyArray<{ readonly clock: number; readonly ops: ReadonlyArray<unknown> }>,
  ) =>
    Effect.gen(function* () {
      const wrote = yield* at.designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "home.html",
              base: revisions.get(seat) ?? null,
              text: page(""),
              steps: list.map(({ clock, ops }) => ({ seat, clock, ops })),
            },
          ],
        } as never,
        who as never,
      );
      const home =
        wrote._tag === "written" ? wrote.files?.find((one) => one.file === "home.html") : undefined;
      revisions.set(seat, home?.revision ?? revisions.get(seat) ?? null);
      yield* Effect.sleep("300 millis");
    });
  const step = (
    at: typeof juno,
    who: typeof ANA | typeof BEN,
    seat: string,
    clock: number,
    ops: ReadonlyArray<unknown>,
  ) => steps(at, who, seat, [{ clock, ops }]);
  const first = yield* juno.designs.write(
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
  revisions.set(
    ANA_SEAT,
    first._tag === "written"
      ? (first.files?.find((one) => one.file === "home.html")?.revision ?? null)
      : null,
  );
  yield* Effect.sleep("2500 millis");
  return { juno, mira, step, steps, atHq };
});

/**
 * Ana bolds "By pi" and undoes it, both saved; Ben's typing, made on her bold before her undo,
 * comes after it, and his Mate saves it. What Ana is told, and her heading.
 */
const late = (inside: boolean) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { juno, mira, step } = yield* pair;
      const since: Array<string> = [];
      yield* Effect.forkScoped(
        Stream.runForEach(juno.designs.subscribe(PATH), (event) =>
          Effect.sync(() => {
            const one = event as unknown as {
              clashes?: ReadonlyArray<{
                kind: string;
                label: string;
                of?: string;
                tag?: string;
                who: ReadonlyArray<{ name: string }>;
                lost: ReadonlyArray<{ name: string }>;
              }>;
            };
            for (const clash of one.clashes ?? [])
              if (clash.kind === "since" && clash.lost.some(({ name }) => name === "Ana"))
                since.push(
                  clash.of === "words"
                    ? `${clash.who.map(({ name }) => name).join()}: the words of ${clash.tag ?? ""}`
                    : `${clash.who.map(({ name }) => name).join()}: ${clash.label}`,
                );
          }),
        ),
      );
      yield* step(juno, ANA, ANA_SEAT, 1, [
        { op: "insert", id: heading, html: headingHtml, parent: "body", after: null },
      ]);
      yield* step(juno, ANA, ANA_SEAT, 2, boldOps());
      yield* step(juno, ANA, ANA_SEAT, 4, [{ op: "undo", of: { seat: ANA_SEAT, clock: 2 } }]);
      yield* juno.project.saveNow(NAME);
      // Ben at Mira: his typing on her bold, made before her undo, saved by his Mate.
      yield* Effect.sleep("1500 millis");
      yield* step(mira, BEN, BEN_SEAT, 3, typed(inside));
      yield* mira.project.saveNow(NAME);
      // Juno hears HQ move and reads his save; nobody draws meanwhile.
      yield* Effect.sleep("4000 millis");
      return { since, words: yield* juno.heading };
    }),
  );

// witness: apps/server/src/zerops/design/designSteps.ts |         lost.kept === undefined || → true ||
it.live(
  "DG-UNDOTURNED: Ana bolds a word of her heading and undoes it, both saved; Ben's typing in her bold or beside it, made before her undo, comes after it, and his Mate saves it: Ana's Mate reads his save, his letters stand in her bold, and she is told once that Ben changed it after her, of her bold or of the heading's words; breaks: her bold comes back round his letters, and nobody is told",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* Effect.all([late(true), late(false)]), [
        { since: ["Ben: By pi bent1"], words: "<strong>By pi bent1</strong>cture" },
        { since: ["Ben: the words of h1"], words: "<strong>By pi</strong>cture bent1" },
      ]);
    }).pipe(Effect.provide(layer)),
  120_000,
);

const START = { text: page(""), ids: idsOf(page(""), "c0") };
const swapHtml = '<h1 class="text-5xl">Plants to swap near you</h1>';
const swapStep: OpStep = {
  seat: ANA_SEAT,
  clock: 1,
  file: "home.html",
  ops: [{ op: "insert", id: heading, html: swapHtml, parent: "body", after: null }],
};
/** The heading's words as a seat's canvas reads them on the page `steps` lay. */
const wordsOn = (steps: ReadonlyArray<OpStep>) => {
  const laid = fileNow("home.html", START, steps).file!;
  const tree = readScreen(laid.text);
  const node = [...tree.nodes.values()].find((one) => one.tag === "h1")!.id;
  return { laid, tree, node, runs: runsOf(laid.text, tree, node) };
};
const opsOf = (
  { laid, node }: ReturnType<typeof wordsOn>,
  edit: { readonly runs: ReadonlyArray<WordRun>; readonly made?: Readonly<Record<string, string>> },
  seat: string,
  clock: number,
) => {
  const ops = editOps(laid, { kind: "words", node, ...edit }, { seat, clock }, () => null);
  if (!Array.isArray(ops)) throw new Error("the words found their ids apart");
  return ops;
};
/** Ana's bold on letters [from, to) of the heading, as her field writes it. */
const boldOn = (steps: ReadonlyArray<OpStep>, clock: number, from: number, to: number) => {
  const on = wordsOn(steps);
  const out = markWords({
    tree: on.tree,
    runs: on.runs,
    from,
    to,
    mark: { toggle: "bold" },
    base: {},
    theme: null,
  })!;
  return opsOf(on, { runs: out.runs, made: out.made }, ANA_SEAT, clock);
};
/** Ben's " fern" typed at the end of the bold that holds `word`, as his field writes it. */
const fernIn = (steps: ReadonlyArray<OpStep>, clock: number, word: string) => {
  const on = wordsOn(steps);
  const grow = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
    runs.map((run) =>
      typeof run === "string" || "break" in run
        ? run
        : run.runs.length === 1 && run.runs[0] === word
          ? { ...run, runs: [`${word} fern`] }
          : { ...run, runs: grow(run.runs) },
    );
  return opsOf(on, { runs: grow(on.runs) }, BEN_SEAT, clock);
};
const ferns = (text: string | undefined) => (text ?? "").split("fern").length - 1;

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |       if (ready.length === 0) { →       if (ready.length === 0 || touched.length === 0) {
it.live(
  "DG-WORDENDS: Ana bolds a word of her heading at Juno, Ben types in her bold at Mira, and she undoes her bold, her bold and its undo taken by one pass: his word is saved and stands in her bold at both Mates and at HQ, and neither Mate holds a step unsaved, so no let-go has anything to take; the same acts again on another word give one word more at both, never two; breaks: her bold and its undo change no byte and are never saved, his typing waits on them, and his word vanishes at both once they let each other's steps go",
  () =>
    Effect.gen(function* () {
      const { juno, mira, step, steps, atHq } = yield* pair;
      const known: Array<OpStep> = [swapStep];
      yield* step(juno, ANA, ANA_SEAT, 1, swapStep.ops);
      yield* juno.project.saveNow(NAME);
      yield* Effect.sleep("1500 millis");
      const play = (clock: number, from: number, to: number, word: string) =>
        Effect.gen(function* () {
          const bold = boldOn(known, clock, from, to);
          const at = (seat: string, n: number, ops: OpStep["ops"]): OpStep => ({
            seat,
            clock: n,
            file: "home.html",
            ops,
          });
          const typed = fernIn([...known, at(ANA_SEAT, clock, bold)], clock + 1, word);
          const back: OpStep["ops"] = [{ op: "undo", of: { seat: ANA_SEAT, clock } }];
          // Her bold and its undo reach Juno in one write; his typing, made between them, Mira.
          yield* steps(juno, ANA, ANA_SEAT, [
            { clock, ops: bold },
            { clock: clock + 2, ops: back },
          ]);
          yield* step(mira, BEN, BEN_SEAT, clock + 1, typed);
          yield* juno.project.saveNow(NAME);
          yield* Effect.sleep("1500 millis");
          yield* mira.project.saveNow(NAME);
          yield* Effect.sleep("1500 millis");
          yield* juno.project.saveNow(NAME);
          known.push(
            at(ANA_SEAT, clock, bold),
            at(BEN_SEAT, clock + 1, typed),
            at(ANA_SEAT, clock + 2, back),
          );
          return [
            ferns(yield* juno.heading),
            ferns(yield* mira.heading),
            ferns(yield* atHq),
            yield* juno.unsaved,
            yield* mira.unsaved,
          ];
        });
      assert.deepStrictEqual(
        [yield* play(2, 20, 23, "you"), yield* play(5, 15, 19, "near")],
        [
          [1, 1, 1, 0, 0],
          [2, 2, 2, 0, 0],
        ],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  120_000,
);

// witness: apps/server/src/zerops/design/designGit.ts |         ...(limit === null ? ["--sparse"] : [`--max-count=${String(limit)}`]), →         ...(limit === null ? ["--sparse"] : ["--sparse", `--max-count=${String(limit)}`]),
it.live(
  "DG-PAIRENDS: A bold and its undo taken by one pass are saved though together they change no byte: the Mate holds no step of its own unsaved, and HQ's page and the design's history are as they were before them; breaks: the two stay unsaved here for good while every other Mate lets them go, or the history shows a save that changed nothing",
  () =>
    Effect.gen(function* () {
      const { juno, step, steps, atHq } = yield* pair;
      yield* step(juno, ANA, ANA_SEAT, 1, swapStep.ops);
      yield* juno.project.saveNow(NAME);
      const before = [yield* juno.designs.history(PATH), yield* atHq];
      yield* steps(juno, ANA, ANA_SEAT, [
        { clock: 2, ops: boldOn([swapStep], 2, 20, 23) },
        { clock: 3, ops: [{ op: "undo", of: { seat: ANA_SEAT, clock: 2 } }] },
      ]);
      yield* juno.project.saveNow(NAME);
      assert.deepStrictEqual(
        [yield* juno.unsaved, yield* juno.designs.history(PATH), yield* atHq],
        [0, ...before],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);
