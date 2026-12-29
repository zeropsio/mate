/**
 * The project's setup repository as the Mate keeps it for its designs: a bare repository of the
 * server's own, never a checkout. The designs' files stand in a plain folder with no `.git`, so no
 * agent's git command there can move them or take them into another change; every tree is built
 * here, from the files' contents, through an index of its own.
 *
 * It holds nothing HQ does not but what was not pushed yet, whose files stand on disk: one that is
 * broken is made again. The credential reaches git through its environment alone.
 */
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { designFileKind } from "@t3tools/shared/design/format";
import { VcsProcess, type VcsProcessOutput } from "../../vcs/VcsProcess.ts";
import { contentId } from "./designFiles.ts";
import type { DesignFiles } from "./designMerge.ts";
import {
  carriesSteps,
  heldLine,
  idsLineOf,
  nameLineOf,
  readSave,
  savesDesign,
  type CarriedStep,
  unpackSteps,
  DESIGN_BRANCHES,
  type SavedChanges,
  designFolder,
  refusalOf,
} from "./designSave.ts";

/** The project's repository at HQ: its address, and the environment that authorizes git there. */
export interface DesignRemote {
  readonly url: string;
  readonly env: Readonly<Record<string, string>>;
}

/** A local git call: files on this container's disk. */
const LOCAL_TIMEOUT_MS = 30_000;
/** A call to HQ: a repository of screens and pictures, over a git box that may still start. */
const REMOTE_TIMEOUT_MS = 120_000;
/**
 * Asking HQ where its branches stand: a few lines. An HQ that answers nothing gives the look up
 * by then, so a save waiting behind it is tried again soon, not after a push's bound.
 */
const ASK_TIMEOUT_MS = 20_000;
/** A fetch that brings nothing for this long has stopped: a slow HQ that still sends goes on. */
const FETCH_STALLS_AFTER_S = 20;
/** Refs and trees are lists of names; a file's own bytes are taken as they stream, uncut. */
const MAX_LIST_BYTES = 8 * 1024 * 1024;

/** Where the Mate keeps what HQ last said a branch holds. */
const TRACKED = "refs/remotes/hq/";
const NO_OBJECT = "0".repeat(40);

export class DesignGitError extends Schema.TaggedError<DesignGitError>()("DesignGitError", {
  operation: Schema.String,
  /** `broken`: this repository itself; `unreachable`: HQ did not answer; `denied`: HQ refused the key. */
  kind: Schema.Literals(["broken", "unreachable", "denied"]),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    return `Git could not ${this.operation} the project's designs (${this.kind})`;
  }
}

/** What HQ did with a push: took it, holds newer saves of the branch, or refused it and why. */
export type DesignPush =
  | { readonly _tag: "pushed" }
  | { readonly _tag: "behind" }
  | { readonly _tag: "refused"; readonly reason: string };

/** A design branch's tip as a group's read finds it (`tipsOf`). */
export interface DesignTip {
  readonly sha: string;
  readonly parents: number;
  /** When it was made, as the history says it. */
  readonly at: string;
  readonly message: string;
  /** What it changed of the design's folder against its first parent. */
  readonly changes: SavedChanges;
}

export interface DesignCommit {
  readonly sha: string;
  /** ISO time it was made. */
  readonly at: string;
  readonly message: string;
}

const encoder = new TextEncoder();
const nulSplit = (text: string): ReadonlyArray<string> =>
  text.split("\0").filter((entry) => entry !== "");

