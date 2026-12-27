import { expect, it } from "vite-plus/test";

import type { DesignFileEdit } from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import { fileNow, idsOf } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const TILL = "till.html";
const MADE = { seat: "juno", clock: 2 };
const SKETCH = `<title>Till</title>\n<body>\n  <section data-name="Top"><h2>Till</h2></section>\n</body>\n`;
const REAL = `<!doctype html>\n<title>Till</title>\n<body class="bg-paper">\n  <header><h1>Till</h1></header>\n  <main><section><h2>Open</h2><p>Every day</p></section></main>\n</body>\n`;

/** Ana's canvas at Juno on the agent's page, each write of hers taken as her Mate takes it. */
const canvas = () => {
  let page: DesignText = {
    file: TILL,
    revision: "t0",
    text: SKETCH,
    ids: [...idsOf(SKETCH, "c0").values()],
    made: MADE,
  };
  const source = (shown: DesignText | null): DesignSource => ({
    path: "app/design/till",
    state: "live",
    files: new Map(shown === null ? [] : [[TILL, shown]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 2 },
    hands: [],
    write: async (edits: ReadonlyArray<DesignFileEdit>) => {
      const steps = edits.flatMap((edit) =>
        (edit.steps ?? []).map((one) => ({ ...one, file: TILL })),
      );
      const next = fileNow(
        TILL,
        { text: page.text, ids: new Map(page.ids!.map((id, at) => [at, id] as const)) },
        steps,
      ).file!;
      page = {
        ...page,
        revision: `t${String(steps.length)}`,
        text: next.text,
        ids: [...next.ids.values()],
      };
      return {
        kind: "written",
        files: [page],
        took: steps.map(({ seat, clock }) => ({ seat, clock })),
        version: 2,
      };
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source(page));
  store.getState().sync(source(page));
  store.getState().setPerson("Ana", "ana");
  const ticks = async () => {
    for (let tick = 0; tick < 30; tick += 1) await Promise.resolve();
  };
  const box = async (words: string) => {
    store.getState().changeDesign({
      screen: {
        file: TILL,
        edits: [
          {
            kind: "insert",
            parent: readScreen(page.text).body,
            index: 1,
            html: `<div class="p-4">${words}</div>`,
          },
        ],
      },
    });
    await ticks();
    store.getState().sync(source(page));
  };
  /** The agent's page told, made as `made` says (absent: a Mate too old to say). */
  const told = (text: string, made: DesignText["made"], ids: ReadonlyArray<string>) =>
    store.getState().sync(
      source({
        file: TILL,
        revision: "t9",
        text,
        ids: [...ids],
        ...(made === undefined ? {} : { made }),
      }),
    );
  /** What is told taken of hers, and whether its press puts her boxes onto the page as it stands. */
  const taken = () =>
    store.getState().taken.map(({ met, deleted, backable, mine }) => ({
      gone: met.some(({ kind }) => kind === "gone"),
      deleted: deleted.length,
      onto: backable && mine.includes("Every day") && mine.includes("Ana1 box"),
    }));
  return { box, told, taken };
};

const realIds = [...idsOf(REAL, "s9").values()];

// witness: apps/web/src/components/zerops/designs/designSession.ts |     if (made.stamp !== undefined && page.made !== undefined) { →     if (false) {
it("PPL-SAMEPAGE: A page its agent writes whole anew, nothing of its old elements left, is the same page where its Mate says it is the same make: Ana is told her two boxes went and gets them back onto it, never that the page was deleted; one taken away and made anew in one save is another make, told gone; from a Mate too old to say which make, its elements decide as before; breaks: Ana reads that the agent deleted Till while Till stands, and her press puts the old page beside the new one", async () => {
  const same = canvas();
  await same.box("Ana1 box");
  await same.box("Ana2 box");
  same.told(REAL, MADE, realIds);
  expect(same.taken()).toEqual([{ gone: false, deleted: 2, onto: true }]);

  const anew = canvas();
  await anew.box("Ana1 box");
  anew.told(REAL, { seat: "mira", clock: 7 }, realIds);
  expect(anew.taken()).toEqual([{ gone: true, deleted: 0, onto: false }]);

  const old = canvas();
  await old.box("Ana1 box");
  old.told(REAL, undefined, realIds);
  expect(old.taken()).toEqual([{ gone: true, deleted: 0, onto: false }]);
});
