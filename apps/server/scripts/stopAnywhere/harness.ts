/**
 * The law of a stop, as a harness: a Mate stopped hard at a change it makes to the disk or to git
 * (before the change, after it with its answer lost, or a write cut in the middle), started again
 * on that disk, loses no text an agent or a person wrote and, after one quiet moment, leaves
 * nothing set aside. Played over whole sequences of the designs' copies and saves. The units play
 * one stop of each kind (`designStopAnywhere.unit.test.ts`); `stopAnywhere.ts` plays every stop by
 * hand before a release that touches the put-in, the start or the save.
 */
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as PlatformError from "effect/PlatformError";
import * as Stream from "effect/Stream";
import type { DesignError } from "@t3tools/contracts";

import { AssetSigningKey } from "../../src/assets/AssetSigningKey.ts";
import * as VcsProcess from "../../src/vcs/VcsProcess.ts";
import { makeDesignDisk } from "../../src/zerops/design/designDisk.ts";
import { revisionOf } from "../../src/zerops/design/designFiles.ts";
import * as Link from "../../src/zerops/design/designLink.ts";
import * as Designs from "../../src/zerops/design/Designs.ts";
import * as Project from "../../src/zerops/design/ProjectDesigns.ts";

const PATH = "app-designs/design/summit";
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const p = (top: number, words: string) =>
  `<p class="absolute left-[40px] top-[${String(top)}px]">${words}</p>\n`;
const GIT_ENV = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
};
const MANIFEST = `${JSON.stringify({ name: "Summit", pages: [{ name: "Main", screens: ["home.html", "about.html"] }] })}\n`;

/** How a stop meets the change it falls on. */
export type End = "before" | "after" | "half";
export interface Stop {
  /** The change it falls on: the k-th, or the first whose name `at` matches. */
  readonly k: number;
  readonly at?: RegExp;
  readonly end: End;
}
/** The changes a Mate made, in order, and the one it stopped at. */
export interface Log {
  readonly steps: Array<string>;
  stopped: string | null;
}

/** Git's commands that only read: every other one is a change. */
const READS = new Set([
  "cat-file",
  "rev-parse",
  "log",
  "show",
  "ls-tree",
  "diff",
  "status",
  "ls-files",
  "rev-list",
  "merge-base",
  "for-each-ref",
  "show-ref",
  "ls-remote",
  "version",
]);

/**
 * A disk, and a git, whose `stop.k`-th change stops the Mate: that change (or a part of it, or all
 * of it with its answer lost) and nothing after it happens.
 */
export const stopping = (
  real: FileSystem.FileSystem,
  git: VcsProcess.VcsProcess["Service"],
  stop: Stop | null,
  log: Log,
  root: string,
) => {
  let dead = false;
  let armed = false;
  const name = (what: string, at: string) => `${what} ${at.replace(root, "")}`;
  const change = <A, E>(
    what: string,
    at: string,
    run: Effect.Effect<A, E>,
    half?: Effect.Effect<unknown, E>,
  ): Effect.Effect<A, E> =>
    Effect.suspend(() => {
      if (dead) return Effect.die("stopped");
      if (!armed) return run;
      log.steps.push(name(what, at));
      const falls =
        stop !== null &&
        (stop.at === undefined
          ? log.steps.length === stop.k
          : log.stopped === null && stop.at.test(name(what, at)));
      if (!falls) return run;
      dead = true;
      log.stopped = name(what, at);
      const done = stop.end === "before" ? Effect.void : stop.end === "half" && half ? half : run;
      return Effect.andThen(Effect.ignore(done), Effect.die("stopped"));
    });
  return {
    git: {
      run: (input: VcsProcess.VcsProcessInput) => {
        const command = input.args.find((arg) => !arg.startsWith("-")) ?? "";
        return READS.has(command)
          ? Effect.suspend(() => (dead ? Effect.die("stopped") : git.run(input)))
          : change(`git ${command}`, input.cwd, git.run(input));
      },
    } satisfies VcsProcess.VcsProcess["Service"],
    /** From now on its changes are counted, and the stop falls. */
    arm: () => {
      armed = true;
    },
    fs: FileSystem.make({
      ...real,
      writeFile: (path, data, options) =>
        change(
          "write",
          path,
          real.writeFile(path, data, options),
          real.writeFile(path, data.slice(0, Math.floor(data.length / 2)), options),
        ),
      rename: (from, to) =>
        change("move", `${from} → ${to.replace(root, "")}`, real.rename(from, to)),
      remove: (path, options) => change("remove", path, real.remove(path, options)),
      link: (from, to) => change("link", `${from} → ${to.replace(root, "")}`, real.link(from, to)),
      copyFile: (from, to) =>
        change("copy", `${from} → ${to.replace(root, "")}`, real.copyFile(from, to)),
      copy: (from, to, options) =>
        change("copy", `${from} → ${to.replace(root, "")}`, real.copy(from, to, options)),
      makeDirectory: (path, options) => change("folder", path, real.makeDirectory(path, options)),
      truncate: (path, length) => change("cut", path, real.truncate(path, length)),
      chmod: (path, mode) => change("mode", path, real.chmod(path, mode)),
      symlink: (from, to) => change("symlink", to, real.symlink(from, to)),
      utimes: (path, atime, mtime) => change("time", path, real.utimes(path, atime, mtime)),
    }),
  };
};

