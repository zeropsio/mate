import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { changeBarFixtures } from "~/design/work/bar.states";
import { workRowLine } from "./work.logic";
import { changeWorkBar } from "./workBar.logic";
import { shortAge, workMoment } from "./workTime";

const row: AppWorkRow = {
  key: "c:web:1",
  task: null,
  change: { repo: "web", number: 1 },
  title: "Add help",
  state: "making",
  ask: null,
  mine: false,
  holder: { kind: "mate", id: "mate" },
  holderName: "Robin",
  holderOwner: "Alex",
  busy: [],
  failed: [],
  stands: null,
};

// witness: apps/web/src/components/zerops/work/work.logic.ts | let owner = holder === null ? undefined : holderName; → let owner = holderName;
it("WK72: A Work row without a holder does not attribute it to a Mate", () => {
  expect(workRowLine({ ...row, holder: null }).owner).toBeUndefined();
  expect(workRowLine(row).owner).toBe("Alex’s Robin");
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | words: detail ? (words.detail ?? words.row) : words.row, → words: words.row,
it("WK73: A grouped Work row can omit its state while the Making detail names it", () => {
  for (const state of ["making", "merged", "live"])
    expect(workRowLine({ ...row, state }).words).toBeUndefined();
  expect(workRowLine(row, { detail: true }).words).toBeDefined();
  const ready: AppWorkRow = { ...row, ask: { kind: "accept", since: "" } };
  expect(workRowLine(ready).words).toBe("ready");
  expect(workRowLine(ready, { detail: true }).words).toBe(workRowLine(ready).words);
});

// witness: apps/web/src/components/zerops/work/workActivity.logic.ts | if (read?.state === "checked") return { words: workRowStanding(read).bar }; → if (read?.state === "checked") return { words: workWords({ state: read.state }).bar };
it("WK+1: The Checked row, detail line and bar name the actors from the Work row and keep HQ's Merge offer", () => {
  const since = "2026-02-19T08:23:00Z";
  const mine: AppWorkRow = {
    ...row,
    state: "checked",
    ask: { kind: "merge", since },
    acceptedByName: "you",
    askedOfName: "you",
  };
  const theirs: AppWorkRow = { ...mine, ask: null, askedOfName: "Robin", updatedAt: since };
  for (const detail of [false, true]) {
    expect(workRowLine(mine, { detail })).toMatchObject({
      words: "accepted by you",
      time: workMoment(since),
    });
    expect(workRowLine(theirs, { detail })).toMatchObject({
      words: "asked Robin to merge",
      time: shortAge(since),
    });
  }
  expect(changeWorkBar({ ...changeBarFixtures["bar-accepted"], row: mine })).toMatchObject({
    state: `Accepted by you ${workMoment(since)}`,
    primary: { id: "merge" },
  });
  expect(changeWorkBar({ ...changeBarFixtures["bar-asked"], row: theirs }).state).toBe(
    `Asked Robin to merge · ${shortAge(since)}`,
  );
});
