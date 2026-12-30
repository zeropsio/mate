import { assert, expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
import { ChildProcessSpawner } from "effect/process";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Result from "effect/Result";

import * as ServerConfig from "../config.ts";
import * as ReviewService from "../review/ReviewService.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import type { GitProcess } from "../vcs/gitProcess.ts";
import { makeGitReviewFiles } from "../vcs/gitReviewFiles.ts";
import { registerVcsRpc } from "../vcs/registerVcsRpc.ts";
import type { VcsStatusBroadcaster } from "../vcs/VcsStatusBroadcaster.ts";
import * as Stream from "effect/Stream";
import { VcsRepositoryDetectionError, WS_METHODS } from "@t3tools/contracts";
import { fileTextRevision } from "@t3tools/shared/fileTextRevision";
import { type MateReach, mateReach } from "@t3tools/shared/mateReach";
import * as VcsDriverRegistry from "../vcs/VcsDriverRegistry.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as WorkspaceEntries from "./WorkspaceEntries.ts";
import * as WorkspaceFileSystem from "./WorkspaceFileSystem.ts";
import * as WorkspacePaths from "./WorkspacePaths.ts";
import { callerFolders } from "./callerFolders.ts";
import { registerWorkspaceRpc } from "./registerWorkspaceRpc.ts";

// One scoped directory per case holds the workspace root, the outside directory and the server's
// base directory as siblings, so a path that escapes the root still lands inside it.
const scopedDisk = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const scoped = yield* fs.makeTempDirectoryScoped({ prefix: "t3-workspace-unit-" });
  const root = path.join(scoped, "root");
  const outside = path.join(scoped, "outside");
  const base = path.join(scoped, "base");
  yield* fs.makeDirectory(root);
  yield* fs.makeDirectory(outside);
  yield* fs.makeDirectory(base);
  return { scoped, root, outside, base };
});

// The file index is an in-process service: refresh records its root, nothing else may run.
const workspaceFileSystemLayer = (root: string, base: string, refreshed: Array<string>) =>
  WorkspaceFileSystem.layer.pipe(
    Layer.provide(WorkspacePaths.layer),
    Layer.provide(
      Layer.succeed(WorkspaceEntries.WorkspaceEntries, {
        forget: () => Effect.die("unused"),
        list: () => Effect.die("unused"),
        search: () => Effect.die("unused"),
        searchContents: () => Effect.die("unused"),
        refresh: (cwd) =>
          Effect.sync(() => {
            refreshed.push(cwd);
          }),
      }),
    ),
    Layer.provide(ServerConfig.layerTest(root, base)),
  );

const failureTag = <A, E extends { readonly _tag: string }>(result: Result.Result<A, E>) =>
  Result.isFailure(result) ? result.failure._tag : "Success";