/** Juno on the workspace `ws`, on the disk `fs` given. */
export const juno = (ws: string, root: string) =>
  Effect.gen(function* () {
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
        open: ({ branch }: { readonly branch: string }) =>
          Effect.succeed({ _tag: "opened", number: 8, branch, joined: true }),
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
    yield* Effect.forkScoped(Stream.runDrain(designs.subscribe(PATH)));
    return { project, designs };
  });
type Mate = Effect.Success<ReturnType<typeof juno>>;

/** What a sequence knows of its world: where things are, and the texts nobody may lose. */
export interface World {
  readonly ws: string;
  readonly root: string;
  readonly design: string;
  readonly copy: string;
}

/** What a step of a play may fail with. */
export type Failed = DesignError | PlatformError.PlatformError;

export interface Sequence {
  /** Its case's word. */
  readonly id: string;
  readonly name: string;
  /** Before the stop can fall: a Mate on the real disk makes the world. */
  readonly before: (mate: Mate, world: World) => Effect.Effect<void, Failed, FileSystem.FileSystem>;
  /** What may be stopped. */
  readonly run: (mate: Mate, world: World) => Effect.Effect<void, Failed, FileSystem.FileSystem>;
  /** The texts that must stand somewhere after the start, and those that must not. */
  readonly kept: ReadonlyArray<string>;
}

const write = (at: string, text: string) =>
  Effect.gen(function* () {
    yield* (yield* FileSystem.FileSystem).writeFileString(at, text);
  });
const edit = (at: string, change: (text: string) => string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    yield* fs.writeFileString(at, change(yield* fs.readFileString(at)));
  });

/** The design, its copy for c1 at work, Ana's note since, and the agent's untaken write. */
const atWords: Sequence["before"] = ({ project, designs }, { design, copy }) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    yield* designs.write(
      {
        path: PATH,
        edits: [
          { file: "design.json", base: null, text: MANIFEST },
          { file: "home.html", base: null, text: page(p(40, "Peaks")) },
          { file: "about.html", base: null, text: page(p(40, "About us")) },
        ],
      } as never,
      ANA as never,
    );
    // The Mate takes the design in at its own pace: asked for the copy until the page stands in it.
    yield* Effect.sleep("1500 millis");
    for (let asked = 0; asked < 40; asked += 1) {
      yield* project.copyFor("c1", ["summit"], false);
      if (yield* fs.exists(`${copy}/home.html`)) break;
      yield* Effect.sleep("500 millis");
    }
    yield* designs.write(
      {
        path: PATH,
        edits: [
          {
            file: "home.html",
            base: revisionOf(yield* fs.readFile(`${design}/home.html`)),
            text: page(`${p(40, "Peaks")}${p(400, "Ana's note")}`),
          },
        ],
      } as never,
      ANA as never,
    );
    yield* Effect.sleep("800 millis");
    yield* edit(`${copy}/home.html`, (text) => text.replace(">Peaks<", ">High peaks<"));
  });

export const SEQUENCES: ReadonlyArray<Sequence> = [
  {
    id: "PUTIN",
    name: "a put-in at the agent's words",
    before: atWords,
    run: ({ project }) => project.copyFor("c1", ["summit"], false).pipe(Effect.asVoid),
    kept: ["High peaks", "Ana's note"],
  },
  {
    id: "TURNEND",
    name: "a turn's end",
    before: atWords,
    run: ({ project }) => project.turnEnded("c1"),
    kept: ["High peaks", "Ana's note"],
  },
  {
    id: "NEWPAGE",
    name: "a new page",
    before: (mate, world) =>
      Effect.andThen(
        atWords(mate, world),
        write(`${world.copy}/cart.html`, page(p(40, "Cart page"))),
      ),
    run: ({ project }) => project.turnEnded("c1"),
    kept: ["High peaks", "Ana's note", "Cart page"],
  },
  {
    id: "TAKENAWAY",
    name: "a page taken away",
    before: (mate, world) =>
      Effect.andThen(
        atWords(mate, world),
        Effect.gen(function* () {
          yield* (yield* FileSystem.FileSystem).remove(`${world.copy}/about.html`);
        }),
      ),
    run: ({ project }) => project.turnEnded("c1"),
    kept: ["High peaks", "Ana's note"],
  },
  {
    id: "SAVE",
    name: "a save to Git",
    before: (mate, world) => Effect.andThen(atWords(mate, world), mate.project.turnEnded("c1")),
    run: ({ project }) => project.saveNow("summit").pipe(Effect.asVoid),
    kept: ["High peaks", "Ana's note"],
  },
  {
    id: "SWEEP",
    name: "a left copy's sweep",
    before: atWords,
    run: ({ project }) => project.conversationGone("c1"),
    kept: ["High peaks", "Ana's note"],
  },
];

