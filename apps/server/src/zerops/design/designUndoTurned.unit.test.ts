import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { runsOf } from "@t3tools/shared/design/edit";
import { editOps } from "@t3tools/shared/design/editOps";
import { fileNow, idsOf, type OpStep } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";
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
 * branch's move: Ana bolds "By pi" and undoes it, both saved; Ben's typing, made on her bold
 * before her undo, comes after it, and his Mate saves it. What Ana is told, and her heading.
 */
const late = (inside: boolean) =>
  Effect.scoped(
    Effect.gen(function* () {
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
          return { designs, project };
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
      const since: Array<string> = [];
      const revisions = new Map<string, string | null>();
      const watch = (at: typeof juno, who: string) =>
        Effect.forkScoped(
          Stream.runForEach(at.designs.subscribe(PATH), (event) =>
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
                if (clash.kind === "since" && clash.lost.some(({ name }) => name === who))
                  since.push(
                    clash.of === "words"
                      ? `${clash.who.map(({ name }) => name).join()}: the words of ${clash.tag ?? ""}`
                      : `${clash.who.map(({ name }) => name).join()}: ${clash.label}`,
                  );
            }),
          ),
        );
      const step = (
        at: typeof juno,
        who: typeof ANA | typeof BEN,
        seat: string,
        clock: number,
        ops: ReadonlyArray<unknown>,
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
                  steps: [{ seat, clock, ops }],
                },
              ],
            } as never,
            who as never,
          );
          const home =
            wrote._tag === "written"
              ? wrote.files?.find((one) => one.file === "home.html")
              : undefined;
          revisions.set(seat, home?.revision ?? revisions.get(seat) ?? null);
          yield* Effect.sleep("300 millis");
        });
      // The design, made at Juno and saved: Mira reads it from HQ.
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
      yield* watch(juno, "Ana");
      yield* Effect.sleep("2500 millis");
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
      // The page at Ana's Mate, as its folder holds it.
      const now = yield* fs.readFileString(`${root}/Juno/${PATH}/home.html`);
      return {
        since,
        words: /<h1[^>]*>(.*)<\/h1>/u.exec(now)?.[1]?.replace(/ data-[a-z-]+="[^"]*"/gu, ""),
      };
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