// witness: apps/server/src/workspace/WorkspacePaths.ts | relativeToRoot.startsWith("../") || → relativeToRoot.startsWith("../../") ||
it.effect(
  "WS1: A workspace file path that leaves the workspace root is refused, and a write to it creates nothing outside the root",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { scoped, root, base } = yield* scopedDisk;
      const refreshed: Array<string> = [];

      const resolved = yield* Effect.result(
        Effect.flatMap(WorkspacePaths.WorkspacePaths, (paths) =>
          paths.resolveRelativePathWithinRoot({
            workspaceRoot: root,
            relativePath: "../escape.md",
          }),
        ),
      ).pipe(
        Effect.provide(
          WorkspacePaths.layer.pipe(Layer.provide(ServerConfig.layerTest(root, base))),
        ),
      );
      expect(failureTag(resolved)).toBe("WorkspacePathOutsideRootError");

      const written = yield* Effect.result(
        Effect.flatMap(WorkspaceFileSystem.WorkspaceFileSystem, (files) =>
          files.writeFile({ cwd: root, relativePath: "../escape.md", contents: "# nope\n" }),
        ),
      ).pipe(Effect.provide(workspaceFileSystemLayer(root, base, refreshed)));
      expect(failureTag(written)).toBe("WorkspacePathOutsideRootError");
      expect(yield* fs.exists(path.join(scoped, "escape.md"))).toBe(false);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/workspace/WorkspaceFileSystem.ts | relativeRealPath.startsWith(`..${path.sep}`) || → relativeRealPath.startsWith(`..${path.sep}..`) ||
it.effect(
  "WS2: A workspace file read through a symlink that resolves outside the root is refused",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { root, outside, base } = yield* scopedDisk;
      yield* fs.writeFileString(path.join(outside, "secret.txt"), "outside\n");
      yield* fs.symlink(path.join(outside, "secret.txt"), path.join(root, "linked-secret.txt"));

      const read = yield* Effect.result(
        Effect.flatMap(WorkspaceFileSystem.WorkspaceFileSystem, (files) =>
          files.readFile({ cwd: root, relativePath: "linked-secret.txt" }),
        ),
      ).pipe(Effect.provide(workspaceFileSystemLayer(root, base, [])));
      expect(failureTag(read)).toBe("WorkspaceFilePathEscapeError");
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/workspace/WorkspaceFileSystem.ts | if (fileBytes.includes(0)) → if (fileBytes.includes(255))
it.effect(
  "WS3: A workspace file holding a NUL byte is refused as binary, and its contents never travel in the error",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { root, base } = yield* scopedDisk;
      yield* fs.writeFile(path.join(root, "asset.bin"), Uint8Array.from([0x61, 0, 0x62]));

      const read = yield* Effect.result(
        Effect.flatMap(WorkspaceFileSystem.WorkspaceFileSystem, (files) =>
          files.readFile({ cwd: root, relativePath: "asset.bin" }),
        ),
      ).pipe(Effect.provide(workspaceFileSystemLayer(root, base, [])));
      expect(failureTag(read)).toBe("WorkspaceBinaryFileError");
      assert(Result.isFailure(read));
      expect("contents" in read.failure).toBe(false);
      expect("cause" in read.failure).toBe(false);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/workspace/WorkspaceFileSystem.ts | yield* workspaceEntries.refresh(input.cwd); → yield* Effect.void;
it.effect(
  "WS4: A write inside the workspace lands at its relative path, creating missing folders, and refreshes that root's file index",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { root, base } = yield* scopedDisk;
      const refreshed: Array<string> = [];

      const written = yield* Effect.flatMap(WorkspaceFileSystem.WorkspaceFileSystem, (files) =>
        files.writeFile({ cwd: root, relativePath: "plans/effect-rpc.md", contents: "# Plan\n" }),
      ).pipe(Effect.provide(workspaceFileSystemLayer(root, base, refreshed)));

      expect(written).toEqual({ relativePath: "plans/effect-rpc.md" });
      expect(yield* fs.readFileString(path.join(root, "plans/effect-rpc.md"))).toBe("# Plan\n");
      expect(refreshed).toEqual([root]);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/review/ReviewService.ts | canonicalizePath(config.cwd), → canonicalizePath(path.dirname(config.cwd)),
it.effect(
  "WS5: Review's diff preview and diff file contents refuse a working directory outside the workspace and worktree roots before any repository detection, and serve one inside",
  () =>
    Effect.gen(function* () {
      const { root, outside, base } = yield* scopedDisk;
      const detectCalls: Array<{ readonly cwd: string }> = [];
      const reviewLayer = ReviewService.layer.pipe(
        Layer.provide(
          Layer.mock(VcsDriverRegistry.VcsDriverRegistry)({
            get: () => Effect.die("unexpected VCS registry get"),
            resolve: () => Effect.die("unexpected VCS registry resolve"),
            detect: (request) =>
              Effect.sync(() => {
                detectCalls.push({ cwd: request.cwd });
                return null;
              }),
          }),
        ),
        Layer.provide(Layer.mock(GitVcsDriver.GitVcsDriver)({})),
        Layer.provide(ServerConfig.layerTest(root, base)),
      );

      const preview = yield* Effect.result(
        Effect.flatMap(ReviewService.ReviewService, (review) =>
          review.getDiffPreview({ cwd: outside }),
        ),
      ).pipe(Effect.provide(reviewLayer));
      expect(failureTag(preview)).toBe("VcsRepositoryDetectionError");
      assert(Result.isFailure(preview));
      assert(preview.failure._tag === "VcsRepositoryDetectionError");
      expect(preview.failure.operation).toBe("ReviewService.getDiffPreview");

      const contents = yield* Effect.result(
        Effect.flatMap(ReviewService.ReviewService, (review) =>
          review.getDiffFileContents({
            cwd: outside,
            sourceKind: "working-tree",
            changeType: "change",
            baseRef: "HEAD",
            headRef: null,
            oldPath: "file.ts",
            newPath: "file.ts",
          }),
        ),
      ).pipe(Effect.provide(reviewLayer));
      expect(failureTag(contents)).toBe("VcsRepositoryDetectionError");
      assert(Result.isFailure(contents));
      assert(contents.failure._tag === "VcsRepositoryDetectionError");
      expect(contents.failure.operation).toBe("ReviewService.getDiffFileContents");
      expect(detectCalls).toEqual([]);

      const inside = yield* Effect.flatMap(ReviewService.ReviewService, (review) =>
        review.getDiffPreview({ cwd: root }),
      ).pipe(Effect.provide(reviewLayer));
      expect(inside.cwd).toBe(root);
      expect(inside.sources).toEqual([]);
      expect(detectCalls).toEqual([{ cwd: root }]);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/workspace/WorkspacePaths.ts | if (workspaceStat.type !== "Directory") { → if (workspaceStat.type === "SymbolicLink") {
it.effect(
  "WS6: A workspace root must be an existing directory: a missing one is refused unless creation is asked for, and a file is refused",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { root, base } = yield* scopedDisk;
      yield* fs.writeFileString(path.join(root, "README.md"), "# hi\n");
      const normalize = (workspaceRoot: string, options?: { readonly createIfMissing?: boolean }) =>
        Effect.result(
          Effect.flatMap(WorkspacePaths.WorkspacePaths, (paths) =>
            paths.normalizeWorkspaceRoot(workspaceRoot, options),
          ),
        ).pipe(
          Effect.provide(
            WorkspacePaths.layer.pipe(Layer.provide(ServerConfig.layerTest(root, base))),
          ),
        );

      expect(failureTag(yield* normalize(path.join(root, "missing")))).toBe(
        "WorkspaceRootNotExistsError",
      );

      const missingPath = path.join(root, "nested", "new-project");
      const created = yield* normalize(missingPath, { createIfMissing: true });
      expect(created).toEqual(Result.succeed(missingPath));
      expect((yield* fs.stat(missingPath)).type).toBe("Directory");

      expect(failureTag(yield* normalize(path.join(root, "README.md")))).toBe(
        "WorkspaceRootNotDirectoryError",
      );
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/vcs/VcsDriverRegistry.ts | if (kind === "git" && !(yield* gitEntryAbove(fileSystem, path, cwd))) return null; → if (false) return null;
it.effect(
  "WS-NOGIT: A folder with no `.git` in it or above it is detected as no repository without starting git, and one made there later is detected at once",
  () => {
    const gitCalls: Array<ReadonlyArray<string>> = [];
    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { root } = yield* scopedDisk;
      const registry = yield* VcsDriverRegistry.VcsDriverRegistry;
      expect(yield* registry.detect({ cwd: root })).toBeNull();
      expect(yield* registry.detect({ cwd: root })).toBeNull();
      expect(gitCalls).toEqual([]);

      yield* fs.makeDirectory(path.join(root, ".git"));
      expect((yield* registry.detect({ cwd: root }))?.repository.rootPath).toBe(root);
      expect(gitCalls).toHaveLength(1);
    }).pipe(
      Effect.provide(
        VcsDriverRegistry.layer.pipe(
          Layer.provide(
            Layer.succeed(VcsProcess.VcsProcess, {
              run: (input) =>
                Effect.sync(() => {
                  gitCalls.push(input.args);
                  return {
                    exitCode: ChildProcessSpawner.ExitCode(0),
                    stdout: `true\n${input.cwd}\n.git\n`,
                    stderr: "",
                    stdoutTruncated: false,
                    stderrTruncated: false,
                  };
                }),
            }),
          ),
          Layer.provideMerge(NodeServices.layer),
        ),
      ),
    );
  },
);

// witness: apps/server/src/vcs/gitReviewFiles.ts | if (!listed.split("\0").includes(realRelativePath)) { → if (false) {
it.effect(
  "WS-DIFFONLY: Review's working-tree file contents serve only a file the diff shows, so a file Git ignores is refused even asked as a new file",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { root } = yield* scopedDisk;
      yield* fs.writeFileString(path.join(root, ".env"), "TOKEN=secret\n");
      yield* fs.writeFileString(path.join(root, "new.ts"), "export const x = 1;\n");
      const realRoot = yield* fs.realPath(root);
      // Git as the repository has it: .env is ignored, new.ts is an untracked file of the diff.
      const shown = new Set(["new.ts"]);
      const stdout = (args: ReadonlyArray<string>) => {
        if (args[0] === "rev-parse") return `${realRoot}\n`;
        if (args[0] === "ls-files") {
          const asked = String(args.at(-1)).replace(":(top,literal)", "");
          return shown.has(asked) ? `${asked}\0` : "";
        }
        throw new Error(`unexpected git ${args.join(" ")}`);
      };
      const files = makeGitReviewFiles({
        fileSystem: fs,
        path,
        runGitStdout: (_operation: string, _cwd: string, args: ReadonlyArray<string>) =>
          Effect.sync(() => stdout(args)),
        executeGit: () => Effect.die("unexpected git show"),
      } as unknown as GitProcess);
      const ask = (newPath: string) =>
        Effect.result(
          files.getReviewDiffFileContents({
            cwd: root,
            sourceKind: "working-tree",
            changeType: "new",
            baseRef: null,
            headRef: null,
            oldPath: newPath,
            newPath,
          }),
        );

      const ignored = yield* ask(".env");
      assert(Result.isFailure(ignored));
      expect(ignored.failure.detail).toBe("Diff file '.env' is not part of the diff.");
      expect(JSON.stringify(ignored.failure)).not.toContain("secret");

      expect(yield* ask("new.ts")).toEqual(
        Result.succeed({ oldContents: "", newContents: "export const x = 1;\n" }),
      );
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/workspace/WorkspaceFileSystem.ts | if (!withinRoot(realTarget)) { → if (false) {
it.effect(
  "WS-NOFOLLOW: A workspace save through a symlink out of the root, the file's own or a folder's on its way, is refused and the file outside keeps its contents, while a link to a file inside the root saves to that file",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { root, outside, base } = yield* scopedDisk;
      yield* fs.writeFileString(path.join(outside, "authorized_keys"), "kept\n");
      yield* fs.symlink(path.join(outside, "authorized_keys"), path.join(root, "notes.md"));
      yield* fs.symlink(outside, path.join(root, "linked"));
      const save = (relativePath: string) =>
        Effect.result(
          Effect.flatMap(WorkspaceFileSystem.WorkspaceFileSystem, (files) =>
            files.writeFile({ cwd: root, relativePath, contents: "planted\n" }),
          ),
        ).pipe(Effect.provide(workspaceFileSystemLayer(root, base, [])));

      expect(failureTag(yield* save("notes.md"))).toBe("WorkspaceFilePathEscapeError");
      expect(failureTag(yield* save("linked/authorized_keys"))).toBe(
        "WorkspaceFilePathEscapeError",
      );
      expect(failureTag(yield* save("linked/deeper/new.md"))).toBe("WorkspaceFilePathEscapeError");
      expect(yield* fs.readFileString(path.join(outside, "authorized_keys"))).toBe("kept\n");
      expect(yield* fs.exists(path.join(outside, "deeper"))).toBe(false);

      yield* fs.makeDirectory(path.join(root, "docs"));
      yield* fs.writeFileString(path.join(root, "docs", "AGENTS.md"), "old\n");
      yield* fs.symlink(path.join(root, "docs", "AGENTS.md"), path.join(root, "CLAUDE.md"));
      expect(failureTag(yield* save("CLAUDE.md"))).toBe("Success");
      expect(yield* fs.readFileString(path.join(root, "docs", "AGENTS.md"))).toBe("planted\n");
      expect(yield* fs.readLink(path.join(root, "CLAUDE.md"))).toBe(
        path.join(root, "docs", "AGENTS.md"),
      );
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/workspace/WorkspaceFileSystem.ts | if (!ifRevisions.includes(onDisk) && → if (ifRevisions.includes(onDisk) &&
it.effect(
  "WS-TYPEDOVER: A save that names the text it was typed over writes only over that text or the text it saves, keeping the file's BOM, and a file holding other text, or one that is gone, is refused and left as it is; breaks: typing in an open file overwrites what the agent wrote to it",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { root, base } = yield* scopedDisk;
      const file = path.join(root, "notes.md");
      const onDisk = Effect.map(fs.readFile(file), (bytes) => Buffer.from(bytes).toString("utf8"));
      const save = (contents: string, typedOver: string) =>
        Effect.result(
          Effect.flatMap(WorkspaceFileSystem.WorkspaceFileSystem, (files) =>
            files.writeFile({
              cwd: root,
              relativePath: "notes.md",
              contents,
              ifRevisions: [fileTextRevision(typedOver)],
            }),
          ),
        ).pipe(Effect.provide(workspaceFileSystemLayer(root, base, [])));

      yield* fs.writeFileString(file, "\uFEFFfirst\n");
      expect(failureTag(yield* save("mine\n", "first\n"))).toBe("Success");
      expect(yield* onDisk).toBe("\uFEFFmine\n");
      // The agent wrote in between: the next save, typed over "mine", is refused.
      yield* fs.writeFileString(file, "agent\n");
      expect(failureTag(yield* save("mine, more\n", "mine\n"))).toBe("WorkspaceFileChangedError");
      expect(yield* onDisk).toBe("agent\n");
      // A save whose text is there already went through before its answer was lost.
      expect(failureTag(yield* save("agent\n", "mine\n"))).toBe("Success");
      yield* fs.remove(file);
      expect(failureTag(yield* save("mine\n", "agent\n"))).toBe("WorkspaceFileChangedError");
      expect(yield* fs.exists(file)).toBe(false);
    }).pipe(Effect.provide(NodeServices.layer)),
);

const projectReview = (root: string, base: string) =>
  ReviewService.ReviewService.pipe(
    Effect.provide(
      ReviewService.layer.pipe(
        Layer.provide(Layer.mock(VcsDriverRegistry.VcsDriverRegistry)({})),
        Layer.provide(Layer.mock(GitVcsDriver.GitVcsDriver)({})),
        Layer.provide(ServerConfig.layerTest(root, base)),
      ),
    ),
  );

// witness: apps/server/src/workspace/registerWorkspaceRpc.ts | opens ? read : Effect.fail(refused(OUTSIDE_FOLDER)), → read,
it.effect(
  "WS-READBOUND: Another person's list, search and read of a Mate's files stay inside its project, a link that leads out of it counted as out, and the Mate's operator reads any folder; breaks: a colleague can no longer open the project's files, or another person's reads leave the project",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { root, outside, base } = yield* scopedDisk;
      yield* fs.makeDirectory(path.join(root, "app"));
      yield* fs.writeFileString(path.join(root, "app", "note.txt"), "canary inside\n");
      yield* fs.writeFileString(path.join(outside, "note.txt"), "canary outside\n");
      yield* fs.symlink(outside, path.join(root, "linked"));
      yield* fs.symlink(path.join(outside, "note.txt"), path.join(root, "linked.txt"));
      const review = yield* projectReview(root, base);
      const files = yield* Layer.build(
        WorkspaceFileSystem.layer.pipe(
          Layer.provideMerge(WorkspaceEntries.layer),
          Layer.provide(WorkspacePaths.layer),
          Layer.provide(ServerConfig.layerTest(root, base)),
        ),
      );
      // A path that is not there is where its folder leads.
      expect(yield* review.workspaceBound(path.join(root, "app", "gone.txt"))).toBe(true);
      expect(yield* review.workspaceBound(path.join(root, "linked", "gone.txt"))).toBe(false);
      let reach = mateReach({ conversation: "reads", role: "BASIC_USER" });
      const asks = Effect.sync(() => reach);
      const calls = registerWorkspaceRpc({
        workspaceEntries: Context.get(files, WorkspaceEntries.WorkspaceEntries),
        workspaceFileSystem: Context.get(files, WorkspaceFileSystem.WorkspaceFileSystem),
        threadFileWrites: undefined,
        projectionSnapshotQuery: {} as never,
        admit: (_method, effect) => effect,
        reach: asks,
        opensFolder: callerFolders(asks, review),
      });
      // Each call's answer, as the files' names it holds; "refused" where it holds none.
      const said = <A, E>(call: Effect.Effect<A, E>, names: (answer: A) => ReadonlyArray<string>) =>
        call.pipe(
          Effect.map(names),
          Effect.orElseSucceed(() => "refused" as const),
        );
      const answers = (cwd: string) =>
        Effect.all({
          list: said(calls[WS_METHODS.projectsListEntries]({ cwd }) as never, namesOf),
          entries: said(
            calls[WS_METHODS.projectsSearchEntries]({ cwd, query: "note", limit: 20 }) as never,
            namesOf,
          ),
          contents: said(
            calls[WS_METHODS.projectsSearchContents]({
              cwd,
              query: "canary",
              limit: 20,
            } as never) as never,
            (answer) => [JSON.stringify(answer).includes("canary") ? "found" : "nothing"],
          ),
          read: said(
            calls[WS_METHODS.projectsReadFile]({ cwd, relativePath: "note.txt" }) as never,
            (answer: { readonly contents: string }) => [answer.contents.trim()],
          ),
        });
      const refused = { list: "refused", entries: "refused", contents: "refused", read: "refused" };

      expect(yield* answers(path.join(root, "app"))).toEqual({
        list: ["note.txt"],
        entries: ["note.txt"],
        contents: ["found"],
        read: ["canary inside"],
      });
      for (const cwd of [outside, path.join(root, "linked"), path.join(root, "..", "outside"), "~"])
        expect(yield* answers(cwd)).toEqual(refused);
      // The project's own list and search do not walk a link out of it.
      const whole = yield* answers(root);
      expect(whole.entries).toEqual(["app/note.txt"]);
      expect(whole.list).not.toContain("linked/note.txt");
      expect(
        JSON.stringify(
          yield* calls[WS_METHODS.projectsSearchContents]({
            cwd: root,
            query: "canary",
            limit: 20,
          } as never),
        ),
      ).not.toContain("outside");

      // A disk that does not answer is a failed operation, never "outside the project".
      const silent = registerWorkspaceRpc({
        workspaceEntries: { list: () => Effect.die("read") } as never,
        workspaceFileSystem: { readFile: () => Effect.die("read") } as never,
        threadFileWrites: undefined,
        projectionSnapshotQuery: {} as never,
        admit: (_method, effect) => effect,
        reach: asks,
        opensFolder: callerFolders(asks, {
          workspaceBound: (cwd) =>
            Effect.fail(
              new VcsRepositoryDetectionError({ operation: "realPath", cwd, detail: "no answer" }),
            ),
        }),
      });
      const failureOf = <A, E extends { readonly failure?: string | undefined }>(
        call: Effect.Effect<A, E>,
      ) => Effect.map(Effect.flip(call), (error) => error.failure);
      expect(
        yield* failureOf(
          silent[WS_METHODS.projectsReadFile]({ cwd: root, relativePath: "app/note.txt" }),
        ),
      ).toBe("operation_failed");
      expect(yield* failureOf(silent[WS_METHODS.projectsListEntries]({ cwd: root }))).toBe(
        "workspace_root_stat_failed",
      );

      reach = mateReach({ conversation: "operates", role: "BASIC_USER" });
      expect((yield* answers(outside)).read).toEqual(["canary outside"]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

const namesOf = (answer: { readonly entries: ReadonlyArray<{ readonly path: string }> }) =>
  answer.entries.map((entry) => entry.path);

// witness: apps/server/src/vcs/registerVcsRpc.ts | opens ? read : Effect.fail(outsideRefused(operation, command, cwd)), → read,
it.effect(
  "WS-STATUSBOUND: Another person's Git status, its refresh and its refs of a folder outside the project are refused before anything is read, and those of one inside answer; the Mate's operator reads both; breaks: another person's Git reads leave the project, or a colleague can no longer follow the project's own",
  () =>
    Effect.gen(function* () {
      const { root, outside, base } = yield* scopedDisk;
      const asked: Array<string> = [];
      const ask = (name: string) => (input: { readonly cwd: string } | string) => {
        asked.push(`${name} ${typeof input === "string" ? input : input.cwd}`);
      };
      const review = yield* projectReview(root, base);
      const callsOf = (reach: MateReach) => {
        const calls = registerVcsRpc({
          review,
          vcsStatusBroadcaster: {
            streamStatus: (input: { readonly cwd: string }) => {
              ask("status")(input);
              return Stream.empty;
            },
            refreshStatus: (cwd: string) => Effect.sync(() => ask("refresh")(cwd)),
          } as unknown as VcsStatusBroadcaster["Service"],
          gitCheckout: {
            listRefs: (input: { readonly cwd: string }) => Effect.sync(() => ask("refs")(input)),
          } as never,
          serverSettings: { getSettings: Effect.die("unused") } as never,
          admit: (_method, effect) => effect,
          opensFolder: callerFolders(Effect.succeed(reach), review),
        });
        return (cwd: string) =>
          Effect.forEach(
            [
              Stream.runDrain(calls[WS_METHODS.subscribeVcsStatus]({ cwd })),
              calls[WS_METHODS.vcsRefreshStatus]({ cwd }),
              calls[WS_METHODS.vcsListRefs]({ cwd }),
            ] as ReadonlyArray<Effect.Effect<unknown, { readonly _tag: string }>>,
            (call) => Effect.map(Effect.result(call), failureTag),
          );
      };
      const all = (cwd: string) => [`status ${cwd}`, `refresh ${cwd}`, `refs ${cwd}`];

      const colleague = callsOf(mateReach({ conversation: "reads", role: "BASIC_USER" }));
      expect(yield* colleague(outside)).toEqual(Array(3).fill("GitCommandError"));
      expect(asked).toEqual([]);
      expect(yield* colleague(root)).toEqual(Array(3).fill("Success"));
      expect(asked).toEqual(all(root));

      const operator = callsOf(mateReach({ conversation: "operates", role: "BASIC_USER" }));
      yield* operator(outside);
      expect(asked).toEqual([...all(root), ...all(outside)]);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/vcs/registerVcsRpc.ts | (inside) => (inside ? Effect.never : Effect.fail(outsideRefused(...read))), → () => Effect.never,
it.effect(
  "WS-STATUSDEMOTED: A status stream of a folder outside the project ends once its caller no longer operates the Mate, and one inside stays open; breaks: a former owner's reads leave the project after the hand-over, or a colleague's changed-file marks stop at every hand-over",
  () =>
    Effect.gen(function* () {
      const { root, outside } = yield* scopedDisk;
      const handedOver = yield* Deferred.make<void>();
      // The roots are the workspace alone here.
      const review = {
        workspaceBound: (cwd: string) => Effect.succeed(cwd === root),
      } as unknown as ReviewService.ReviewService["Service"];
      const subscribe = registerVcsRpc({
        review,
        vcsStatusBroadcaster: {
          streamStatus: () => Stream.never,
        } as unknown as VcsStatusBroadcaster["Service"],
        gitCheckout: {} as never,
        serverSettings: { getSettings: Effect.die("unused") } as never,
        admit: (_method, effect) => effect,
        opensFolder: () => Effect.succeed(true),
        operateLost: Deferred.await(handedOver),
      })[WS_METHODS.subscribeVcsStatus];
      const outsideStream = yield* Effect.forkChild(
        Effect.result(Stream.runDrain(subscribe({ cwd: outside }))),
      );
      const insideStream = yield* Effect.forkChild(
        Effect.result(Stream.runDrain(subscribe({ cwd: root }))),
      );
      yield* TestClock.adjust("1 second");
      expect(outsideStream.pollUnsafe()).toBeUndefined();

      yield* Deferred.succeed(handedOver, undefined);
      const ended = yield* Effect.raceFirst(
        Effect.map(Fiber.join(outsideStream), failureTag),
        Effect.as(TestClock.adjust("1 minute"), "still open"),
      );
      expect(ended).toBe("GitCommandError");
      expect(insideStream.pollUnsafe()).toBeUndefined();
    }).pipe(Effect.provide(NodeServices.layer)),
);
