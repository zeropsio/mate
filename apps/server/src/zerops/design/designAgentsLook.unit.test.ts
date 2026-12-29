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

/** Two Mates of a project over a bare repository that stands for HQ, with HQ's say of branch moves. */
const project = Effect.gen(function* () {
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
  /** What each Mate last said it has open: HQ tells a branch's move only to a Mate with one. */
  const open = new Map<string, ReadonlyArray<string>>();
  const links = new Map<string, Link.DesignLink["Service"]>();
  const mate = (name: string) =>
    Effect.gen(function* () {
      const ws = `${root}/${name}`;
      const link = Context.get(yield* Layer.build(Link.layer), Link.DesignLink);
      const disk = yield* makeDesignDisk;
      const designsOf = yield* Project.make({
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
        project: { home: "app-designs", designs: designsOf, link },
      } as unknown as Parameters<typeof Designs.make>[0]).pipe(
        Effect.provideService(DesignCopies, copies),
      );
      links.set(name, link);
      yield* Effect.forkScoped(
        link.relay((frame) =>
          Effect.sync(() => {
            if (frame.type === "designs-open") open.set(name, frame.designs);
          }),
        )({ writes: true, moves: true, hands: false }),
      );
      yield* designsOf.ready;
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
      return { designs, say, ws };
    });
  // HQ: each branch that moves is told to every Mate that has a design or the list open.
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
          for (const [name, link] of links)
            if ((open.get(name) ?? []).length > 0)
              yield* link.heard({ type: "designs-moved", branch, head } as never);
        }
      }),
    ),
  );
  return { mate };
});

/** A new design Ana makes at her Mate, where her window is open on its list. */
const made = (mate: { readonly designs: Designs.Designs["Service"] }, name: string) =>
  mate.designs.write(
    {
      path: `app-designs/design/${name}`,
      edits: [
        {
          file: "design.json",
          base: null,
          text: `${JSON.stringify({ name, pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
        },
        { file: "home.html", base: null, text: page(`<h1>${name}</h1>\n`) },
      ],
    } as never,
    ANA as never,
  );

// witness: apps/server/src/zerops/design/Designs.ts |                 turnHolds(one.conversation), →                 Effect.void,
it.live(
  "DG-AGENTSLOOK: At Juno, where Ana's window is open, she makes Dawn; at Mira, where no window is open, an agent's turn begins: Dawn is in Mira's folder within seconds, and Dusk, which Ana makes while the turn works, too; breaks: an agent another Mate asked to draw in a new design looks for it for minutes and never finds it, until a person opens a window at its Mate",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { mate } = yield* project;
      const juno = yield* mate("Juno");
      const mira = yield* mate("Mira");
      yield* Effect.forkScoped(Stream.runDrain(juno.designs.list));
      yield* Effect.sleep("3 seconds");
      yield* made(juno, "dawn");
      yield* Effect.sleep("4 seconds");
      yield* mira.say({ type: "turn.started", threadId: "c1" });
      const arrived = (name: string) =>
        Effect.gen(function* () {
          for (let waited = 0; waited < 8000; waited += 250) {
            if (yield* fs.exists(`${mira.ws}/app-designs/design/${name}/home.html`)) return true;
            yield* Effect.sleep("250 millis");
          }
          return false;
        });
      const dawn = yield* arrived("dawn");
      yield* made(juno, "dusk");
      const dusk = yield* arrived("dusk");
      assert.deepStrictEqual([dawn, dusk], [true, true]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);
