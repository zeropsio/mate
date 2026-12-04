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

// witness: apps/web/src/components/zerops/work/work.logic.ts | let owner = holder == null ? undefined : holderName; → let owner = holderName;
it("WK72: A Work row without a holder does not attribute it to a Mate", () => {
  expect(workRowLine({ ...row, holder: null }).owner).toBeUndefined();
  expect(workRowLine(row).owner).toBe("Alex’s Robin");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | row.acceptedByName ?? → undefined ??
it("WK87: The Checked row, detail line and bar name the actors from the Work row and keep HQ's Merge offer", () => {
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
      words: "accepted by you · your turn",
      time: detail ? workMoment(since) : shortAge(since),
    });
    expect(workRowLine(theirs, { detail })).toMatchObject({
      words: "waits for Robin",
      time: shortAge(since),
    });
  }
  expect(changeWorkBar({ ...changeBarFixtures["bar-accepted"], row: mine })).toMatchObject({
    state: `accepted by you ${workMoment(since)} · your turn`,
    primary: { id: "merge" },
  });
  expect(changeWorkBar({ ...changeBarFixtures["bar-asked"], row: theirs }).state).toBe(
    "waits for Robin",
  );
});