export const makeDesignGit = Effect.fn("designGit.make")(function* (options: {
  /** The server's own folder for the repository and what each design was last saved as. */
  readonly state: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const vcs = yield* VcsProcess;
  const gitDir = path.join(options.state, "repository.git");
  // Beside the repository, not in it: a broken one is made again from HQ, and with this it still
  // tells the folder's newer work from another Mate's.
  const scratch = path.join(gitDir, "mate");

  const git = (
    operation: string,
    args: ReadonlyArray<string>,
    input: {
      readonly stdin?: string;
      readonly env?: Readonly<Record<string, string>>;
      readonly remote?: boolean;
      readonly timeoutMs?: number;
      readonly allowNonZeroExit?: boolean;
      readonly onStdoutChunk?: (chunk: Uint8Array) => void;
    } = {},
  ): Effect.Effect<VcsProcessOutput, DesignGitError> =>
    vcs
      .run({
        operation: `designs.${operation}`,
        command: "git",
        args,
        cwd: gitDir,
        env: { ...input.env, GIT_DIR: gitDir, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
        timeoutMs:
          input.timeoutMs ?? (input.remote === true ? REMOTE_TIMEOUT_MS : LOCAL_TIMEOUT_MS),
        // Taken as it streams, it is not kept a second time.
        maxOutputBytes: input.onStdoutChunk === undefined ? MAX_LIST_BYTES : 0,
        ...(input.stdin === undefined ? {} : { stdin: input.stdin }),
        ...(input.allowNonZeroExit === true ? { allowNonZeroExit: true } : {}),
        ...(input.onStdoutChunk === undefined ? {} : { onStdoutChunk: input.onStdoutChunk }),
      })
      .pipe(
        Effect.mapError(
          (cause) =>
            new DesignGitError({
              operation,
              // A lock a stopped git left here (`retryable`) is this repository's fault, not HQ's:
              // read as HQ out of reach, it was waited on for good and nothing was saved again.
              kind:
                input.remote !== true ||
                (cause._tag === "VcsProcessExitError" && cause.retryable === true)
                  ? "broken"
                  : cause._tag === "VcsProcessExitError" && cause.failureKind === "authentication"
                    ? "denied"
                    : "unreachable",
              cause,
            }),
        ),
      );

  const init = Effect.gen(function* () {
    yield* fs.makeDirectory(gitDir, { recursive: true });
    yield* git("make", ["init", "--quiet", "--bare"]);
    yield* fs.makeDirectory(scratch, { recursive: true });
  });

  /**
   * The repository, made where it is missing and made again where git no longer reads it: true
   * then, as it holds nothing.
   */
  const open = Effect.gen(function* () {
    const reads = yield* fs
      .exists(path.join(gitDir, "HEAD"))
      .pipe(
        Effect.flatMap((exists) =>
          exists
            ? Effect.map(
                git("read", ["rev-parse", "--is-bare-repository"], { allowNonZeroExit: true }),
                (answer) => answer.exitCode === 0 && answer.stdout.trim() === "true",
              )
            : Effect.succeed(false),
        ),
      );
    if (!reads) yield* remake;
    return !reads;
  });
  /**
   * Contents this repository is known to hold: what was kept, and what a commit read holds. A
   * content kept again is then no process. Forgotten at every fetch, the one command here whose
   * clean-up may let go of what no branch holds, and with the repository.
   */
  const known = new Set<string>();
  /** Forgets the repository and makes an empty one: the next look at HQ fills it. */
  const remake = Effect.sync(() => known.clear()).pipe(
    Effect.andThen(fs.remove(gitDir, { recursive: true, force: true })),
    Effect.andThen(init),
  );

  /** The commit each of HQ's branches of interest stands at: `main` and the designs' own. */
  const heads = (remote: DesignRemote) =>
    Effect.map(
      git("ask for", ["ls-remote", "--heads", remote.url, "main", `${DESIGN_BRANCHES}*`], {
        env: remote.env,
        remote: true,
        timeoutMs: ASK_TIMEOUT_MS,
      }),
      ({ stdout }) =>
        new Map(
          stdout.split("\n").flatMap((line) => {
            const [sha, ref] = line.split("\t");
            const branch = ref?.replace(/^refs\/heads\//u, "");
            // A pattern matches a ref's end, so `x/main` answers `main` too.
            return sha !== undefined &&
              branch !== undefined &&
              (branch === "main" || branch.startsWith(DESIGN_BRANCHES))
              ? [[branch, sha] as const]
              : [];
          }),
        ) as ReadonlyMap<string, string>,
    );

  /** The branches as HQ last said they stand, from this repository. */
  const tracked = Effect.map(
    git("read", ["for-each-ref", "--format=%(objectname) %(refname)", TRACKED]),
    ({ stdout }) =>
      new Map(
        stdout.split("\n").flatMap((line) => {
          const space = line.indexOf(" ");
          return space === -1
            ? []
            : [[line.slice(space + 1 + TRACKED.length), line.slice(0, space)] as const];
        }),
      ) as ReadonlyMap<string, string>,
  );

  /** Takes in `branches`; a branch HQ no longer has is let go by `forget`. */
  const fetch = (remote: DesignRemote, branches: ReadonlyArray<string>) =>
    branches.length === 0
      ? Effect.void
      : Effect.asVoid(
          git(
            "fetch",
            [
              "-c",
              "http.lowSpeedLimit=1",
              "-c",
              `http.lowSpeedTime=${String(FETCH_STALLS_AFTER_S)}`,
              "fetch",
              "--quiet",
              "--no-tags",
              "--no-write-fetch-head",
              remote.url,
              ...branches.map((branch) => `+refs/heads/${branch}:${TRACKED}${branch}`),
            ],
            { env: remote.env, remote: true },
          ).pipe(Effect.ensuring(Effect.sync(() => known.clear()))),
        );

  const setRef = (ref: string, sha: string) =>
    Effect.asVoid(git("record", ["update-ref", ref, sha]));

  /** A design's files at a commit, by name; empty where the commit holds none of it. */
  const filesAt = (commit: string, name: string) =>
    Effect.map(
      git("read", ["ls-tree", "-r", "-z", commit, "--", `${designFolder(name)}/`]),
      ({ stdout }): DesignFiles =>
        new Map(
          nulSplit(stdout).flatMap((entry) => {
            const tab = entry.indexOf("\t");
            const [mode, type, id] = entry.slice(0, tab).split(" ");
            if (type !== "blob" || mode === "120000" || id === undefined) return [];
            known.add(id);
            return [[entry.slice(tab + 1 + designFolder(name).length + 1), id] as const];
          }),
        ),
    );

  /** Whether a commit holds any file: HQ starts a repository with an empty one. */
  const holdsFiles = (commit: string) =>
    Effect.map(git("read", ["ls-tree", "--name-only", commit]), ({ stdout }) => stdout !== "");

  /** The designs a commit holds, by folder name. */
  const namesAt = (commit: string) =>
    Effect.map(git("read", ["ls-tree", "-d", "-z", "--name-only", commit, "--", "design/"]), (at) =>
      nulSplit(at.stdout).map((entry) => entry.slice("design/".length)),
    );

  /** The designs whose files differ between two commits, by folder name. */
  const namesChanged = (from: string, to: string) =>
    Effect.map(
      git("read", ["diff-tree", "-r", "-z", "--name-only", from, to, "--", "design/"]),
      ({ stdout }) =>
        new Set(
          nulSplit(stdout).flatMap((file) => file.split("/").slice(1, 2)),
        ) as ReadonlySet<string>,
    );

  const keepText = (text: string) =>
    Effect.suspend(() => {
      const id = contentId(encoder.encode(text));
      return known.has(id)
        ? Effect.succeed(id)
        : Effect.map(git("keep", ["hash-object", "-w", "--stdin"], { stdin: text }), () => {
            known.add(id);
            return id;
          });
    });

  /**
   * Bytes kept as they are, by the id they are read as: a text that would not decode back to itself
   * (a byte-order mark, a broken byte) is kept whole, never as its decoded text.
   */
  let keeps = 0;
  const keepBytes = (bytes: Uint8Array) =>
    Effect.suspend(() => {
      const id = contentId(bytes);
      if (known.has(id)) return Effect.succeed(id);
      // Its own name each time: two takes keeping the same bytes at once never remove each other's.
      const at = path.join(scratch, `keep-${id}-${String(++keeps)}`);
      return fs
        .makeDirectory(scratch, { recursive: true })
        .pipe(
          Effect.andThen(fs.writeFile(at, bytes)),
          Effect.andThen(git("keep", ["hash-object", "-w", "--no-filters", at])),
          Effect.andThen(Effect.sync(() => known.add(id))),
          Effect.ensuring(fs.remove(at).pipe(Effect.ignore)),
          Effect.as(id),
        );
    });

  /** Contents as they are, a picture's too. */
  const contents = (id: string) =>
    Effect.suspend(() => {
      const chunks: Array<Uint8Array> = [];
      return Effect.map(
        git("read", ["cat-file", "blob", id], {
          onStdoutChunk: (chunk) => {
            chunks.push(chunk);
          },
        }),
        () => new Uint8Array(Buffer.concat(chunks)),
      );
    });

  /** Many contents in one call, by id; one the repository does not hold is left out. */
  const allContents = (ids: ReadonlyArray<string>) =>
    Effect.suspend(() => {
      const held = new Map<string, Uint8Array>();
      if (ids.length === 0) return Effect.succeed<ReadonlyMap<string, Uint8Array>>(held);
      const chunks: Array<Uint8Array> = [];
      return Effect.map(
        git("read", ["cat-file", "--batch"], {
          stdin: `${ids.join("\n")}\n`,
          onStdoutChunk: (chunk) => {
            chunks.push(chunk);
          },
        }),
        (): ReadonlyMap<string, Uint8Array> => {
          const all = Buffer.concat(chunks);
          for (let at = 0; at < all.length;) {
            const line = all.indexOf("\n", at);
            if (line === -1) break;
            const [id, , size] = all.toString("latin1", at, line).split(" ");
            at = line + 1;
            if (size === undefined) continue;
            const end = at + Number(size);
            held.set(id!, new Uint8Array(all.subarray(at, end)));
            known.add(id!);
            at = end + 1;
          }
          return held;
        },
      );
    });

  /** ISO time a commit was made. */
  const madeAt = (commit: string) =>
    Effect.map(git("read", ["log", "-1", "--format=%cI", commit]), ({ stdout }) => stdout.trim());

  /** The commit two lines of history last shared; null where they never did. */
  const mergeBase = (a: string, b: string) =>
    Effect.map(git("read", ["merge-base", a, b], { allowNonZeroExit: true }), (answer) =>
      answer.exitCode === 0 ? answer.stdout.trim() : null,
    );

  /**
   * A commit of `files` as the design `name`, over everything else `over` holds, its first parent
   * unless told, whatever the other parents hold; with no parent it holds the design alone. `taking` is a second parent whose other files come in too,
   * where git puts the two together without a clash; else the first parent's stand alone.
   */
  const commit = (input: {
    readonly name: string;
    readonly files: DesignFiles;
    readonly parents: ReadonlyArray<string>;
    readonly over?: string;
    readonly taking?: string | null;
    readonly message: string;
    readonly author: { readonly name: string; readonly email: string };
  }) =>
    Effect.gen(function* () {
      const [parent] = input.parents;
      const index = path.join(scratch, "index");
      const env = { GIT_INDEX_FILE: index };
      yield* fs.remove(index, { force: true });
      const folder = designFolder(input.name);
      let taken: string | null = null;
      if (parent !== undefined && input.taking != null) {
        const base = yield* mergeBase(parent, input.taking);
        if (base !== null && base !== input.taking) {
          yield* git(
            "commit",
            ["read-tree", "-i", "-m", "--aggressive", base, parent, input.taking],
            { env },
          );
          const apart = yield* git(
            "commit",
            ["ls-files", "-u", "-z", "--", ".", `:(exclude)${folder}`],
            { env },
          );
          if (apart.stdout === "") taken = input.taking;
          else yield* fs.remove(index, { force: true });
        }
      }
      const over = input.over ?? parent;
      if (over !== undefined && taken === null) yield* git("commit", ["read-tree", over], { env });
      const before = new Set(
        nulSplit((yield* git("commit", ["ls-files", "-z", "--", folder], { env })).stdout).map(
          (file) => file.slice(folder.length + 1),
        ),
      );
      const lines = [
        // Every side of a file both changed goes first: the design's own stands whole.
        ...[...before].map((file) => `0 ${NO_OBJECT}\t${folder}/${file}`),
        ...[...input.files].map(([file, id]) => `100644 ${id}\t${folder}/${file}`),
      ];
      if (lines.length > 0)
        yield* git("commit", ["update-index", "-z", "--index-info"], {
          env,
          stdin: lines.map((line) => `${line}\0`).join(""),
        });
      const tree = yield* git("commit", ["write-tree"], { env });
      const made = yield* git(
        "commit",
        [
          "commit-tree",
          tree.stdout.trim(),
          ...[...input.parents, ...(taken === null ? [] : [taken])].flatMap((one) => ["-p", one]),
          "-F",
          "-",
        ],
        {
          stdin: input.message,
          env: {
            GIT_AUTHOR_NAME: input.author.name,
            GIT_AUTHOR_EMAIL: input.author.email,
            GIT_COMMITTER_NAME: "Mate",
            GIT_COMMITTER_EMAIL: "mate@mate.invalid",
          },
        },
      );
      return made.stdout.trim();
    });

  /** Sends `sha` to `branch`, only ever forward. */
  const push = (remote: DesignRemote, sha: string, branch: string) =>
    Effect.gen(function* () {
      const answer = yield* git(
        "save",
        ["push", "--porcelain", remote.url, `${sha}:refs/heads/${branch}`],
        { env: remote.env, remote: true, allowNonZeroExit: true },
      );
      if (answer.exitCode === 0) {
        yield* setRef(`${TRACKED}${branch}`, sha);
        return { _tag: "pushed" } satisfies DesignPush;
      }
      const report = answer.stdout.split("\n").find((line) => line.startsWith("!\t"));
      if (report === undefined)
        return yield* new DesignGitError({
          operation: "save",
          kind: /\b(401|403)\b|authentication failed/iu.test(answer.stderr)
            ? "denied"
            : "unreachable",
        });
      const reason = /\(([^()]*)\)\s*$/u.exec(report)?.[1] ?? "unknown";
      const meant = refusalOf(reason);
      if (meant === "busy")
        return yield* new DesignGitError({ operation: "save", kind: "unreachable", cause: reason });
      return (
        meant === "behind" ? { _tag: "behind" } : { _tag: "refused", reason }
      ) satisfies DesignPush;
    });

  /**
   * A commit's words as a reader of the history takes them: its subject and its trailers, never
   * the steps a save carries beside them (only `lineSince`, which takes the saves in, reads those).
   */
  const SHORT = "%s%n%n%(trailers:only,unfold)";
  /** A branch's commits that touched the design, newest first. */
  const history = (commit: string, name: string, limit: number, more: ReadonlyArray<string> = []) =>
    Effect.map(
      git("read", [
        "log",
        "-z",
        ...more,
        `--max-count=${String(limit)}`,
        `--format=%H%n%cI%n${SHORT}`,
        commit,
        "--",
        `${designFolder(name)}/`,
      ]),
      ({ stdout }): ReadonlyArray<DesignCommit> =>
        nulSplit(stdout).flatMap((entry) => {
          const [sha, at, ...message] = entry.replace(/^\n/u, "").split("\n");
          return sha === undefined || at === undefined
            ? []
            : [{ sha, at, message: message.join("\n") }];
        }),
    );

  /** What git prints, whole however long: commits carry their steps in their words. */
  const readWhole = (args: ReadonlyArray<string>) =>
    Effect.suspend(() => {
      const chunks: Array<Uint8Array> = [];
      return Effect.map(
        git("read", args, {
          onStdoutChunk: (chunk) => {
            chunks.push(chunk);
          },
        }),
        () => Buffer.concat(chunks).toString("utf8"),
      );
    });

  /**
   * Commits that touched the design, newest first, each with what it changed: the last `limit`, or
   * with null all of the walk, also those that change nothing of it and carry steps (SAVES-OPS
   * §6c), read for those steps alone; a list of what the design was leaves them out.
   */
  const saves = (
    commit: string,
    name: string,
    limit: number | null,
    walk: ReadonlyArray<string>,
    whole = false,
  ) =>
    Effect.map(
      readWhole([
        "log",
        "-z",
        ...walk,
        "--raw",
        "--no-abbrev",
        "--no-renames",
        // Every commit walked, so one that changes nothing is there to be asked for its steps.
        ...(limit === null ? ["--sparse"] : [`--max-count=${String(limit)}`]),
        `--format=%x00%H%x00%cI%x00${whole ? "%B" : SHORT}%x00`,
        commit,
        "--",
        `${designFolder(name)}/`,
      ]),
      (stdout): ReadonlyArray<DesignCommit & { readonly changes: SavedChanges }> => {
        const read: Array<DesignCommit & { readonly changes: Array<SavedChanges[number]> }> = [];
        const words = stdout.split("\0").map((word) => word.replace(/^\n+/u, ""));
        for (let at = 0; at < words.length; at++) {
          const word = words[at]!;
          if (/^[0-9a-f]{40}$/u.test(word)) {
            read.push({ sha: word, at: words[++at]!, message: words[++at]!, changes: [] });
            continue;
          }
          if (!word.startsWith(":")) continue;
          const [was, is, before, after] = word.slice(1).split(" ");
          const held = (mode: string | undefined, id: string | undefined) =>
            mode?.startsWith("100") === true ? id! : null;
          read.at(-1)!.changes.push({
            file: words[++at]!.slice(designFolder(name).length + 1),
            before: held(was, before),
            after: held(is, after),
          });
        }
        return limit === null
          ? read.filter(
              ({ changes, message }) =>
                (changes.length > 0 || carriesSteps(message)) && savesDesign(message, name),
            )
          : read;
      },
    );
  /**
   * The steps the saves that changed one file of the design carry on it, newest save first, each
   * with whose hand it was where a person's: read within `timeoutMs`, never longer.
   */
  const stepsOn = (commit: string, name: string, file: string, timeoutMs: number) =>
    Effect.suspend(() => {
      const chunks: Array<Uint8Array> = [];
      return Effect.map(
        git("read", ["log", "-z", "--format=%B", commit, "--", `${designFolder(name)}/${file}`], {
          timeoutMs,
          onStdoutChunk: (chunk) => {
            chunks.push(chunk);
          },
        }),
        () =>
          Buffer.concat(chunks)
            .toString("utf8")
            .split("\0")
            .flatMap((message): ReadonlyArray<CarriedStep> => {
              const { steps } = readSave(message);
              return steps === undefined
                ? []
                : (unpackSteps(steps) ?? []).filter(({ step }) => step.file === file);
            }),
      );
    });
  /** The saves on the line the branch itself went, a merge by what it brought there. */
  const line = (commit: string, name: string, limit: number) =>
    saves(commit, name, limit, ["--first-parent", "--diff-merges=first-parent"]);
  /** The last commits on that line that changed the design's files, oldest first. */
  const lastSaves = (commit: string, name: string, limit: number) =>
    Effect.map(history(commit, name, limit, ["--first-parent"]), (read) =>
      read.map(({ sha }) => sha).toReversed(),
    );
  /**
   * Every save on that line since `since`, oldest first, in its whole words: those that change
   * nothing of the design too, for the steps they carry.
   */
  const lineSince = (commit: string, since: string, name: string) =>
    Effect.map(
      saves(
        commit,
        name,
        null,
        ["--first-parent", "--diff-merges=first-parent", `^${since}`],
        true,
      ),
      (read) => read.toReversed(),
    );
  /**
   * The ids of a design's pages as `commit` holds them (`files`), each from the last save that
   * names them; none for a page changed since by a commit that names nothing.
   */
  const idsAt = (commit: string, name: string, files: DesignFiles) =>
    Effect.map(
      Effect.forEach(
        [...files].filter(([file]) => ["screen", "part"].includes(designFileKind(file))),
        ([file, id]) =>
          Effect.gen(function* () {
            const newest = (more: ReadonlyArray<string>) =>
              history(commit, name, 1, [
                "--first-parent",
                // Also one that made a page's elements others and left its text.
                "--sparse",
                `--grep=${idsLineOf(file)}`,
                ...more,
              ]);
            let [save] = yield* newest([]);
            // Another design's, whose branch was merged into this line: the newest of this one's.
            if (save !== undefined && !savesDesign(save.message, name))
              [save] = yield* newest(["--all-match", `--grep=${nameLineOf(name)}`]);
            if (save === undefined || (yield* filesAt(save.sha, name)).get(file) !== id) return [];
            const ids = readSave(save.message).ids?.[file];
            return ids === undefined ? [] : [[file, ids] as const];
          }),
        { concurrency: 4 },
      ),
      (named): Readonly<Record<string, ReadonlyArray<string>>> => Object.fromEntries(named.flat()),
    );
  /** The words of every save below `commit` that says it holds steps of `seat`. */
  const savesHolding = (commit: string, seat: string) =>
    Effect.map(
      readWhole([
        "log",
        "-z",
        "--fixed-strings",
        `--grep=${heldLine(seat)}`,
        `--format=${SHORT}`,
        commit,
      ]),
      nulSplit,
    );
  /** The commits the branch's line went by since `since`, whatever they changed, oldest first. */
  const commitsSince = (commit: string, since: string) =>
    Effect.map(
      readWhole(["rev-list", "--first-parent", "--reverse", commit, `^${since}`]),
      (stdout) => stdout.split("\n").filter((sha) => sha !== ""),
    );
  /**
   * The tips of a group of designs' branches (`tips`, by design), read in one call: of each that
   * changed its design's folder against its first parent, how many parents it has, when it was
   * made, its whole words and what it changed there. One that changed nothing there is left out.
   */
  const tipsOf = (tips: ReadonlyMap<string, string>) => {
    // A group with no branch of its own (designs only on main) names no commit, and `git log` with
    // none reads HEAD, which a new Mate's repository does not have.
    if (tips.size === 0) return Effect.succeed<ReadonlyMap<string, DesignTip>>(new Map());
    return Effect.map(
      readWhole([
        "log",
        "--no-walk",
        "-z",
        "--raw",
        "--no-abbrev",
        "--no-renames",
        "--format=%x00%H%x00%P%x00%cI%x00%B%x00",
        ...new Set(tips.values()),
        "--",
        ...[...tips.keys()].map((name) => `${designFolder(name)}/`),
      ]),
      (stdout): ReadonlyMap<string, DesignTip> => {
        const read = new Map<
          string,
          DesignTip & { readonly changes: Array<SavedChanges[number]> }
        >();
        const words = stdout.split("\0").map((word) => word.replace(/^\n+/u, ""));
        let commit: {
          readonly sha: string;
          readonly parents: number;
          readonly at: string;
          readonly message: string;
        } | null = null;
        for (let place = 0; place < words.length; place++) {
          const word = words[place]!;
          if (/^[0-9a-f]{40}$/u.test(word)) {
            const parents = words[++place]!.split(" ").filter((one) => one !== "").length;
            commit = { sha: word, parents, at: words[++place]!, message: words[++place]! };
            continue;
          }
          if (!word.startsWith(":") || commit === null) continue;
          const [was, is, before, after] = word.slice(1).split(" ");
          const [, name, ...rest] = words[++place]!.split("/");
          if (name === undefined || tips.get(name) !== commit.sha) continue;
          const held = (mode: string | undefined, id: string | undefined) =>
            mode?.startsWith("100") === true ? id! : null;
          if (held(is, after) !== null) known.add(after!);
          const tip = read.get(name) ?? { ...commit, changes: [] };
          tip.changes.push({
            file: rest.join("/"),
            before: held(was, before),
            after: held(is, after),
          });
          read.set(name, tip);
        }
        return read;
      },
    );
  };
  /** The saves a branch holds off its line too: work that did not stand. */
  const everySave = (commit: string, name: string, limit: number) =>
    saves(commit, name, limit, ["--full-history", "--date-order"]);

  /** What a file of the design was, newest first, by its contents. */
  const contentsOf = (commit: string, name: string, file: string) =>
    Effect.map(
      git("read", [
        "log",
        "--format=",
        "--raw",
        "--no-abbrev",
        "--no-renames",
        commit,
        "--",
        `${designFolder(name)}/${file}`,
      ]),
      ({ stdout }) =>
        stdout.split("\n").flatMap((line) => {
          const [, , , after] = line.split(" ");
          return after === undefined || after === NO_OBJECT ? [] : [after];
        }),
    );

  const holds = (commit: string) =>
    Effect.map(
      git("read", ["cat-file", "-e", `${commit}^{commit}`], { allowNonZeroExit: true }),
      ({ exitCode }) => exitCode === 0,
    );

  /** Every content a branch's saves of the design ever held: an older state is no clash. */
  const everHeld = (commit: string, name: string) =>
    Effect.map(
      git("read", ["rev-list", "--objects", "--no-object-names", commit, "--", designFolder(name)]),
      ({ stdout }): ReadonlySet<string> => new Set(stdout.split("\n")),
    );

  /** Text both sides wrote, joined where they wrote in different places; else null. */
  const joinText = (base: string, ours: string, theirs: string, onClash: "none" | "ours") =>
    Effect.gen(function* () {
      const files = [
        [path.join(scratch, "ours"), ours],
        [path.join(scratch, "base"), base],
        [path.join(scratch, "theirs"), theirs],
      ] as const;
      yield* Effect.forEach(files, ([file, text]) => fs.writeFileString(file, text));
      const joined = yield* git(
        "join",
        [
          "merge-file",
          "-p",
          "--quiet",
          ...(onClash === "ours" ? ["--ours"] : []),
          ...files.map(([file]) => file),
        ],
        { allowNonZeroExit: true },
      );
      return joined.exitCode === 0 ? joined.stdout : null;
    });

  return {
    open,
    remake,
    heads,
    tracked,
    fetch,
    filesAt,
    holdsFiles,
    namesAt,
    namesChanged,
    keepBytes,
    keepText,
    contents,
    mergeBase,
    commit,
    push,
    history,
    line,
    lastSaves,
    lineSince,
    stepsOn,
    commitsSince,
    tipsOf,
    idsAt,
    savesHolding,
    everySave,
    madeAt,
    allContents,
    contentsOf,
    holds,
    everHeld,
    joinText,
  };
});

export type DesignGit = Effect.Success<ReturnType<typeof makeDesignGit>>;
