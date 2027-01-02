// @effect-diagnostics nodeBuiltinImport:off -- a scratch repository is set up with plain Git and files.
// The crew's scripts on a real Git, in a scratch repository with faults put in: every state a file
// can be in by every step that could remove it. It starts Git, so it is the suite's.
import { expect, it } from "@effect/vitest";
import { crewOwnerId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll } from "vite-plus/test";

import { ZeropsCli } from "../ZeropsCli.ts";
import { VcsProcess } from "../../vcs/VcsProcess.ts";
import { ZeropsRepositorySource } from "../ZeropsRepositorySource.ts";
import { make as makeWorkingCopy } from "../ZeropsWorkingCopy.ts";
import { CrewChecks, make as makeChecks } from "./CrewChecks.ts";
import { CrewIntegration, make as makeIntegration } from "./CrewIntegration.ts";
import { CrewShell, makeCrewShell } from "./CrewShell.ts";
import { CrewStore, type CrewLaneRow } from "./CrewStore.ts";
import { CrewWorkspace, make as makeWorkspace } from "./CrewWorkspace.ts";
import { makeCopyHolds } from "./engine/copyHolds.ts";
import { makeRecover } from "./engine/effects/recover.ts";

const { execFileSync, spawnSync } = NodeChildProcess;
const { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = NodeFS;
const { join } = NodePath;

const COPY = ".crew/one-ada";
const BRANCH = "refs/heads/crew/one-ada";
const SAVED = "refs/t3/crew/saved/one-ada";
const KEY = { crew: "one", handle: "ada" };
const ATTEMPT = {
  run: "r1",
  assignment: "t1",
  attempt: 1,
  laneAssignments: ["t1"],
  abortMerge: true,
};

/** Programs before the real ones on the scripts' PATH; each fails or ends the script once its flag file stands. */
const SHIMS: Record<string, string> = {
  timeout: 'shift 3\nexec "$@"',
  mktemp:
    'if [ -e "$FAULTS/no-temp" ]; then rm "$FAULTS/no-temp"; exit 1; fi\nexec "$REAL_mktemp" "$@"',
  tar: 'case "$1" in -x*) [ ! -e "$FAULTS/full-disk" ] || exit 2 ;; esac\nexec "$REAL_tar" "$@"',
  mv: 'if [ -e "$FAULTS/full-disk" ]; then echo "mv: No space left on device" >&2; exit 1; fi\nexec "$REAL_mv" "$@"',
  git:
    'case "$*" in *"merge-tree --write-tree"*) if [ -e "$FAULTS/old-git" ]; then echo "fatal: unknown rev --write-tree" >&2; exit 128; fi ;; esac\n' +
    '"$REAL_git" "$@"; code=$?\n' +
    'case "$*" in *"worktree add"*) if [ -e "$FAULTS/killed-after-add" ]; then rm "$FAULTS/killed-after-add"; kill -9 0; fi\n' +
    'if [ -e "$FAULTS/place-taken" ]; then rm "$FAULTS/place-taken"; mkdir -p .crew/one-ada; echo late words > .crew/one-ada/late.txt; fi ;; esac\n' +
    "exit $code",
};

/** A repository with one copy of the crew, the crew's modules over it, and a row in memory. */
const world = Effect.gen(function* () {
  const base = NodeFS.realpathSync(NodeFS.mkdtempSync(join(NodeOS.tmpdir(), "t3-crew-keeps-")));
  const repo = join(base, "repo");
  const faults = join(base, "faults");
  const programs = join(base, "programs");
  const temp = join(base, "tmp");
  for (const directory of [repo, faults, programs, temp]) mkdirSync(directory);
  const real = Object.fromEntries(
    Object.keys(SHIMS)
      .filter((name) => name !== "timeout")
      .map((name) => [
        `REAL_${name}`,
        execFileSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim(),
      ]),
  );
  for (const [name, body] of Object.entries(SHIMS))
    writeFileSync(join(programs, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const env = {
    ...process.env,
    ...real,
    PATH: `${programs}:${process.env.PATH}`,
    FAULTS: faults,
    TMPDIR: temp,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    // The suite's own settings ignore the executable bit, which a deploy must not.
    GIT_CONFIG_COUNT: "0",
  };
  const git = (...args: ReadonlyArray<string>) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
      cwd: repo,
      env,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  const put = (path: string, text: string) => {
    mkdirSync(NodePath.dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const read = (path: string) =>
    existsSync(join(repo, path)) ? readFileSync(join(repo, path), "utf8") : "gone";
  const commit = (files: Record<string, string>, message: string) => {
    for (const [path, text] of Object.entries(files)) put(path, text);
    git("add", "-f", "--", ...Object.keys(files));
    git("commit", "-q", "-m", message);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q", "-b", "main", ".");
  const start = commit({ "a.txt": "a\n", "b.txt": "b\n", ".gitignore": "*.env\n" }, "start");
  /** Your tree's next head, with the tree itself back at start: what a fetch brings. */
  const coming = (files: Record<string, string>) => {
    const head = commit(files, "coming");
    git("reset", "-q", "--hard", start);
    git("update-ref", "refs/remotes/origin/draft", head);
    return head;
  };

  const rows = new Map<string, CrewLaneRow>();
  const before: Array<(script: string) => void> = [];
  /** Names the container the host runs in, as its boot mark does. */
  const container = join(base, "container");
  writeFileSync(container, "one\n");
  const shell = makeCrewShell({
    known: Effect.succeed([
      {
        host: "appdev",
        mountPath: repo,
        remotePath: repo,
        identity: { projectId: "p", serviceId: "s" },
      },
    ]),
    mounted: Effect.succeed({ _tag: "available", repositories: [] }),
    observe: () => Effect.die("the host is verified"),
    runner: {
      // The line ssh would run there, run here.
      run: (input) =>
        Effect.sync(() => {
          const line = input.args.at(-1)!;
          before.shift()?.(line);
          const ran = spawnSync(
            "sh",
            [
              "-c",
              line
                .replaceAll("/proc/sys/kernel/random/boot_id", container)
                .replaceAll("/proc/1/stat", "/dev/null"),
            ],
            {
              cwd: repo,
              env: { ...env, projectId: "p", serviceId: "s" },
              encoding: "utf8",
              detached: true,
            } as NodeChildProcess.SpawnSyncOptionsWithStringEncoding,
          );
          return { stdout: ran.stdout, stderr: ran.stderr, code: ran.status ?? 137 } as never;
        }),
    },
  });
  const store = {
    getLane: (_crew: string, lane: string) =>
      Effect.sync(() => Option.fromNullishOr(rows.get(lane))),
    requireLane: (_crew: string, lane: string) => Effect.sync(() => rows.get(lane)!),
    lanesOnHost: () => Effect.sync(() => [...rows.values()]),
    putLane: (row: CrewLaneRow) => Effect.sync(() => void rows.set(row.lane, row)),
    deleteLane: (_crew: string, lane: string) => Effect.sync(() => void rows.delete(lane)),
    updateLane: (_crew: string, lane: string, next: (row: CrewLaneRow) => CrewLaneRow) =>
      Effect.sync(() => void rows.set(lane, next(rows.get(lane)!))),
  };
  const over = <A, E, R>(made: Effect.Effect<A, E, R>) =>
    made.pipe(
      Effect.provideService(CrewShell, shell),
      Effect.provideService(CrewStore, store as never),
    );
  const checks = yield* over(makeChecks).pipe(
    Effect.provideService(ZeropsCli, { nodeHeap: () => Effect.succeed(null) } as never),
  );
  const workspace = yield* over(makeWorkspace).pipe(
    Effect.provideService(CrewChecks, checks),
    Effect.provideService(FileSystem.FileSystem, { exists: () => Effect.succeed(true) } as never),
  );
  const integration = yield* over(makeIntegration);
  return {
    repo,
    env,
    temp,
    git,
    put,
    read,
    commit,
    coming,
    start,
    rows,
    before,
    shell,
    replaceContainer: () => writeFileSync(container, "two\n"),
    fault: (name: string) => writeFileSync(join(faults, name), ""),
    mend: (name: string) => NodeFS.rmSync(join(faults, name), { force: true }),
    checks: checks as CrewChecks["Service"],
    workspace: workspace as Effect.Success<typeof makeWorkspace>,
    integration: integration as Effect.Success<typeof makeIntegration>,
  };
});
type World = Effect.Success<typeof world>;

const seated = Effect.gen(function* () {
  const w = yield* world;
  yield* w.workspace.create({ ...KEY, host: "appdev" } as never);
  return w;
});

/** The step's answer in a word, its failure's words where it stopped. */
const said = (step: Effect.Effect<unknown, { readonly message: string }>) =>
  Effect.match(step, {
    onFailure: (error) => `failed: ${error.message}`,
    onSuccess: (value) => {
      const answer = value as { readonly kind?: string; readonly _tag?: string } | undefined;
      return answer?.kind ?? answer?._tag ?? "done";
    },
  });

/** Every text any ref of the repository or any file beside it still holds. */
const somewhere = (w: World, text: string): boolean => {
  const objects = w.git("rev-list", "--objects", "--all").split("\n");
  const blobs = objects.map((line) => line.split(" ")[0] ?? "").filter((id) => id !== "");
  const kept = spawnSync("git", ["cat-file", "--batch"], {
    cwd: w.repo,
    input: `${blobs.join("\n")}\n`,
    encoding: "utf8",
  }).stdout.includes(text);
  const standing = spawnSync(
    "grep",
    ["-rqF", "--exclude-dir=.git", "--exclude-dir=objects", text, w.repo],
    { encoding: "utf8" },
  );
  return kept || standing.status === 0;
};

const fetchNothing = () => Effect.succeed({ outcome: "refused", detail: "no fetch" } as never);
const place = (w: World, head: string) =>
  w.integration.placeTree(
    "appdev",
    { draft: { branch: "draft", head }, landed: [] } as never,
    fetchNothing as never,
  );

/** The tree's save before a deploy, then the deploy: \`.crew/\` is gone, \`.git\` stays. */
const deploy = (w: World) => {
  execFileSync(join(w.repo, ".git/t3-crew-save"), { cwd: w.repo, env: w.env });
  NodeFS.rmSync(join(w.repo, ".crew"), { recursive: true });
};
const saves = (w: World) =>
  spawnSync(join(w.repo, ".git/t3-crew-save"), {
    cwd: w.repo,
    env: w.env,
    encoding: "utf8",
  });
const check = (w: World, command: string) =>
  w.checks.run({ host: "appdev", lane: KEY, kind: "check", command });
const recover = (w: World) => w.workspace.recover("appdev", "one", [{ handle: "ada" }] as never);

/** Your tree put on a new task's branch, and whether it was left where it stood. */
const heldFor = (w: World, beforeCheckout: () => void = () => {}) =>
  Effect.gen(function* () {
    const copies = yield* makeWorkingCopy.pipe(
      Effect.provideService(FileSystem.FileSystem, {
        exists: () => Effect.succeed(true),
      } as never),
      Effect.provideService(ZeropsRepositorySource, {
        list: Effect.succeed({
          _tag: "available",
          repositories: [{ host: "appdev", mountPath: w.repo, remotePath: w.repo }],
        }),
      } as never),
      Effect.provideService(VcsProcess, {
        run: (input: {
          command: string;
          args: ReadonlyArray<string>;
          allowNonZeroExit?: boolean;
        }) =>
          Effect.suspend(() => {
            if (input.command !== "git") return Effect.succeed({ exitCode: 0, stdout: "" });
            if (input.args[0] === "checkout") beforeCheckout();
            const ran = spawnSync(
              "git",
              ["-c", "user.name=t", "-c", "user.email=t@example.com", ...input.args],
              { cwd: w.repo, encoding: "utf8" },
            );
            return ran.status === 0 || input.allowNonZeroExit === true
              ? Effect.succeed({ exitCode: ran.status, stdout: ran.stdout })
              : Effect.fail({ message: ran.stderr });
          }),
      } as never),
    );
    const { missed } = yield* copies.hold("t1", { kind: "main" });
    return missed.length === 1 ? "left as it was" : "moved";
  });

interface Cell {
  readonly id: string;
  readonly state: string;
  readonly event: string;
  /** What the step answers, and that the file is as it was. */
  readonly answer: string;
  readonly play: Effect.Effect<string, { readonly message: string }>;
}

const cells: ReadonlyArray<Cell> = [
  {
    id: "TREE-PREFLIGHT",
    state: "untracked file the head adds",
    event: "your tree's move stops before Git starts",
    answer: "failed, mine",
    play: Effect.gen(function* () {
      const w = yield* world;
      const head = w.coming({ "note.txt": "theirs\n", "a.txt": "theirs\n" });
      w.put("note.txt", "mine\n");
      w.before.push(
        () => {},
        () => w.fault("no-temp"),
      );
      const answer = yield* said(place(w, head));
      return `${answer.split(":")[0]}, ${w.read("note.txt").trim()}`;
    }),
  },
  {
    id: "TREE-EDIT",
    state: "tracked file edited after the read",
    event: "your tree's move stops before Git starts",
    answer: "failed, mine",
    play: Effect.gen(function* () {
      const w = yield* world;
      const head = w.coming({ "a.txt": "theirs\n" });
      w.before.push(
        () => {},
        () => {
          w.put("a.txt", "mine\n");
          w.fault("no-temp");
        },
      );
      const answer = yield* said(place(w, head));
      return `${answer.split(":")[0]}, ${w.read("a.txt").trim()}`;
    }),
  },
  {
    id: "TREE-IGNORED",
    state: "ignored file the head adds",
    event: "your tree moves to a new head",
    answer: "holds-work, mine",
    play: Effect.gen(function* () {
      const w = yield* world;
      const head = w.coming({ "local.env": "theirs\n" });
      w.put("local.env", "mine\n");
      const answer = yield* said(place(w, head));
      return `${answer}, ${w.read("local.env").trim()}`;
    }),
  },
  {
    id: "TREE-CLEAR",
    state: "nothing in the way",
    event: "your tree moves to a new head",
    answer: "fast-forwarded, theirs",
    play: Effect.gen(function* () {
      const w = yield* world;
      const head = w.coming({ "note.txt": "theirs\n" });
      const answer = yield* said(place(w, head));
      return `${answer}, ${w.read("note.txt").trim()}`;
    }),
  },
  {
    id: "MERGEIN-IGNORED",
    state: "ignored file your tree adds",
    event: "your tree is merged into a copy",
    answer: "failed, mine",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/local.env`, "mine\n");
      w.commit({ "local.env": "theirs\n" }, "main moved");
      const answer = yield* said(w.integration.mergeIn(KEY));
      expect(answer).toContain("local.env");
      return `${answer.split(":")[0]}, ${w.read(`${COPY}/local.env`).trim()}`;
    }),
  },
  {
    id: "MERGEIN-OLDGIT-IGNORED",
    state: "ignored file your tree adds, Git writes no merge's tree",
    event: "your tree is merged into a copy",
    answer: "failed, mine",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.fault("old-git");
      w.put(`${COPY}/local.env`, "mine\n");
      w.commit({ "local.env": "theirs\n" }, "main moved");
      const answer = yield* said(w.integration.mergeIn(KEY));
      expect(answer).toContain("local.env");
      return `${answer.split(":")[0]}, ${w.read(`${COPY}/local.env`).trim()}`;
    }),
  },
  {
    // The merge's tree says this itself; without one, what the sides share does.
    id: "MERGEIN-OLDGIT-UNTRACKED",
    state:
      "file the copy stopped tracking and keeps, unchanged in your tree, Git writes no merge's tree",
    event: "your tree is merged into a copy",
    answer: "merged, mine",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.fault("old-git");
      w.git("-C", COPY, "rm", "-q", "--cached", "a.txt");
      w.git(
        "-C",
        COPY,
        "-c",
        "user.name=Zerops Mate Crew",
        "-c",
        "user.email=crew@zerops.io",
        "commit",
        "-qm",
        "no longer tracked",
      );
      w.rows.set("ada", { ...w.rows.get("ada")!, recordedTip: w.git("rev-parse", BRANCH) });
      w.put(`${COPY}/a.txt`, "mine\n");
      w.commit({ "note.txt": "theirs\n" }, "main moved");
      const answer = yield* said(w.integration.mergeIn(KEY));
      return `${answer.split(":")[0]}, ${w.read(`${COPY}/a.txt`).trim()}`;
    }),
  },
  {
    id: "MERGEIN-OLDGIT-CLEAR",
    state: "nothing in the way, Git writes no merge's tree",
    event: "your tree is merged into a copy",
    answer: "merged, theirs",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.fault("old-git");
      w.commit({ "note.txt": "theirs\n" }, "main moved");
      const answer = yield* said(w.integration.mergeIn(KEY));
      return `${answer.split(":")[0]}, ${w.read(`${COPY}/note.txt`).trim()}`;
    }),
  },
  {
    id: "LAND-IGNORED",
    state: "ignored file the task adds",
    event: "a task lands in your tree",
    answer: "refused, mine",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/.gitignore`, "");
      w.put(`${COPY}/local.env`, "theirs\n");
      w.git("-C", COPY, "add", "-A");
      w.git(
        "-C",
        COPY,
        "-c",
        "user.name=Zerops Mate Crew",
        "-c",
        "user.email=crew@zerops.io",
        "commit",
        "-qm",
        "task",
      );
      w.rows.set("ada", { ...w.rows.get("ada")!, recordedTip: w.git("rev-parse", BRANCH) });
      w.put("local.env", "mine\n");
      const answer = yield* said(
        w.integration.land({ ...KEY, assignment: "t1", title: "Task" } as never),
      );
      return `${answer}, ${w.read("local.env").trim()}`;
    }),
  },
  {
    id: "FOLLOW-LATE",
    state: "file edited after the read",
    event: "a copy follows your tree",
    answer: "mine",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.commit({ "a.txt": "theirs\n" }, "main moved");
      w.before.push(
        () => {},
        () => w.put(`${COPY}/a.txt`, "mine\n"),
      );
      yield* said(w.workspace.followTree("appdev"));
      return w.read(`${COPY}/a.txt`).trim();
    }),
  },
  {
    id: "DISPATCH-LATE",
    state: "file edited after the read",
    event: "a task starts in a copy",
    answer: "mine",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.commit({ "a.txt": "theirs\n" }, "main moved");
      w.before.push(
        () => {},
        () => w.put(`${COPY}/a.txt`, "mine\n"),
      );
      yield* said(w.workspace.prepareDispatch(KEY));
      return w.read(`${COPY}/a.txt`).trim();
    }),
  },
  {
    id: "DISPATCH-CLEAR",
    state: "nothing in the way",
    event: "a task starts in a copy",
    answer: "ready, theirs",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.commit({ "a.txt": "theirs\n" }, "main moved");
      const answer = yield* said(w.workspace.prepareDispatch(KEY));
      return `${answer}, ${w.read(`${COPY}/a.txt`).trim()}`;
    }),
  },
  {
    id: "ASIDE-LATE",
    state: "file edited after the read",
    event: "an attempt is kept aside",
    answer: "kept",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/a.txt`, "first\n");
      w.before.push(
        () => {},
        () => {},
        () => w.put(`${COPY}/a.txt`, "late words\n"),
      );
      yield* said(w.workspace.keepAndReset(KEY, ATTEMPT as never));
      const answer = yield* said(w.workspace.keepAndReset(KEY, ATTEMPT as never));
      return somewhere(w, "late words") ? answer.replace("done", "kept") : "lost";
    }),
  },
  {
    id: "ASIDE-IGNORED",
    state: "ignored file the first commit holds",
    event: "an attempt is kept aside",
    answer: "failed, mine",
    play: Effect.gen(function* () {
      const w = yield* world;
      w.commit({ "data.env": "old\n" }, "tracked");
      yield* w.workspace.create({ ...KEY, host: "appdev" } as never);
      w.git("-C", COPY, "rm", "-q", "data.env");
      yield* w.workspace.commitTurn(KEY, { assignment: "t1", turn: 1 } as never);
      w.put(`${COPY}/data.env`, "mine\n");
      const answer = yield* said(w.workspace.keepAndReset(KEY, ATTEMPT as never));
      return `${answer.split(":")[0]}, ${w.read(`${COPY}/data.env`).trim()}`;
    }),
  },
  {
    id: "ASIDE-MERGE",
    state: "a merge half resolved",
    event: "an attempt is kept aside",
    answer: "kept",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/a.txt`, "copy\n");
      yield* w.workspace.commitTurn(KEY, { assignment: "t1", turn: 1 } as never);
      w.commit({ "a.txt": "tree\n" }, "main moved");
      expect(yield* said(w.integration.mergeIn(KEY))).toBe("conflict");
      w.put(`${COPY}/a.txt`, "both resolved\n");
      yield* said(w.workspace.keepAndReset(KEY, ATTEMPT as never));
      return somewhere(w, "both resolved") ? "kept" : "lost";
    }),
  },
  {
    id: "CHECK-FULL",
    state: "file not committed yet",
    event: "a check ends on a full disk",
    answer: "failed, kept",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/new.txt`, "new words\n");
      const answer = yield* said(check(w, 'touch "$FAULTS/full-disk"'));
      return `${answer}, ${somewhere(w, "new words") ? "kept" : "lost"}`;
    }),
  },
  {
    id: "CHECK-KILLED",
    state: "file not committed yet",
    event: "a check is killed, the next step commits",
    answer: "committed, new words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/new dir/new.txt`, "new words\n");
      yield* said(check(w, "kill -9 0"));
      const answer = yield* said(
        w.workspace.commitTurn(KEY, { assignment: "t1", turn: 1 } as never),
      );
      return `${answer}, ${w.read(`${COPY}/new dir/new.txt`).trim()}`;
    }),
  },
  {
    id: "CHECK-DEPLOY",
    state: "file not committed yet",
    event: "a check is killed, then a deploy and its recovery",
    answer: "recovered, new words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/new.txt`, "new words\n");
      yield* said(check(w, "kill -9 0"));
      deploy(w);
      const answer = yield* said(recover(w));
      return `${answer}, ${w.read(`${COPY}/new.txt`).trim()}`;
    }),
  },
  {
    id: "CHECK-CLASH",
    state: "file not committed yet",
    event: "a check writes a file of its name",
    answer: "passed, new words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/new.txt`, "new words\n");
      const answer = yield* said(check(w, "echo output > new.txt"));
      return `${answer}, ${w.read(`${COPY}/new.txt`).trim()}`;
    }),
  },
  {
    id: "CHECK-CLEAR",
    state: "file not committed yet",
    event: "a check passes",
    answer: "passed, unseen by the check, new words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/new.txt`, "new words\n");
      const answer = yield* said(check(w, "[ ! -e new.txt ]"));
      const left = readdirSync(join(w.repo, ".crew"));
      expect(left).toEqual(["one-ada"]);
      return `${answer}, unseen by the check, ${w.read(`${COPY}/new.txt`).trim()}`;
    }),
  },
  {
    id: "SAVE-CUT",
    state: "work saved before a deploy",
    event: "its recovery is cut short and runs again",
    answer: "recovered, mine, new words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/a.txt`, "mine\n");
      w.put(`${COPY}/new.txt`, "new words\n");
      deploy(w);
      w.fault("killed-after-add");
      yield* said(recover(w));
      const answer = yield* said(recover(w));
      return `${answer}, ${w.read(`${COPY}/a.txt`).trim()}, ${w.read(`${COPY}/new.txt`).trim()}`;
    }),
  },
  {
    id: "SAVE-CLEAR",
    state: "work saved before a deploy",
    event: "its recovery",
    answer: "recovered, mine, save let go",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/a.txt`, "mine\n");
      deploy(w);
      const answer = yield* said(recover(w));
      const refs = w.git("for-each-ref", SAVED);
      return `${answer}, ${w.read(`${COPY}/a.txt`).trim()}, save ${refs === "" ? "let go" : "stands"}`;
    }),
  },
  {
    id: "SAVE-TWICE",
    state: "work saved before a deploy",
    event: "a recovery cut before the copy is at its place, a second deploy, a recovery",
    answer: "recovered, one, two",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/one.txt`, "one\n");
      w.put(`${COPY}/two.txt`, "two\n");
      deploy(w);
      w.fault("killed-after-add");
      yield* said(recover(w));
      expect(existsSync(join(w.repo, COPY))).toBe(false);
      deploy(w);
      const answer = yield* said(recover(w));
      return `${answer}, ${w.read(`${COPY}/one.txt`).trim()}, ${w.read(`${COPY}/two.txt`).trim()}`;
    }),
  },
  {
    id: "SAVE-REMOVED",
    state: "work saved before a deploy",
    event: "the crewmate is removed before the recovery",
    answer: "kept, held",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/new.txt`, "new words\n");
      deploy(w);
      const answer = yield* said(w.workspace.cleanup(KEY));
      return `${answer}, ${w.git("for-each-ref", SAVED) === "" ? "lost" : "held"}`;
    }),
  },
  {
    id: "BARE-RECOVER",
    state: "files where a copy without its Git link stood",
    event: "its recovery",
    answer: "recovered, new words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      deploy(w);
      w.put(`${COPY}/new.txt`, "new words\n");
      const answer = yield* said(recover(w));
      return `${answer}, ${w.read(`${COPY}/new.txt`).trim()}`;
    }),
  },
  {
    id: "SAVE-DELETED",
    state: "saved work changed since its recovery",
    event: "a second deploy, a recovery",
    answer: "recovered, short, gone",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/one.txt`, "short and more\n");
      w.put(`${COPY}/two.txt`, "two\n");
      deploy(w);
      yield* said(recover(w));
      w.put(`${COPY}/one.txt`, "short\n");
      NodeFS.rmSync(join(w.repo, COPY, "two.txt"));
      deploy(w);
      const answer = yield* said(recover(w));
      return `${answer}, ${w.read(`${COPY}/one.txt`).trim()}, ${w.read(`${COPY}/two.txt`).trim()}`;
    }),
  },
  {
    id: "SAVE-DISCARDED",
    state: "saved work of an attempt set aside since",
    event: "a second deploy, a recovery",
    answer: "recovered, a",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/a.txt`, "discarded\n");
      expect(saves(w).status).toBe(0);
      yield* w.workspace.commitTurn(KEY, { assignment: "t1", turn: 1 } as never);
      yield* w.workspace.keepAndReset(KEY, ATTEMPT as never);
      deploy(w);
      const answer = yield* said(recover(w));
      return `${answer}, ${w.read(`${COPY}/a.txt`).trim()}`;
    }),
  },
  {
    id: "SAVE-SHAPES",
    state: "a file where a directory was, a link, a program",
    event: "a deploy and its recovery",
    answer: "recovered, file, a.txt, program",
    play: Effect.gen(function* () {
      const w = yield* world;
      w.commit({ "kit/one.txt": "one\n", "run.sh": "run\n" }, "kit");
      yield* w.workspace.create({ ...KEY, host: "appdev" } as never);
      NodeFS.rmSync(join(w.repo, COPY, "kit"), { recursive: true });
      w.put(`${COPY}/kit`, "file\n");
      NodeFS.rmSync(join(w.repo, COPY, "b.txt"));
      NodeFS.symlinkSync("a.txt", join(w.repo, COPY, "b.txt"));
      NodeFS.chmodSync(join(w.repo, COPY, "run.sh"), 0o755);
      deploy(w);
      const answer = yield* said(recover(w));
      const link = NodeFS.readlinkSync(join(w.repo, COPY, "b.txt"));
      const mode = NodeFS.statSync(join(w.repo, COPY, "run.sh")).mode & 0o111;
      return `${answer}, ${w.read(`${COPY}/kit`).trim()}, ${link}, ${mode === 0 ? "text" : "program"}`;
    }),
  },
  {
    id: "CHECK-DEPLOY-CLASH",
    state: "file a killed check left aside, its name taken since",
    event: "a deploy",
    answer: "stopped, both kept; recovered, first words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/plan`, "first words\n");
      yield* said(check(w, "mkdir plan && echo second words > plan/two.txt && kill -9 0"));
      const saved = saves(w);
      expect(saved.stderr).toContain(".aside-one-ada");
      const kept = somewhere(w, "first words") && somewhere(w, "second words");
      NodeFS.renameSync(join(w.repo, COPY, "plan"), join(w.repo, "moved"));
      deploy(w);
      const answer = yield* said(recover(w));
      return `${saved.status === 0 ? "went on" : "stopped"}, ${kept ? "both kept" : "lost"}; ${answer}, ${w.read(`${COPY}/plan`).trim()}`;
    }),
  },
  {
    id: "CHECK-PROGRAM",
    state: "program not committed yet",
    event: "a check writes its text as a plain file",
    answer: "passed, program",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/run.sh`, "run\n");
      NodeFS.chmodSync(join(w.repo, COPY, "run.sh"), 0o755);
      const answer = yield* said(check(w, "echo run > run.sh"));
      const mode = NodeFS.statSync(join(w.repo, COPY, "run.sh")).mode & 0o111;
      return `${answer}, ${mode === 0 ? "text" : "program"}`;
    }),
  },
  {
    id: "ASIDE-NESTED",
    state: "edits in a repository inside the copy",
    event: "an attempt is kept aside",
    answer: "kept, inner edit",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.git("init", "-q", `${COPY}/inner`);
      w.put(`${COPY}/inner/i.txt`, "inner\n");
      w.git("-C", `${COPY}/inner`, "add", "-A");
      w.git("-C", `${COPY}/inner`, "commit", "-qm", "inner");
      yield* w.workspace.commitTurn(KEY, { assignment: "t0", turn: 1 } as never);
      w.rows.set("ada", { ...w.rows.get("ada")!, dispatchCommit: w.git("rev-parse", BRANCH) });
      w.put(`${COPY}/a.txt`, "attempt\n");
      w.put(`${COPY}/inner/i.txt`, "inner edit\n");
      const answer = yield* said(w.workspace.keepAndReset(KEY, ATTEMPT as never));
      return `${answer}, ${w.read(`${COPY}/inner/i.txt`).trim()}`;
    }),
  },
  {
    id: "TREE-PROGRAM",
    state: "the head's text made a program, not in Git",
    event: "your tree moves to a new head",
    answer: "holds-work, program",
    play: Effect.gen(function* () {
      const w = yield* world;
      const head = w.coming({ "run.env": "run\n" });
      w.put("run.env", "run\n");
      NodeFS.chmodSync(join(w.repo, "run.env"), 0o755);
      const answer = yield* said(place(w, head));
      const mode = NodeFS.statSync(join(w.repo, "run.env")).mode & 0o111;
      return `${answer}, ${mode === 0 ? "text" : "program"}`;
    }),
  },
  {
    id: "BARE-CREATE",
    state: "files where a copy stood, its branch gone",
    event: "the crewmate is seated again",
    answer: "created, new words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      yield* w.workspace.cleanup(KEY);
      w.put(`${COPY}/new.txt`, "new words\n");
      const answer = yield* said(w.workspace.create({ ...KEY, host: "appdev" } as never));
      return `${answer}, ${w.read(`${COPY}/new.txt`).trim()}`;
    }),
  },
  {
    id: "TREE-PREFIX",
    state: "untracked file, the beginning of the one the head adds",
    event: "your tree's move stops before Git starts",
    answer: "failed, stands",
    play: Effect.gen(function* () {
      const w = yield* world;
      const head = w.coming({ "note.txt": "theirs\n" });
      w.put("note.txt", "the");
      w.before.push(
        () => {},
        () => w.fault("no-temp"),
      );
      const answer = yield* said(place(w, head));
      return `${answer.split(":")[0]}, ${w.read("note.txt") === "the" ? "stands" : "gone"}`;
    }),
  },
  {
    id: "BARE-CLASH",
    state: "saved work and other files of its names where the copy stood",
    event: "its recovery, then again once they were moved",
    answer: "stopped, both kept; recovered, first words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/plan/notes.txt`, "first words\n");
      deploy(w);
      w.put(`${COPY}/plan`, "second words\n");
      const stopped = yield* said(recover(w));
      expect(stopped).toContain("plan/notes.txt");
      const kept = somewhere(w, "first words") && somewhere(w, "second words");
      NodeFS.renameSync(join(w.repo, COPY, "plan"), join(w.repo, "moved.txt"));
      const answer = yield* said(recover(w));
      return `${stopped.startsWith("failed") ? "stopped" : "went on"}, ${kept ? "both kept" : "lost"}; ${answer}, ${w.read(`${COPY}/plan/notes.txt`).trim()}`;
    }),
  },
  {
    id: "BARE-SAME",
    state: "saved work and the same bytes where the copy stood",
    event: "its recovery",
    answer: "recovered, mine",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/a.txt`, "mine\n");
      deploy(w);
      w.put(`${COPY}/a.txt`, "mine\n");
      NodeFS.chmodSync(join(w.repo, COPY, "a.txt"), 0o755);
      const answer = yield* said(recover(w));
      return `${answer}, ${w.read(`${COPY}/a.txt`).trim()}`;
    }),
  },
  {
    id: "PLACE-TAKEN",
    state: "saved work, files written to the copy's place as it is made",
    event: "its recovery, then again",
    answer: "stopped, save stands; recovered, mine, late words",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/a.txt`, "mine\n");
      deploy(w);
      w.fault("place-taken");
      const stopped = yield* said(recover(w));
      const save = w.git("for-each-ref", SAVED) === "" ? "gone" : "stands";
      const answer = yield* said(recover(w));
      return `${stopped.startsWith("failed") ? "stopped" : "went on"}, save ${save}; ${answer}, ${w.read(`${COPY}/a.txt`).trim()}, ${w.read(`${COPY}/late.txt`).trim()}`;
    }),
  },
  {
    id: "RECOVER-TWICE",
    state: "a copy another recovery made since the read",
    event: "its recovery",
    answer: "recovered, edited since",
    play: Effect.gen(function* () {
      const w = yield* seated;
      deploy(w);
      let made = false;
      w.before.push(
        () => {},
        () => {
          made = true;
          w.git("worktree", "prune");
          w.git("worktree", "add", "-q", COPY, "crew/one-ada");
          w.put(`${COPY}/a.txt`, "edited since\n");
        },
      );
      const answer = yield* said(recover(w));
      expect(made).toBe(true);
      return `${answer}, ${w.read(`${COPY}/a.txt`).trim()}`;
    }),
  },
  {
    id: "SAVE-OLD",
    state: "saved work the branch moved past, files where the copy stood",
    event: "its recovery",
    answer: "recovered, new words, held",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/a.txt`, "mine\n");
      deploy(w);
      const tip = w.git("commit-tree", `${BRANCH}^{tree}`, "-p", BRANCH, "-m", "past it");
      w.git("update-ref", BRANCH, tip);
      w.rows.set("ada", { ...w.rows.get("ada")!, recordedTip: tip });
      w.put(`${COPY}/new.txt`, "new words\n");
      const answer = yield* said(recover(w));
      return `${answer}, ${w.read(`${COPY}/new.txt`).trim()}, ${somewhere(w, "mine") ? "held" : "lost"}`;
    }),
  },
  {
    id: "REMOVE-ASIDE",
    state: "file a killed check left aside, its name taken since",
    event: "the crewmate is removed",
    answer: "asked as unread, kept until let go, removed",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/plan`, "first words\n");
      yield* said(check(w, "mkdir plan && echo second words > plan/two.txt && kill -9 0"));
      const holds = yield* makeCopyHolds.pipe(
        Effect.provideService(CrewWorkspace, w.workspace as never),
        Effect.provideService(ZeropsCli, {
          leaseHolds: () => Effect.succeed({ outcome: "holds", files: ["plan/two.txt"] }),
        } as never),
      );
      const first = yield* holds(KEY, { leased: false });
      const stopped = yield* holds(KEY, { leased: false, stop: true });
      const unread = first.files === null && stopped.files === null;
      const kept = yield* said(w.workspace.cleanup(KEY));
      const gone = yield* said(w.workspace.cleanup(KEY, { discard: true, stoodAs: null }));
      expect(readdirSync(join(w.repo, ".crew"))).toEqual([]);
      return `asked as ${unread ? "unread" : "read"}, ${kept} until let go, ${gone}`;
    }),
  },
  {
    id: "DROP-MORE",
    state: "two commits that went in nowhere",
    event: "its Drop names one, then both",
    answer: "kept with 2, built, then removed",
    play: Effect.gen(function* () {
      const w = yield* seated;
      for (const turn of [1, 2]) {
        w.put(`${COPY}/a.txt`, turn === 1 ? "begun\n" : "built\n");
        yield* w.workspace.commitTurn(KEY, { assignment: "t1", turn } as never);
      }
      const drop = (letGoCommits: number) =>
        w.workspace.cleanup(KEY, { discard: true, letGoCommits });
      const first = yield* drop(1);
      const stands = w.read(`${COPY}/a.txt`).trim();
      const count = first._tag === "kept" ? ` with ${first.unlanded}` : "";
      return `${first._tag}${count}, ${stands}, then ${yield* said(drop(2))}`;
    }),
  },
  {
    id: "DROP-UNCOUNTED",
    state: "commits git can't count any more",
    event: "its Drop names none, then that nobody knows",
    answer: "kept, not counted, begun; counted again: kept with 1; then removed",
    play: Effect.gen(function* () {
      const w = yield* seated;
      w.put(`${COPY}/a.txt`, "begun\n");
      yield* w.workspace.commitTurn(KEY, { assignment: "t1", turn: 1 } as never);
      const tip = w.git("rev-parse", BRANCH);
      const object = join(w.repo, ".git", "objects", tip.slice(0, 2), tip.slice(2));
      const drop = (letGoCommits: number | null) =>
        w.workspace.cleanup(KEY, { discard: true, stoodAs: null, letGoCommits });
      const told = (kept: { readonly _tag: string; readonly unlanded?: number | null }) =>
        kept._tag !== "kept" || kept.unlanded === null
          ? `${kept._tag}, not counted`
          : `${kept._tag} with ${kept.unlanded}`;
      NodeFS.renameSync(object, `${object}.away`);
      const first = told(yield* drop(0));
      const stands = w.read(`${COPY}/a.txt`).trim();
      NodeFS.renameSync(`${object}.away`, object);
      const counted = told(yield* drop(null));
      NodeFS.renameSync(object, `${object}.away`);
      return `${first}, ${stands}; counted again: ${counted}; then ${yield* said(drop(null))}`;
    }),
  },
  {
    id: "REMOVE-CLEAR",
    state: "a copy with nothing of its own",
    event: "the crewmate is removed",
    answer: "removed, gone",
    play: Effect.gen(function* () {
      const w = yield* seated;
      const answer = yield* said(w.workspace.cleanup(KEY));
      return `${answer}, ${w.read(`${COPY}/a.txt`)}`;
    }),
  },
  {
    id: "TASK-IGNORED",
    state: "ignored file and edits where the base brings one",
    event: "a working copy is put on a new task",
    answer: "left as it was, mine, edited",
    play: Effect.gen(function* () {
      const w = yield* world;
      w.git("remote", "add", "origin", "https://git.example.com/app.git");
      const head = w.coming({ "local.env": "theirs\n" });
      w.git("update-ref", "refs/remotes/origin/main", head);
      w.put("local.env", "mine\n");
      w.put("a.txt", "edited\n");
      const kept = yield* heldFor(w);
      return `${kept}, ${w.read("local.env").trim()}, ${w.read("a.txt").trim()}`;
    }),
  },
  {
    id: "TASK-STASHED",
    state: "an older stash, edits only in a repository inside",
    event: "a working copy is put on a new task",
    answer: "left as it was, older stash kept, a",
    play: Effect.gen(function* () {
      const w = yield* world;
      w.git("remote", "add", "origin", "https://git.example.com/app.git");
      w.git("init", "-q", "inner");
      w.put("inner/i.txt", "inner\n");
      w.git("-C", "inner", "add", "-A");
      w.git("-C", "inner", "commit", "-qm", "inner");
      w.git("add", "inner");
      w.git("commit", "-qm", "inner");
      const at = w.git("rev-parse", "HEAD");
      const head = w.commit({ "local.env": "theirs\n" }, "coming");
      w.git("reset", "-q", "--hard", at);
      w.git("update-ref", "refs/remotes/origin/main", head);
      w.put("a.txt", "older\n");
      w.git("stash", "push", "-q");
      w.put("local.env", "mine\n");
      w.put("inner/i.txt", "inner edit\n");
      const kept = yield* heldFor(w);
      const stash = w.git("stash", "list") === "" ? "taken" : "kept";
      return `${kept}, older stash ${stash}, ${w.read("a.txt").trim()}`;
    }),
  },
  {
    id: "TASK-STASH-CLEAN",
    state: "nothing edited",
    event: "another stash is made as a working copy is put on a new task",
    answer: "left as it was, a, the other kept",
    play: Effect.gen(function* () {
      const w = yield* world;
      w.git("remote", "add", "origin", "https://git.example.com/app.git");
      const head = w.coming({ "local.env": "theirs\n" });
      w.git("update-ref", "refs/remotes/origin/main", head);
      w.git("worktree", "add", "-q", "other", "-b", "other");
      w.git("config", "core.excludesFile", "/dev/null");
      w.put(".git/info/exclude", "other\n");
      w.put("local.env", "mine\n");
      const kept = yield* heldFor(w, () => {
        w.put("other/b.txt", "another's\n");
        w.git("-C", "other", "stash", "push", "-q");
      });
      const others = somewhere(w, "another's") && w.read("b.txt") === "b\n";
      return `${kept}, ${w.read("a.txt").trim()}, the other ${others && w.git("stash", "list") !== "" ? "kept" : "taken"}`;
    }),
  },
  {
    id: "TASK-STASH-OWN",
    state: "a file edited",
    event: "another stash is made as a working copy is put on a new task",
    answer: "left as it was, edited, the other kept",
    play: Effect.gen(function* () {
      const w = yield* world;
      w.git("remote", "add", "origin", "https://git.example.com/app.git");
      const head = w.coming({ "local.env": "theirs\n" });
      w.git("update-ref", "refs/remotes/origin/main", head);
      w.git("worktree", "add", "-q", "other", "-b", "other");
      w.git("config", "core.excludesFile", "/dev/null");
      w.put(".git/info/exclude", "other\n");
      w.put("local.env", "mine\n");
      w.put("a.txt", "edited\n");
      const kept = yield* heldFor(w, () => {
        w.put("other/b.txt", "another's\n");
        w.git("-C", "other", "stash", "push", "-q");
      });
      const others = somewhere(w, "another's") && w.read("b.txt") === "b\n";
      return `${kept}, ${w.read("a.txt").trim()}, the other ${others && w.git("stash", "list") !== "" ? "kept" : "taken"}`;
    }),
  },
];

