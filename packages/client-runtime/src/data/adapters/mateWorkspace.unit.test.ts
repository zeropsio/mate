import { expect, it } from "vite-plus/test";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AtomRegistry } from "effect/reactivity";
import {
  EnvironmentId,
  type ProjectFileFailure,
  ProjectReadFileError,
  RunId,
  type ProjectReadFileResult,
  ThreadId,
} from "@t3tools/contracts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeWorkspaceReads, workspaceFailure, type WorkspaceWire } from "./mateWorkspace.ts";
import { workspaceReading } from "../projections/mateWorkspace.ts";
import { makeFileWrites } from "./mateFiles.ts";
import { EnvironmentRpcUnavailableError } from "../../rpc/client.ts";
import type { MateShellValue } from "../families/mateConversation.ts";
import { engineFactId, engineRowsScope } from "../families/mateEngine.ts";
import { engineRow } from "../__fixtures__/index.ts";

const file = {
  environmentId: EnvironmentId.make("env"),
  input: { cwd: "/repo", relativePath: "a" },
};
const value = (contents: string): ProjectReadFileResult => ({
  relativePath: "a",
  contents,
  byteLength: contents.length,
  truncated: false,
});
const snapshot = (store: ReturnType<typeof makeAccountStore>) =>
  workspaceReading("file").derive(readsOfState(store.state()), file).result;
function waitFor(store: ReturnType<typeof makeAccountStore>, ready: () => boolean) {
  return new Promise<void>((resolve) => {
    const stop = store.subscribe(() => check());
    const check = () => {
      if (ready()) {
        stop();
        resolve();
      }
    };
    check();
  });
}

