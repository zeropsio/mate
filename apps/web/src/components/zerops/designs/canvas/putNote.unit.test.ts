import { readManifest } from "@t3tools/shared/design/format";
import type { DesignManifest } from "@t3tools/shared/design/model";
import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import { putNote } from "./putNote";

// witness: apps/web/src/components/zerops/designs/canvas/putNote.ts |         : { ...manifest, notes: [...manifest.notes, note] }, →         : { ...manifest, notes: [...manifest.notes, { ...note }] },
it("CNV-NOTE-ONCE: A note put down is the very same note each time its change is applied, so undo knows it again once it is saved; breaks: undo says the note was built on since and leaves it standing", async () => {
  const store = createDesignSession({
    path: "app/design/invite",
    state: "live",
    files: new Map(),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => Promise.reject(new Error("nothing is saved here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const changes: Array<(manifest: DesignManifest) => DesignManifest> = [];
  store.setState({ changeManifest: (change) => changes.push(change) });
  await putNote(store, { x: 40, y: 60 });

  const empty = readManifest(null);
  const [shown, saved] = [changes[0]!(empty), changes[0]!(empty)];
  expect(shown.notes).toHaveLength(1);
  expect(saved.notes[0]).toBe(shown.notes[0]);
  expect(changes[0]!(saved)).toBe(saved);
});
