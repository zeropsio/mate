import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { diffOps } from "@t3tools/shared/design/ops";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import { DesignCopies, layer as copiesLayer } from "../../spi/designCopies.ts";
import { enrichedEvent } from "../../spi/enrich.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

const PATH = "app-designs/design/shop";
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const h1 = (words: string) => `<h1 class="absolute left-[40px] top-[40px]">${words}</h1>\n`;
const MORE = '<p class="absolute left-[40px] top-[500px]">More</p>\n';
/** Juno, a Mate of a project whose HQ does not answer: its designs, its agent's events, Ana's canvas. */
const juno = Effect.gen(function* () {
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
    askOf: () => Effect.succeed({ by: "person" as const }),
    remote: () =>
      Effect.succeed({ _tag: "remote", remote: { url: `${root}/hq.git`, env: {} } } as const),
  } as unknown as Parameters<typeof Project.make>[0]);
  const calls = yield* Queue.unbounded<Designs.AgentCall>();
  const copies = Context.get(yield* Layer.build(copiesLayer), DesignCopies);
  const designs = yield* Designs.make({
    root: ws,
    disk,
    copies: Effect.succeed([]),
    settled: Stream.never,
    guide: Effect.succeed("x"),
    drawing: Stream.fromQueue(calls),
    project: { home: "app-designs", designs: project, link },
  } as unknown as Parameters<typeof Designs.make>[0]).pipe(
    Effect.provideService(DesignCopies, copies),
  );
  const callOf = Designs.agentCall((thread) => thread);
  /** A provider's event as Claude's adapter shapes it, a thread being its conversation. */
  const say = (event: Record<string, unknown>) =>
    Effect.forEach(
      callOf(
        enrichedEvent({
          provider: "claudeAgent",
          createdAt: "2026-12-28T00:00:00Z",
          ...event,
        } as never).event,
      ),
      (one) => Queue.offer(calls, one),
      { discard: true },
    );
  const call = (
    thread: string,
    id: string,
    tool: string,
    itemType: string,
    input: unknown,
    done: boolean,
  ) =>
    say({
      type: done ? "item.completed" : "item.started",
      threadId: thread,
      itemId: id,
      payload: {
        itemType,
        status: done ? "completed" : "inProgress",
        data: { toolName: tool, input },
      },
    });
  const words = (conversation: string, text: string) =>
    Effect.flatMap(copies.answer, (answer) =>
      answer!
        .beforeWords(conversation, text, false, undefined)
        .pipe(Effect.flatMap(({ text, said }) => Effect.as(said, text))),
    );
  const at = `${ws}/app-designs/design/shop/home.html`;
  // Ana's canvas: what it was told of the page, and her own act on it as a step.
  const told = new Map<string, { text: string; revision: string; ids: ReadonlyArray<string> }>();
  let clock = 0;
  yield* Effect.forkScoped(
    designs.subscribe(PATH).pipe(
      Stream.runForEach((event) =>
        Effect.sync(() => {
          const one = event as unknown as {
            clock?: number;
            files?: ReadonlyArray<{
              file: string;
              text: string;
              revision: string;
              ids: ReadonlyArray<string>;
            }>;
          };
          clock = Math.max(clock, one.clock ?? 0);
          for (const file of one.files ?? []) told.set(file.file, file);
        }),
      ),
    ),
  );
  const act = (change: (text: string) => string) =>
    Effect.gen(function* () {
      const held = told.get("home.html")!;
      const stamp = { seat: "id-Juno.tab", clock: ++clock };
      const text = change(held.text);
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
        ANA as never,
      );
    });
  yield* project.ready;
  yield* designs.write(
    {
      path: PATH,
      edits: [
        {
          file: "design.json",
          base: null,
          text: `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
        },
        { file: "home.html", base: null, text: page(h1("Old")) },
      ],
    } as never,
    ANA as never,
  );
  yield* Effect.sleep("4 seconds");
  return { say, call, words, act, at };
});

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |             (was !== undefined || writer !== undefined || fromFold) && →             (was !== undefined || fromFold) &&
it.live(
  "DG-FOLDERWRITE: Ana's words name no design, so her conversation gets no copy; its agent's one script reads Shop's home page, waits, and writes it whole into the design's own folder with another headline, while Ana changes the headline on her canvas: her headline stands, as the script never saw it, and the script's new paragraph goes in; breaks: the script's write is taken as a hand's from outside and her headline is gone without a word",
  () =>
    Effect.gen(function* () {
      const mate = yield* juno;
      yield* mate.words("cA", "Make the home page of the Shop design longer");
      yield* mate.say({ type: "turn.started", threadId: "cA" });
      const input = { command: "python3 /tmp/longer.py" };
      yield* mate.call("cA", "i1", "Bash", "command_execution", input, false);
      const fs = yield* FileSystem.FileSystem;
      const read = yield* fs.readFileString(mate.at);
      yield* mate.act((text) => text.replace("Old", "New"));
      yield* Effect.sleep("500 millis");
      yield* fs.writeFileString(
        mate.at,
        read.replace("Old", "Longer").replace("</body>", `${MORE}</body>`),
      );
      yield* Effect.sleep("1 second");
      yield* mate.call("cA", "i1", "Bash", "command_execution", input, true);
      yield* Effect.sleep("3 seconds");
      const end = yield* fs.readFileString(mate.at);
      assert.deepStrictEqual(
        [/<h1[^>]*>([^<]*)/.exec(end)?.[1], end.includes(">More<")],
        ["New", true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                   standing, →                   null,
it.live(
  "DG-FOLDERINPLACE: A script of Ana's conversation, at work since before her line, reads Shop's home page as it stands now, her line in it, and writes it back in place with a line of its own, twice: her line stands once and the script's two lines go in; breaks: every write of the script puts her line in again as its own, and the page holds it three times",
  () =>
    Effect.gen(function* () {
      const mate = yield* juno;
      yield* mate.words("cA", "Add two lines to the home page of the Shop design");
      yield* mate.say({ type: "turn.started", threadId: "cA" });
      const input = { command: "python3 /tmp/lines.py" };
      yield* mate.call("cA", "i1", "Bash", "command_execution", input, false);
      yield* mate.act((text) =>
        text.replace("</body>", '<p class="absolute left-[40px] top-[300px]">Hers</p>\n</body>'),
      );
      yield* Effect.sleep("1 second");
      const fs = yield* FileSystem.FileSystem;
      for (const line of ["One", "Two"]) {
        const now = yield* fs.readFileString(mate.at);
        yield* fs.writeFileString(
          mate.at,
          now.replace(
            "</body>",
            `<p class="absolute left-[40px] top-[400px]">${line}</p>\n</body>`,
          ),
        );
        yield* Effect.sleep("1 second");
      }
      yield* mate.call("cA", "i1", "Bash", "command_execution", input, true);
      yield* Effect.sleep("3 seconds");
      const end = yield* fs.readFileString(mate.at);
      assert.deepStrictEqual(
        ["Hers", "One", "Two"].map((words) => end.split(`>${words}<`).length - 1),
        [1, 1, 1],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);