/** The task landed on another branch before the Mate lost its receipt. */
const landedAside = Effect.gen(function* () {
  const w = yield* world;
  w.git("branch", "piece");
  yield* w.workspace.create({ ...KEY, host: "appdev" } as never);
  w.put(`${COPY}/a.txt`, "built\n");
  yield* w.workspace.commitTurn(KEY, { assignment: "t1", turn: 1 } as never);
  const landed = yield* w.integration.land({
    ...KEY,
    assignment: "t1",
    title: "Task",
    base: "piece",
  } as never);
  return { w, landed: landed as { readonly _tag: string; readonly commit: string } };
});

// witness: apps/server/src/zerops/crew/CrewIntegration.ts | findLanding(assignment, [shellVariable("ref")]) → findLanding(assignment, ["HEAD"])
it.effect(
  "CK-LANDEDASIDE: A landing is found on the branch it went into, on every branch when none is named or that branch is gone, and a look git cannot make fails; breaks: finished work is named lost, or lands again, because your tree stands on another branch",
  () =>
    Effect.gen(function* () {
      const { w, landed } = yield* landedAside;
      expect(landed._tag).toBe("landed");
      const look = (base?: string) => w.integration.landingEvidence("appdev", "t1", base);
      expect(yield* look("piece")).toBe(landed.commit);
      expect(yield* look("main")).toBeNull();
      expect(yield* look()).toBe(landed.commit);

      const ref = w.git("rev-parse", "--git-path", "refs/heads/piece");
      w.put(ref, "no commit\n");
      expect(yield* said(look("piece"))).toMatch(/^failed: /);

      w.put(ref, `${landed.commit}\n`);
      w.git("branch", "crewtree/kept", "piece");
      w.git("branch", "-D", "piece");
      expect(yield* look("piece")).toBe(landed.commit);
      w.git("branch", "piece/next");
      expect(yield* look("piece")).toBe(landed.commit);
      expect(
        yield* w.integration.land({ ...KEY, assignment: "t1", title: "Task", base: "piece" }),
      ).toEqual({ _tag: "already-landed", commit: landed.commit });
      expect(w.git("rev-parse", "HEAD")).toBe(w.start);
      expect(
        yield* said(w.integration.land({ ...KEY, assignment: "t2", title: "Task", base: "piece" })),
      ).toMatch(/^failed: /);
    }),
);

