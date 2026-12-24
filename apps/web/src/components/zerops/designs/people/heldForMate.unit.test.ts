import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { createDesignSession } from "../designSession";
import type { DesignEdit, DesignSource } from "../source";

const HOME = "home.html";
const page = (words: string) => `<title>Invite</title>\n<body>\n  <p>${words}</p>\n</body>\n`;

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (get().sourceState !== "live") { → if (false) {
it("PPL-HELD: What a person draws while the Mate is away stands, waits unsent, and goes once it is back, in order, the last standing; undo still takes each back one by one; breaks: a restart of the Mate locks the canvas or loses what was drawn meanwhile", async () => {
  const sent: Array<ReadonlyArray<DesignEdit>> = [];
  let onSent = () => {};
  const firstSent = new Promise<void>((done) => {
    onSent = done;
  });
  const told = mateNamedFiles();
  const files = new Map([[HOME, told(HOME, page("Saturday"), "r0")]]);
  const source = (state: DesignSource["state"]): DesignSource => ({
    path: "app/design/invite",
    state,
    files,
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: async (edits) => {
      sent.push(edits);
      onSent();
      return {
        kind: "written",
        files: edits.map((edit) => told(edit.file, edit.text ?? "", `r${String(sent.length)}`)),
        version: sent.length,
        took: edits.flatMap((edit) =>
          (edit.steps ?? []).map(({ seat, clock }) => ({ seat, clock })),
        ),
      };
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source("live"));
  store.getState().sync(source("live"));
  store.getState().sync(source("away"));
  expect(store.getState().mayEdit).toBe(true);

  /** The session's own word that its edits wait for the Mate, or no longer do. */
  const held = (waits: boolean) =>
    new Promise<void>((done) => {
      const look = () => store.getState().heldForMate === waits && done();
      store.subscribe(look);
      look();
    });
  const say = (words: string) =>
    store
      .getState()
      .changeDesign({ files: [{ file: HOME, apply: () => page(words), refused: "" }] });
  say("Sunday");
  say("Sunday at noon");
  await Promise.race([held(true), firstSent]);
  expect(sent).toEqual([]);
  expect(store.getState().files.get(HOME)?.text).toBe(page("Sunday at noon"));

  store.getState().sync(source("live"));
  await held(false);
  expect(sent.map((edits) => edits.map((edit) => edit.text))).toEqual([[page("Sunday at noon")]]);

  store.getState().undoChange();
  expect(store.getState().files.get(HOME)?.text).toBe(page("Sunday"));
  store.getState().undoChange();
  expect(store.getState().files.get(HOME)?.text).toBe(page("Saturday"));
});