// witness: packages/client-runtime/src/data/adapters/mateWorkspace.ts | if (closed) { → if (closed || streamOf(store.state(), scope).generation !== before) {
it("AD26: A file save stays pending until the Mate's later read-back holds its contents", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const reading = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<ProjectReadFileResult>();
  const reads = makeWorkspaceReads(store, {
    read: () =>
      Effect.promise(() => {
        reading.resolve();
        return answer.promise;
      }),
  } as WorkspaceWire);
  const write = makeFileWrites({
    store,
    reads,
    wire: {
      write: () => Effect.succeed({ relativePath: "a" }),
      linkUp: () => Effect.succeed(false),
    },
    current: () => true,
    makeId: () => "save",
  });
  try {
    const saving = write({
      environmentId: file.environmentId,
      input: { ...file.input, contents: "new" },
    });
    await Promise.race([reading.promise, saving]);
    expect(store.state().operations.get("save")?.receipt?.outcome.kind).toBe("pending");
    expect(snapshot(store)._tag).toBe("Initial");
    answer.resolve(value("new"));
    const result = await saving;
    expect(store.state().operations.get("save")?.receipt?.outcome.kind).toBe("succeeded");
    expect(result._tag).toBe("Success");
  } finally {
    answer.resolve(value("new"));
    reads.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateWorkspace.ts | "TimeoutError", → "Timeout",
it("AD27: A workspace action whose deadline was lost is uncertain, never the Mate's refusal", () => {
  expect(workspaceFailure({ _tag: "TimeoutError" }).outcome).toBe("transient");
});

// witness: packages/client-runtime/src/data/adapters/mateWorkspace.ts | answer.failure.outcome === "authoritative-denial" → answer.failure.outcome === "definitive-refusal"
it("AD28: A Git probe keeps the Mate's negative answer, and a refused read never invents one", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const target = { environmentId: EnvironmentId.make("env"), input: { cwd: "/repo" } };
  const read = () =>
    workspaceReading("gitRemote").derive(readsOfState(store.state()), target).result;
  let refused = false;
  const reads = makeWorkspaceReads(store, {
    read: () =>
      refused
        ? Effect.fail({ outcome: "definitive-refusal", message: "Probe unavailable." })
        : Effect.succeed({
            reachable: false,
            remote: "origin",
            refCount: 0,
            detail: "Access refused.",
          }),
  } as WorkspaceWire);
  const done = waitFor(store, () => read()._tag === "Success");
  const release = reads.demand("gitRemote", target);
  await done;
  expect(read()).toMatchObject({ value: { reachable: false } });
  release();
  const again = reads.demand("gitRemote", target);
  expect(read()).toMatchObject({ value: { reachable: false } });
  refused = true;
  const failed = waitFor(store, () => read()._tag === "Failure");
  reads.again("gitRemote", target);
  await failed;
  expect(read()).toMatchObject({
    _tag: "Failure",
    previousSuccess: { value: { value: { reachable: false } } },
  });
  again();
  reads.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mateWorkspace.ts | const gone = kind === "file" && fileNoLongerThere(fault); → const gone = false;
it("AD-FILEGONE: A file the Mate says is gone or now a folder no longer shows its earlier contents, which a failed read keeps; breaks: an open editor saves a file the agent deleted back on the next keystroke", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  let failure: ProjectFileFailure | null = null;
  const reads = makeWorkspaceReads(store, {
    read: () =>
      failure === null
        ? Effect.succeed(value("old"))
        : Effect.fail(
            workspaceFailure(
              new ProjectReadFileError({ cwd: "/repo", relativePath: "a", failure }),
            ),
          ),
  } as WorkspaceWire);
  const release = reads.demand("file", file);
  const contentsAfter = async (next: ProjectFileFailure) => {
    failure = next;
    const failed = waitFor(
      store,
      () =>
        workspaceReading("file").derive(readsOfState(store.state()), file).stream.fault?.code ===
        `ProjectReadFileError:${next}`,
    );
    reads.again("file", file);
    await failed;
    const result = snapshot(store);
    return result._tag === "Failure" && result.previousSuccess._tag === "Some"
      ? result.previousSuccess.value.value.contents
      : null;
  };
  try {
    await waitFor(store, () => snapshot(store)._tag === "Success");
    const gone = () => workspaceReading("file").derive(readsOfState(store.state()), file).gone;
    expect(await contentsAfter("operation_failed")).toBe("old");
    expect(gone()).toBe(false);
    expect(await contentsAfter("not_found")).toBeNull();
    expect(gone()).toBe(true);
    expect(await contentsAfter("binary_file")).toBeNull();
    expect(await contentsAfter("path_not_file")).toBeNull();
  } finally {
    release();
    reads.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateWorkspace.ts | entry.pinned === true || → false ||
it("AD-WRITEDIFF: A file saved from the Files tab reads the working-tree diff of every folder above it again, never a diff pinned to a commit or another folder's; breaks: the Changes tab keeps showing the diff from before the save", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const diffReads = new Map<string, number>();
  const reads = makeWorkspaceReads(store, {
    read: (kind, target) => {
      if (kind !== "reviewPreview") return Effect.succeed(value("new"));
      const key = JSON.stringify(target.input);
      diffReads.set(key, (diffReads.get(key) ?? 0) + 1);
      return Effect.succeed({});
    },
  } as WorkspaceWire);
  const diff = (input: { cwd: string; commit?: string }) => ({
    environmentId: file.environmentId,
    input,
  });
  const tree = { cwd: "/repo" };
  const pinned = { cwd: "/repo", commit: "abc1234" };
  const other = { cwd: "/repository" };
  const count = (input: { cwd: string; commit?: string }) =>
    diffReads.get(JSON.stringify(input)) ?? 0;
  // The diff that is read again is demanded last: a wrong wake of the others is read before it.
  const releases = [pinned, other, tree].map((input) => reads.demand("reviewPreview", diff(input)));
  const write = makeFileWrites({
    store,
    reads,
    wire: {
      write: () => Effect.succeed({ relativePath: "src/a" }),
      linkUp: () => Effect.succeed(false),
    },
    current: () => true,
    makeId: () => "save",
  });
  try {
    await waitFor(store, () => [tree, pinned, other].every((input) => count(input) === 1));
    const saved = await write({
      environmentId: file.environmentId,
      input: { cwd: "/repo/", relativePath: "src/a", contents: "new" },
    });
    expect(saved._tag).toBe("Success");
    await waitFor(store, () => count(tree) === 2);
    expect([count(pinned), count(other)]).toEqual([1, 1]);
  } finally {
    for (const release of releases) release();
    reads.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateFiles.ts | ["uncertain", "uncertain-unasked"].includes(record.submission) → ["uncertain"].includes(record.submission)
it("AD53: A save whose answer was lost is never sent again: pressing Save again writes nothing until the file is read again", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const reads = makeWorkspaceReads(store, {
    read: () => Effect.succeed(value("old")),
  } as WorkspaceWire);
  let writes = 0;
  const write = makeFileWrites({
    store,
    reads,
    wire: {
      write: () => {
        writes += 1;
        // The save's deadline passed: it may have reached the Mate.
        return Effect.fail(new Cause.TimeoutError());
      },
      linkUp: () => Effect.succeed(false),
    },
    current: () => true,
    // Each press gets its own request, as in the product: a reused id is held by the coordinator.
    makeId: () => (writes === 0 ? "save" : `save-${writes}`),
  });
  const target = { environmentId: file.environmentId, input: { ...file.input, contents: "new" } };
  try {
    await write(target);
    const again = await write(target);
    expect(writes).toBe(1);
    expect(again._tag).toBe("Failure");
    expect(store.state().operations.get("save")?.submission).toBe("uncertain-unasked");
  } finally {
    reads.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/operations/executors/mateWriteFile.ts | if (Option.isSome(error) && neverLeft(error.value)) → if (false)
it("AD-UNSENTSAVE: A save made with no link to the Mate is unsent, and is sent once the link is up again; breaks: an edit typed offline never reaches the Mate and nothing saves it", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const reads = makeWorkspaceReads(store, {
    read: () => Effect.succeed(value("new")),
  } as WorkspaceWire);
  const asked = Promise.withResolvers<void>();
  const link = Promise.withResolvers<void>();
  let writes = 0;
  const write = makeFileWrites({
    store,
    reads,
    wire: {
      write: () => {
        writes += 1;
        return writes === 1
          ? Effect.fail(
              new EnvironmentRpcUnavailableError({
                environmentId: "env",
                message: "The Mate is not connected.",
              }),
            )
          : Effect.succeed({ relativePath: "a" });
      },
      linkUp: () =>
        Effect.promise(() => {
          asked.resolve();
          return link.promise.then(() => true);
        }),
    },
    current: () => true,
    makeId: () => "save",
  });
  try {
    const saving = write({
      environmentId: file.environmentId,
      input: { ...file.input, contents: "new" },
    });
    await Promise.race([asked.promise, saving]);
    expect(store.state().operations.get("save")?.submission).toBe("unsent");
    expect(writes).toBe(1);
    link.resolve();
    const result = await saving;
    expect(writes).toBe(2);
    expect(result._tag).toBe("Success");
  } finally {
    link.resolve();
    reads.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateFiles.ts | read.value.contents === target.input.contents → read.value.contents.length >= 0
it("AD54: A save the Mate accepted is not confirmed by a read-back holding other contents: the person is told to read the file again", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const reads = makeWorkspaceReads(store, {
    read: () => Effect.succeed(value("old")),
  } as WorkspaceWire);
  const write = makeFileWrites({
    store,
    reads,
    wire: {
      write: () => Effect.succeed({ relativePath: "a" }),
      linkUp: () => Effect.succeed(false),
    },
    current: () => true,
    makeId: () => "save",
  });
  try {
    const result = await write({
      environmentId: file.environmentId,
      input: { ...file.input, contents: "new" },
    });
    const record = store.state().operations.get("save");
    expect(result._tag).toBe("Failure");
    expect(record?.receipt?.outcome.kind).not.toBe("succeeded");
    expect(record?.unresolved?.nextAction).toContain("Read the file");
  } finally {
    reads.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateWorkspace.ts | const changes = yield* Queue.dropping<void>(1); → const changes = yield* Queue.unbounded<void>();
it("AD-MCPREADONCE: Three views of one conversation's MCP servers that each read again on the same turn change cost the Mate one read, not three; breaks: every MCP card and the Tools tab ask the Mate for the list on every turn", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const target = {
    environmentId: EnvironmentId.make("env"),
    input: { threadId: ThreadId.make("t1") },
  };
  let reads = 0;
  const workspace = makeWorkspaceReads(store, {
    read: () =>
      Effect.sync(() => {
        reads++;
        return { servers: [], agents: [] };
      }),
  } as unknown as WorkspaceWire);
  // The answer's receipt: the read's sequence as the store holds it.
  const answered = (sequence: number) =>
    waitFor(store, () => {
      const revision = [...store.state().facts.values()].find(
        (fact) => fact.revision?.kind === "mate-link",
      )?.revision;
      return revision?.kind === "mate-link" && revision.sequence >= sequence;
    });
  const views = [1, 2, 3].map(() => workspace.demand("mcp", target, false));
  try {
    await answered(1);
    const first = reads;
    for (const _view of views) workspace.refresh("mcp", target);
    await answered(2);
    // The reader's loop runs on to its next wait before the count is read.
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect([first, reads]).toEqual([1, 2]);
  } finally {
    for (const release of views) release();
    workspace.close();
    registry.dispose();
  }
});

/** Counts each workspace read the Mates answer, by kind and target. */
function countingWire() {
  const counts = new Map<string, number>();
  const wire = {
    read: (kind: string, target: { environmentId: string; input: unknown }) => {
      const key = JSON.stringify([kind, target.environmentId, target.input]);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (kind === "entries") return Effect.succeed({ entries: [], truncated: false });
      if (kind === "file") return Effect.succeed(value("text"));
      return Effect.succeed({ reachable: true, remote: "origin", refCount: 1, detail: null });
    },
  } as unknown as WorkspaceWire;
  const count = (kind: string, target: { environmentId: string; input: unknown }) =>
    counts.get(JSON.stringify([kind, target.environmentId, target.input])) ?? 0;
  return { wire, count };
}

// witness: packages/client-runtime/src/data/adapters/mateWorkspace.ts | if (signal.type === "looked") filesChanged(); → if (signal.type === "restored") filesChanged();
it("AD-FILESLOOK: The person looking at the tab again reads each open Files listing and file again, and no other workspace read; breaks: a file deleted in the Mate's terminal stays listed and open after the person comes back to the tab", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const { wire, count } = countingWire();
  let hear: (signal: { readonly type: "looked" }) => void = () => {};
  const reads = makeWorkspaceReads(store, wire, {
    looks: (listener) => {
      hear = listener;
      return () => {};
    },
  });
  const probe = { environmentId: file.environmentId, input: { cwd: "/repo" } };
  const listing = { environmentId: file.environmentId, input: { cwd: "/repo" } };
  // Read again last, after every read a look wakes has answered.
  const marker = {
    environmentId: file.environmentId,
    input: { url: "https://example.com", origin: "https://example.com" },
  };
  const releases = [
    reads.demand("gitRemote", probe),
    reads.demand("file", file),
    reads.demand("entries", listing),
    reads.demand("frameCheck", marker),
  ];
  try {
    await waitFor(store, () => count("frameCheck", marker) === 1);
    hear({ type: "looked" });
    reads.again("frameCheck", marker);
    await waitFor(store, () => count("frameCheck", marker) === 2);
    expect([count("file", file), count("entries", listing), count("gitRemote", probe)]).toEqual([
      2, 2, 1,
    ]);
  } finally {
    for (const release of releases) release();
    reads.close();
    registry.dispose();
  }
});

/** A Mate's pushed shell with one conversation whose latest turn ended at `ended`, or runs. */
function shellOf(environmentId: string, sequence: number, ended: string | null) {
  return {
    family: "mateShell" as const,
    id: environmentId,
    revision: { kind: "mate-link" as const, sequence },
    value: {
      state: {
        status: "cached",
        error: Option.none(),
        snapshot: Option.some({
          snapshotSequence: sequence,
          projects: [],
          updatedAt: "2026-12-19T10:00:00.000Z",
          threads: [
            { id: "thread", latestTurn: { turnId: `turn-${sequence}`, completedAt: ended } },
          ],
        }),
      },
    } as unknown as MateShellValue,
  };
}

// witness: packages/client-runtime/src/data/adapters/mateWorkspace.ts | if (ended !== null) turn.set(thread.id, ended); → if (ended !== null) turn.set(thread.id, "ended");
it("AD-FILESTURN: A turn ending on a Mate reads that Mate's open Files listing again, never another Mate's; breaks: files the agent created or deleted stay missing or listed after its turn ends", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const { wire, count } = countingWire();
  const reads = makeWorkspaceReads(store, wire);
  const other = { environmentId: EnvironmentId.make("other"), input: { cwd: "/repo" } };
  const listing = { environmentId: file.environmentId, input: { cwd: "/repo" } };
  // Read again last, after every read a turn's end wakes has answered.
  const marker = {
    environmentId: file.environmentId,
    input: { url: "https://example.com", origin: "https://example.com" },
  };
  const releases = [
    reads.demand("entries", other),
    reads.demand("entries", listing),
    reads.demand("frameCheck", marker),
  ];
  const push = (environmentId: string, sequence: number, ended: string | null) =>
    store.dispatch({
      kind: "rows",
      scope: `mate:${environmentId}:conversation-shell:${environmentId}`,
      generation: 0,
      via: "mate-direct",
      method: "push",
      rows: [shellOf(environmentId, sequence, ended)],
    } as Parameters<typeof store.dispatch>[0]);
  try {
    await waitFor(store, () => count("frameCheck", marker) === 1);
    push("other", 1, "2026-12-19T09:00:00.000Z");
    push(file.environmentId, 1, "2026-12-19T09:00:00.000Z");
    push(file.environmentId, 2, null);
    push(file.environmentId, 3, "2026-12-19T09:05:00.000Z");
    reads.again("frameCheck", marker);
    await waitFor(store, () => count("frameCheck", marker) === 2);
    expect([count("entries", listing), count("entries", other)]).toEqual([2, 1]);
  } finally {
    for (const release of releases) release();
    reads.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateWorkspace.ts | const rows = read.derived(engineRows, environmentId); → const rows = read.derived(engineRows, "");
it("AD-FILESRUN: A run settling on a Mate's engine reads that Mate's open Files listing again, never another Mate's, and a run that starts does not; breaks: files the agent created or deleted stay missing or listed after its turn ends on a Mate with the conversation engine", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const { wire, count } = countingWire();
  const reads = makeWorkspaceReads(store, wire);
  const other = { environmentId: EnvironmentId.make("other"), input: { cwd: "/repo" } };
  const listing = { environmentId: file.environmentId, input: { cwd: "/repo" } };
  // Read again last, after every read a run's end wakes has answered.
  const marker = {
    environmentId: file.environmentId,
    input: { url: "https://example.com", origin: "https://example.com" },
  };
  const releases = [
    reads.demand("entries", other),
    reads.demand("entries", listing),
    reads.demand("frameCheck", marker),
  ];
  /** The Mate's one conversation row, its latest run `run` settled or still running. */
  const row = (environmentId: string, seq: number, run: number, settled: boolean) =>
    store.dispatch({
      kind: "delivery",
      via: "mate-direct",
      scopes: [{ scope: engineRowsScope(environmentId), generation: 0 }],
      reset: false,
      removals: [],
      rows: [
        {
          family: "mateEngineRow",
          id: engineFactId(environmentId, "conversation"),
          value: {
            ...engineRow(environmentId, "conversation", {
              state: settled
                ? { kind: "idle" }
                : { kind: "working", since: 0, waitsOnHelpers: false },
              activeRunId: settled ? null : RunId.make(`conversation/r/${run}`),
              latestRun: {
                id: RunId.make(`conversation/r/${run}`),
                end: settled ? { kind: "completed" } : null,
                endedAt: settled ? 1_000 * seq : null,
              },
            }),
            environmentId,
          },
          revision: { kind: "mate-conversation", environmentId, epoch: 1, seq },
        },
      ],
    });
  try {
    await waitFor(store, () => count("frameCheck", marker) === 1);
    row("other", 1, 1, true);
    row(file.environmentId, 1, 1, true);
    row(file.environmentId, 2, 2, false);
    reads.again("frameCheck", marker);
    await waitFor(store, () => count("frameCheck", marker) === 2);
    const started = count("entries", listing);
    row(file.environmentId, 3, 2, true);
    reads.again("frameCheck", marker);
    await waitFor(store, () => count("frameCheck", marker) === 3);
    expect([started, count("entries", listing), count("entries", other)]).toEqual([1, 2, 1]);
  } finally {
    for (const release of releases) release();
    reads.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateWorkspace.ts | const rescan = kind === "entries"; → const rescan = false;
it("AD-RESCAN: The person's Refresh of a Files listing asks the Mate to rescan the folder first, and the next read asked again after the rescan answered does not; breaks: Refresh keeps listing a file the Mate's watcher missed, or every later read rescans the whole folder", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const asked: unknown[] = [];
  const reads = makeWorkspaceReads(store, {
    read: (_kind: string, target: { input: unknown }) => {
      asked.push(target.input);
      return Effect.succeed({ entries: [], truncated: false });
    },
  } as unknown as WorkspaceWire);
  const listing = { environmentId: file.environmentId, input: { cwd: "/repo" } };
  const release = reads.demand("entries", listing);
  try {
    await waitFor(store, () => asked.length === 1);
    reads.refresh("entries", listing);
    await waitFor(store, () => asked.length === 2);
    reads.again("entries", listing);
    await waitFor(store, () => asked.length === 3);
    expect(asked).toEqual([{ cwd: "/repo" }, { cwd: "/repo", rescan: true }, { cwd: "/repo" }]);
  } finally {
    release();
    reads.close();
    registry.dispose();
  }
});