// witness: apps/server/src/zerops/crew/CrewIntegration.ts | if (base == null) return findLanding(assignment, ANY_BRANCH); → if (base == null) return findLanding(assignment, ["HEAD"]);
it.effect(
  "CK-LANDEDONCE: A landing that names no branch, asked again once your tree was switched to another branch, is answered with its first commit; breaks: a restart between a landing and its answer puts the same work in twice",
  () =>
    Effect.gen(function* () {
      const w = yield* world;
      w.git("checkout", "-q", "-b", "one");
      w.commit({ "b.txt": "only on one\n" }, "Earlier work");
      w.git("branch", "two");
      yield* w.workspace.create({ ...KEY, host: "appdev" } as never);
      w.put(`${COPY}/a.txt`, "built\n");
      yield* w.workspace.commitTurn(KEY, { assignment: "t1", turn: 1 } as never);
      const land = w.integration.land({ ...KEY, assignment: "t1", title: "Task" });
      const attempts = yield* Effect.all([land, land], { concurrency: 2 });
      const commit = w.git("rev-parse", "one");
      expect(attempts).toHaveLength(2);
      expect(attempts).toContainEqual({ _tag: "landed", commit });
      expect(attempts).toContainEqual({ _tag: "already-landed", commit });

      for (const branch of ["two", "main"]) {
        w.git("checkout", "-q", branch);
        const before = w.git("rev-parse", "HEAD");
        expect(yield* land).toEqual({ _tag: "already-landed", commit });
        expect(w.git("rev-parse", branch)).toBe(before);
      }
    }),
);

