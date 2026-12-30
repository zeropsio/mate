import { expect, it } from "vite-plus/test";
import type { DesignWriteInput, DesignWriteResult } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { makeMateDesignSink } from "../adapters/mateDesign.ts";
import { makeDesignWrites } from "../adapters/mateDesignWrites.ts";
import { mateDesign } from "../projections/mateDesign.ts";
import { makeAccountStore } from "../store.ts";
import type { DesignWriteSend } from "./executors/mateDesignWrite.ts";
import { designWriteShown } from "./mateDesignWrite.ts";

const key = { environmentId: "mate", path: "app/design/checkout" };
const file = (name: string, revision: string, text: string) => ({
  file: name,
  revision,
  text,
  ids: [] as ReadonlyArray<string>,
});
const design = (...files: ReadonlyArray<ReturnType<typeof file>>) => ({
  kind: "files" as const,
  files: new Map(files.map((entry) => [entry.file, entry])),
  assets: new Map(),
  skipped: [],
  order: { seat: "juno", clock: 0 },
  versions: new Map<string, number>(),
  floor: 0,
});

// witness: packages/client-runtime/src/data/operations/mateDesignWrite.ts | if ((now?.revision ?? null) !== edit.base) moved = true; → if ((now?.revision ?? null) === edit.base) moved = true;
it("OP-DESIGNLOST: An edit whose answer was lost reads as written once its files show it, as a conflict once one stands as neither its base nor the edit, and as nothing yet while they stand at their base", () => {
  const edits = [
    { file: "home.html", base: "h1", text: "<p>new</p>" },
    { file: "old.html", base: "o1", text: null },
  ];
  expect(
    designWriteShown(
      design(file("home.html", "h1", "<p>old</p>"), file("old.html", "o1", "x")),
      edits,
    ),
  ).toBeNull();
  expect(designWriteShown(design(file("home.html", "h2", "<p>new</p>")), edits)).toEqual({
    kind: "written",
    files: [file("home.html", "h2", "<p>new</p>")],
    took: [],
    version: 0,
  });
  expect(
    designWriteShown(
      design(file("home.html", "h3", "<p>theirs</p>"), file("old.html", "o1", "x")),
      edits,
    ),
  ).toEqual({
    kind: "conflict",
    files: [file("home.html", "h3", "<p>theirs</p>"), file("old.html", "o1", "x")],
    removed: [],
    version: 0,
  });
});

function rig(send: (sink: ReturnType<typeof makeMateDesignSink>) => ReturnType<DesignWriteSend>) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const sink = makeMateDesignSink({ store, key });
  sink.session();
  sink.event({
    _tag: "snapshot",
    version: 1,
    seat: "juno",
    clock: 0,
    path: key.path,
    files: [file("home.html", "h1", "<p>old</p>")],
    assets: [],
    skipped: [],
  });
  const sent: Array<DesignWriteInput> = [];
  let id = 0;
  const writes = makeDesignWrites({
    store,
    current: () => true,
    makeId: () => `request-${++id}`,
    send: (_environmentId, input) => {
      sent.push(input);
      return send(sink);
    },
    sendAsset: () => Effect.die("no picture in this case"),
    sendPhotoFile: () => Effect.die("no photo in this case"),
    sendFonts: {
      find: () => Effect.die("no font in this case"),
      take: () => Effect.die("no font in this case"),
    },
    sendCopy: () => Effect.die("no copy in this case"),
    sendVectorise: () => Effect.die("no tracing in this case"),
    sendMove: () => Effect.die("no move in this case"),
    sendCarry: () => Effect.die("no press in this case"),
  });
  return {
    sent,
    writes,
    read: () => registry.get(store.data.project(mateDesign, key)),
    dispose: () => registry.dispose(),
  };
}

// witness: packages/client-runtime/src/data/adapters/mateDesignWrites.ts | return result._tag === "written" → return result._tag !== "written"
it("OP-DESIGNCONFLICT: An edit made on files somebody changed first answers a conflict with the files as they stand, and the design shows them at once", async () => {
  const theirs = file("home.html", "h2", "<p>theirs</p>");
  const r = rig(() =>
    Effect.succeed<DesignWriteResult>({
      _tag: "conflict",
      files: [theirs],
      removed: [],
      version: 5,
    }),
  );
  try {
    const answer = await r.writes.write(
      key,
      [{ file: "home.html", base: "h1", text: "<p>mine</p>" }],
      undefined,
    );
    expect(answer).toEqual({ kind: "conflict", files: [theirs], removed: [], version: 5 });
    expect(r.read().files.get("home.html")?.revision).toBe("h2");
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateDesignWrites.ts | if (record?.submission === "uncertain" || record?.submission === "uncertain-unasked") → if (record?.submission === "answered")
it("OP-DESIGNNOTAGAIN: An edit whose answer was lost is never sent again, and the design's stream showing it answers it written", async () => {
  const r = rig((sink) =>
    Effect.suspend(() => {
      sink.event({
        _tag: "changed",
        version: 2,
        seat: "juno",
        clock: 0,
        files: [file("home.html", "h2", "<p>mine</p>")],
        assets: [],
        removed: [],
      });
      return Effect.fail(new Cause.TimeoutError());
    }),
  );
  try {
    const answer = await r.writes.write(
      key,
      [{ file: "home.html", base: "h1", text: "<p>mine</p>" }],
      undefined,
    );
    expect(answer).toEqual({
      kind: "written",
      files: [file("home.html", "h2", "<p>mine</p>")],
      took: [],
      version: 2,
    });
    expect(r.sent).toHaveLength(1);
  } finally {
    r.dispose();
  }
});
