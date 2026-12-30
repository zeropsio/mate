import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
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

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         atWork.get(conversation)?.named.add(name); →         atWork.get(conversation)?.named.add(name), drawnIn.set(name, conversation);
it.live(
  "DG-DRAFTOF: Conversation A draws Shop in its copy and conversation B, which works on a Draft with code, only tries an Edit in its own copy that fails: Shop is saved as a design of its own, with its own Merge, and B's Draft holds nothing of it; breaks: a call that only names the design, or fails, takes it into B's Draft, where it waits for B's code",
  () =>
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
      // HQ: a bare repository whose main holds one commit.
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
          changes: Effect.succeed({
            drafts: [
              {
                number: 7,
                title: "Checkout code",
                branch: "mate/checkout",
                head: null,
                updatedAt: "1",
              },
            ],
            landings: [],
          }),
          standing: () => Effect.succeed("working"),
          open: ({ branch }: { readonly branch: string }) =>
            Effect.succeed({ _tag: "opened", number: 8, branch, joined: true }),
          close: () => Effect.void,
          handOverAgain: () => Effect.succeed(true),
        },
        branchOf: (conversation: string) =>
          Effect.succeed(conversation === "cB" ? "mate/checkout" : null),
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
      const say = (event: Record<string, unknown>) =>
        Effect.forEach(
          callOf(
            enrichedEvent({
              provider: "claudeAgent",
              createdAt: "2026-12-29T00:00:00Z",
              ...event,
            } as never).event,
          ),
          (one) => Queue.offer(calls, one),
          { discard: true },
        );
      const call = (thread: string, id: string, input: unknown, status: string) =>
        Effect.gen(function* () {
          const payload = (state: string) => ({
            itemType: "file_change",
            status: state,
            data: { toolName: "Edit", input },
          });
          yield* say({
            type: "item.started",
            threadId: thread,
            itemId: id,
            payload: payload("inProgress"),
          });
          yield* Effect.sleep("100 millis");
          yield* say({
            type: "item.completed",
            threadId: thread,
            itemId: id,
            payload: payload(status),
          });
        });
      yield* project.ready;
      yield* Effect.forkScoped(Effect.andThen(project.looking, Effect.never));
      yield* designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "design.json",
              base: null,
              text: `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
            },
            { file: "home.html", base: null, text: page("<h1>Old</h1>\n") },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.sleep("8 seconds");
      const words = (conversation: string) =>
        Effect.flatMap(copies.answer, (answer) =>
          answer!
            .beforeWords(
              conversation,
              "Work on /var/www/app-designs/design/shop/ please",
              false,
              undefined,
            )
            .pipe(Effect.flatMap(({ text, said }) => Effect.as(said, text))),
        );
      yield* words("cA");
      yield* words("cB");
      const copyOf = (conversation: string) =>
        `${ws}/app-designs/.drawing/${conversation}/design/shop/home.html`;
      // A draws in its copy; B's Edit in its own copy fails.
      const drawn = (yield* fs.readFileString(copyOf("cA"))).replace(
        "</body>",
        "<p>More</p>\n</body>",
      );
      yield* fs.writeFileString(copyOf("cA"), drawn);
      yield* call(
        "cA",
        "a1",
        { file_path: copyOf("cA"), old_string: "</body>", new_string: "<p>More</p>\n</body>" },
        "completed",
      );
      yield* call(
        "cB",
        "b1",
        { file_path: copyOf("cB"), old_string: "zz", new_string: "y" },
        "failed",
      );
      yield* Effect.sleep("9 seconds");
      const saved = project.standing("shop");
      const inDraft = yield* git(
        `${root}/hq.git`,
        "ls-tree",
        "-r",
        "--name-only",
        "mate/checkout",
        "design/",
      ).pipe(
        Effect.map(({ stdout }) => stdout.trim()),
        Effect.orElseSucceed(() => ""),
      );
      assert.deepStrictEqual(
        [
          saved?._tag,
          saved?._tag === "saved"
            ? ((saved.place as { draft?: unknown } | undefined)?.draft ?? null)
            : null,
          inDraft,
        ],
        ["saved", null, ""],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);