// witness: apps/server/src/zerops/crew/CrewIntegration.ts | ["HEAD", `--exclude=${CREW_LANE_BRANCH_PREFIX}*`, "--branches"] → ["HEAD", "--branches"]
it.effect(
  "CK-COPYISNOLANDING: A landing whose branch was thrown away is not found on its builder's copy, and the piece goes in again; breaks: work that no branch holds is called landed and never reaches the code",
  () =>
    Effect.gen(function* () {
      const { w } = yield* landedAside;
      w.git("branch", "-D", "piece");
      expect(yield* w.integration.landingEvidence("appdev", "t1", "piece")).toBeNull();
      expect(yield* w.integration.landingEvidence("appdev", "t1")).toBeNull();
      const again = yield* w.integration.land({
        ...KEY,
        assignment: "t1",
        title: "Task",
      } as never);
      expect(again._tag).toBe("landed");
      expect(w.read("a.txt")).toBe("built\n");
    }),
);

// witness: apps/server/src/zerops/crew/CrewShell.ts | Effect.provideService(OneContainer, { host, mark }) → Effect.provideService(OneContainer, null)
it.effect(
  "CK-REPLACED: A recovery whose host got a new container after it read the copies writes nothing there and is tried again, which brings them back; breaks: a recovery of the deploy before makes and removes copies in the container a newer one put there",
  () =>
    Effect.gen(function* () {
      const w = yield* seated;
      deploy(w);
      const handler = yield* makeRecover.pipe(
        Effect.provideService(CrewShell, w.shell),
        Effect.provideService(CrewWorkspace, w.workspace),
        Effect.provideService(CrewIntegration, w.integration),
        Effect.provideService(CrewChecks, w.checks),
      );
      const row = {
        conversationId: crewOwnerId("one"),
        attempt: 1,
        payload: { host: "appdev", specs: [{ handle: "ada" }], landings: [] },
      } as never;
      // Its container's mark, then what the copies are, then the write.
      w.before.push(
        () => {},
        () => {},
        () => w.replaceContainer(),
      );
      expect((yield* handler.run(row))._tag).toBe("Retry");
      expect(w.read(`${COPY}/a.txt`)).toBe("gone");
      expect(yield* handler.run(row)).toMatchObject({
        outcome: { value: { _tag: "recovered", readded: ["ada"] } },
      });
      expect(w.read(`${COPY}/a.txt`)).toBe("a\n");
    }),
);

const table: Array<string> = [];
it.effect.each(cells)("CK-$id: $state / $event: $answer", (cell) =>
  Effect.gen(function* () {
    const shown = yield* cell.play;
    table.push(
      `${cell.state} | ${cell.event} | ${shown}${shown === cell.answer ? "" : `  <- ${cell.answer}`}`,
    );
    expect(shown).toBe(cell.answer);
  }),
);
// @effect-diagnostics-next-line globalConsole:off -- the table is the test's own output.
afterAll(() => console.log(["state | event | what happened", ...table].join("\n")));
