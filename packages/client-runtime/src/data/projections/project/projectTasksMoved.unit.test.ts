import { expect, it } from "vite-plus/test";

import { accountOf } from "../../__fixtures__/operations.ts";
import { hqAppBoardScope, type HqAppBoardValue } from "../../families/hqNavigation.ts";
import type { AccountInput } from "../../reducer.ts";
import { readsOfState } from "../../store.ts";
import { projectBoardCard, projectTasksMoved } from "./index.ts";

const key = { orgId: "org", appId: "app" };

const scopes = [{ scope: hqAppBoardScope(key.orgId), generation: 0 }];

const navigation = (values: ReadonlyArray<HqAppBoardValue>, revision = 1): AccountInput => ({
  kind: "delivery",
  via: "hq-stream",
  scopes,
  reset: revision === 1,
  rows: values.map((value) => ({
    family: "hqAppBoard",
    id: key.appId,
    revision: { kind: "hq", incarnation: "navigation", revision },
    value,
  })),
  removals: [],
});

// witness: packages/client-runtime/src/data/projections/project/index.ts | if (board !== undefined) return (board.boardRevision ?? 0) > 0; → if (board !== undefined) return true;
it("PD-MOVED: A project whose Board has no revision has no task to read, one with a revision has, and one navigation has not said is neither; breaks: every project card on the Overview waits for a Board HQ answers empty", () => {
  const store = accountOf([]);
  const moved = () => projectTasksMoved.derive(readsOfState(store.state()), key);
  try {
    expect(moved()).toBeNull();
    store.dispatch(navigation([{ id: key.appId }]));
    expect(moved()).toBe(false);
    store.dispatch(navigation([{ id: key.appId, boardRevision: 17 }], 2));
    expect(moved()).toBe(true);
  } finally {
    store.close();
  }
});

// witness: packages/client-runtime/src/data/projections/project/index.ts | return read.coverage(scope) === "complete" || read.phase(scope) === "refused" ? true : null; → return null;
it("PD-MOVED-UNSAID: A project whole navigation holds no Board revision row for is asked of its Board; breaks: its card never shows its tasks", () => {
  const store = accountOf([navigation([]), { kind: "hq-ready", scopes }]);
  try {
    expect(projectTasksMoved.derive(readsOfState(store.state()), key)).toBe(true);
  } finally {
    store.close();
  }
});

// witness: packages/client-runtime/src/data/projections/project/index.ts | knownAppBoard(read, appId)?.card ?? null → null
it("PD-CARD: A project's card shows the tasks and the counts navigation carries of its Board, and says none from an HQ that sends no card; breaks: every opening asks each card's Board of HQ", () => {
  const store = accountOf([]);
  const card = () => projectBoardCard.derive(readsOfState(store.state()), key);
  const board = { making: 4, notStarted: 7, tasks: [] };
  try {
    expect(card()).toBeNull();
    store.dispatch(navigation([{ id: key.appId, boardRevision: 17 }]));
    expect(card()).toBeNull();
    store.dispatch(navigation([{ id: key.appId, boardRevision: 18, card: board }], 2));
    expect(card()).toEqual(board);
  } finally {
    store.close();
  }
});
