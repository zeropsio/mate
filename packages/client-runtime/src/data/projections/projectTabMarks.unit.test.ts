import { expect, it } from "vite-plus/test";

import type { PlaceRowRead, PlaceRowsRead } from "./place/index.ts";
import { tabMarksOf } from "./project/projectTabMarks.ts";

const row = (fields: Partial<PlaceRowRead>): PlaceRowRead => ({
  id: "stage",
  kind: "stage",
  name: "Stage",
  state: { word: "Running", tone: "success", moving: false },
  version: undefined,
  change: undefined,
  when: undefined,
  why: undefined,
  cause: undefined,
  raw: undefined,
  addresses: [],
  addressCount: 0,
  noAddress: undefined,
  git: undefined,
  page: undefined,
  projectId: undefined,
  action: undefined,
  ...fields,
});

const places = (...rows: ReadonlyArray<PlaceRowRead>): PlaceRowsRead => ({
  read: "known",
  rows,
  failed: false,
});

// witness: packages/client-runtime/src/data/projections/project/projectTabMarks.ts | mark === undefined ? top : top === undefined || RANK[mark] > RANK[top] ? mark : top, → mark === undefined ? top : mark,
it("PJ316: A project tab's dot is the worst tone among the places inside it, and none while its places are read; breaks: a failed Production's tab shows a warning dot, or a tab dots before its places are read", () => {
  const failed = row({ state: { word: "Deploy failed", tone: "danger", moving: false } });
  const waiting = row({ state: { word: "Waits", tone: "warning", moving: false } });
  expect([
    tabMarksOf({ places: places(failed, waiting) }).places,
    tabMarksOf({ places: places(row({}), waiting) }).places,
    tabMarksOf({ places: places(row({})) }).places,
    tabMarksOf({ places: { read: "reading", rows: [failed], failed: true } }).places,
  ]).toEqual(["danger", "warning", undefined, undefined]);
});
