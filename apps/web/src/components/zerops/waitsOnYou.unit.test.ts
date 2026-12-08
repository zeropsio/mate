import { NEEDS_YOU_WORD, WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { changeWaitsOnYou, makeAccountStore } from "@t3tools/client-runtime/data";
import { currentWorkLine } from "@t3tools/client-runtime/zerops";
import { mateBar, type MateBarInput } from "@t3tools/client-runtime/zerops/mateBar";
import { mateStateChip } from "@t3tools/client-runtime/data/mateStatus";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqCurrentWork } from "@t3tools/shared/hqStream";
import { AtomRegistry } from "effect/reactivity";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import {
  matePlacement,
  projectApp,
  projectEvidence,
  projectFixtureOrg,
} from "../../design/project-page.fixtures.ts";
import { MateRowMark } from "../settingsNext/mates/MatesView.tsx";
import { StopGlyph } from "../ui/stops.tsx";
import { taskLife } from "./board/taskLife.logic.ts";
import { boardOf, LANES, rowLook } from "./projectAutomation/taskBoard.logic.ts";

// Mara reads. Ugo's Draft #2 is ready and HQ asks her to accept it; Rw's Draft #5 stands the same,
// but HQ asks her nothing of it (it waits on Rw's person).
const ASK = { kind: "accept", since: "2026-12-08T10:00:00Z" } as const;
const ugo = {
  key: "c:shop:2",
  title: "Weather dashboard",
  state: "making",
  standing: { draft: { kind: "ready" }, change: null },
  liveTag: null,
  busy: [],
  failed: [],
} as const satisfies HqCurrentWork;
const rw = { ...ugo, key: "c:shop:5", title: "Add a robots.txt" } as const;
const asks = { [ugo.key]: ASK };
const numberOf = (work: HqCurrentWork) => Number(work.key.split(":")[2]);

const task = (id: string, work: HqCurrentWork): HqAppTask => ({
  id,
  state: "review",
  title: work.title,
  label: "a conversation",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt: "2026-12-08T09:00:00Z",
  startedAt: "2026-12-08T09:00:00Z",
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: { repo: "shop", number: numberOf(work) },
  pullRequest: null,
  link: null,
  taker: { kind: "person", userId: "u-mara", mateProjectId: `p-${id}` },
  work: { key: work.key, title: work.title, state: "making", stands: null },
});

const bar = (work: HqCurrentWork, ask: typeof ASK | null): MateBarInput => ({
  mateProjectId: "p-mate",
  tasks: [],
  openWork: [
    {
      task: null,
      change: { repo: "shop", number: numberOf(work) },
      title: work.title,
      ask,
      mate: "p-mate",
      failed: [],
      state: "making",
    },
  ],
  builderWork: [],
  crews: [],
  live: null,
  release: {
    offered: false,
    releasing: false,
    failed: false,
    carries: 0,
    tag: null,
    progress: null,
  },
});

/** The chat card's answer: the reader door's `changeWaitsOnYou` over HQ's application asks. */
function cardWaits(work: HqCurrentWork): boolean {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  try {
    const evidence = projectEvidence({
      apps: [projectApp("shop", "Shop", { asks })],
      placements: [matePlacement("shop", "p-ugo", "Ugo")],
    });
    for (const input of evidence.account!.commits) store.dispatch(input);
    return registry.get(
      store.data.project(changeWaitsOnYou, {
        orgId: projectFixtureOrg,
        appId: "shop",
        repo: "shop",
        number: numberOf(work),
      }),
    );
  } finally {
    store.close();
    registry.dispose();
  }
}

/** Each surface's answer to whether it draws the reader's mark on the change's phase glyph. */
function marked(work: HqCurrentWork) {
  const asked = work.key in asks;
  const line = currentWorkLine({ work }, [], asks);
  const rows = LANES.flatMap(
    (lane) =>
      boardOf([task(work === ugo ? "ugo" : "rw", work)], Date.parse("2026-12-08T12:00:00Z"), {
        appId: "shop",
        viewerId: "u-mara",
        asks: new Map(Object.entries(asks)),
      }).lanes[lane.id],
  );
  const row = rows[0];
  const board =
    row === undefined
      ? undefined
      : rowLook({
          item: {
            kind: "task",
            life: taskLife({ proposal: null, row, holder: null, mood: null }),
            press: { kind: "idle" },
            change: row.change,
            need: row.need,
          },
          age: "3h",
        }).asks;
  const mates = mateStateChip({
    name: "Ugo",
    operation: undefined,
    stop: undefined,
    running: true,
    working: false,
    needsInput: false,
    signIn: UNKNOWN_MATE_SIGN_IN,
    work: line,
  }).row?.mark;
  const card = cardWaits(work);
  const pill = mateBar(bar(work, asked ? ASK : null)).inProgress?.some((each) => each.waits);
  // The one mark, as the glyph every surface draws (`StopGlyph`) and the Mates row's own draw it.
  const drawn = [
    renderToStaticMarkup(
      createElement(StopGlyph, { label: WORK_PHASE_WORDS[1], stop: 1, waits: line?.asks === true }),
    ),
    mates === undefined ? "" : renderToStaticMarkup(createElement(MateRowMark, { mark: mates })),
  ].map((markup) => markup.split(`aria-label="${NEEDS_YOU_WORD}"`).length - 1);
  return {
    menu: line?.asks,
    pill,
    board,
    card,
    mates: mates?.kind === "change" ? mates.waits : undefined,
    drawn,
  };
}

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     asks: item.need !== undefined || life.yours, →     asks: life.yours,
it("MN+1: Where HQ asks the reader for a change's next step, every surface that draws the change's phase — the menu row, the pill, the Board row, the chat card's stop and the Mates row — puts the one waits-on-you mark on its phase glyph, from HQ's ask alone; the same change waiting on someone else wears no mark; breaks: a surface draws the reader's turn without the mark, as the Board's Ready to accept row did, or marks a change HQ asks someone else about", () => {
  expect({ ugo: marked(ugo), rw: marked(rw) }).toEqual({
    ugo: { menu: true, pill: true, board: true, card: true, mates: true, drawn: [1, 1] },
    rw: { menu: false, pill: false, board: false, card: false, mates: false, drawn: [0, 0] },
  });
});