/** Every text file under `folder`, hidden ones too, by its path. */
const textsUnder = (folder: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const files = yield* fs
      .readDirectory(folder, { recursive: true })
      .pipe(Effect.orElseSucceed(() => [] as ReadonlyArray<string>));
    const out: Array<readonly [string, string]> = [];
    for (const file of files) {
      const text = yield* fs
        .readFileString(`${folder}/${file}`)
        .pipe(Effect.orElseSucceed(() => null));
      if (text !== null) out.push([file, text]);
    }
    return out;
  });

/**
 * One play: the world made on the real disk, the sequence run on a disk that stops at `stop`,
 * (the agent writing while it is down, where `between`), then the Mate started again on the real
 * disk, a turn's end and a quiet moment. Answers what went wrong, in words; none when the law held.
 */
export const play = (
  sequence: Sequence,
  stop: Stop | null,
  between: boolean,
  /** A stop during the start after it, before the start that is looked at. */
  atStart?: Stop | null,
) =>
  Effect.gen(function* () {
    const real = yield* FileSystem.FileSystem;
    const root = yield* real.realPath(yield* real.makeTempDirectoryScoped());
    const ws = `${root}/Juno`;
    yield* real.makeDirectory(ws, { recursive: true });
    // HQ: a bare repository whose main holds one commit, where saves go.
    const vcs = yield* VcsProcess.VcsProcess;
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
    yield* real.writeFileString(`${root}/seed/README.md`, "x\n");
    yield* git(`${root}/seed`, "add", ".");
    yield* git(`${root}/seed`, "commit", "-q", "-m", "first");
    yield* git(`${root}/seed`, "push", "-q", `${root}/hq.git`, "main");
    const world: World = {
      ws,
      root,
      design: `${ws}/app-designs/design/summit`,
      copy: `${ws}/app-designs/.drawing/c1/design/summit`,
    };
    const log: Log = { steps: [], stopped: null };
    const disk = stopping(real, yield* VcsProcess.VcsProcess, stop, log, root);
    yield* Effect.scoped(
      Effect.gen(function* () {
        const mate = yield* juno(ws, root).pipe(
          Effect.provideService(FileSystem.FileSystem, disk.fs),
          Effect.provideService(VcsProcess.VcsProcess, disk.git),
        );
        yield* sequence.before(mate, world);
        // The stop falls in what the Mate does from here, its own fibers included.
        disk.arm();
        yield* Effect.exit(sequence.run(mate, world));
        yield* Effect.sleep("300 millis");
      }),
    );
    // The agent writes into its page while the Mate is down, where the page stands.
    const wroteBetween = between
      ? yield* real.exists(`${world.copy}/home.html`).pipe(
          Effect.flatMap((there) =>
            there
              ? Effect.as(
                  edit(`${world.copy}/home.html`, (text) =>
                    text.replace("</body>", `${p(600, "Written while down")}</body>`),
                  ),
                  true,
                )
              : Effect.succeed(false),
          ),
          Effect.orElseSucceed(() => false),
        )
      : false;
    const started: Log = { steps: [], stopped: null };
    if (atStart !== undefined) {
      const again = stopping(real, yield* VcsProcess.VcsProcess, atStart, started, root);
      again.arm();
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { project } = yield* juno(ws, root).pipe(
            Effect.provideService(FileSystem.FileSystem, again.fs),
            Effect.provideService(VcsProcess.VcsProcess, again.git),
          );
          yield* Effect.sleep("1200 millis");
          yield* Effect.exit(project.turnEnded("c1"));
          yield* Effect.sleep("300 millis");
        }),
      ).pipe(Effect.exit);
    }
    const wrong: Array<string> = [];
    yield* Effect.scoped(
      Effect.gen(function* () {
        const { project } = yield* juno(ws, root);
        yield* Effect.sleep("1200 millis");
        yield* project.turnEnded("c1");
        yield* Effect.sleep("1200 millis");
        const found = [
          ...(yield* textsUnder(world.design)),
          ...(yield* textsUnder(`${ws}/app-designs/.drawing`)),
        ];
        for (const text of [...sequence.kept, ...(wroteBetween ? ["Written while down"] : [])])
          if (!found.some(([, one]) => one.includes(`>${text}<`)))
            wrong.push(`"${text}" is nowhere`);
        for (const [file] of found)
          if (/\.mate-(was|write)$/u.test(file))
            wrong.push(`${file} stands aside after a quiet moment`);
      }),
    );
    return {
      wrong,
      steps: log.steps,
      stopped: log.stopped,
      started: started.steps,
      stoppedAtStart: started.stopped,
    };
  });

export const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);
