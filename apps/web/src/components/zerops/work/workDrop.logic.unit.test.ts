import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { standingLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import { HqChangeLifecycleFields } from "@t3tools/shared/hqChanges";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { changeBarFixtures } from "~/design/work/bar.states";

import type { ChangeWrite } from "./workBar.logic";
import { workAftermath, workDropConfirmation } from "@t3tools/client-runtime/zerops/work/workDrop";

const drop = {
  press: "drop",
  write: {
    kind: "close-reviewed-change",
    link: { appId: "weather", repo: "group", number: 3 },
    expectedHead: "1".repeat(40),
    expectedText: "text-3",
  },
} satisfies ChangeWrite;
const details = { action: drop, title: "Three-day forecast", mateName: "Amos" };

// witness: packages/client-runtime/src/zerops/work/workDrop.ts | ...(change.pullRequest?.state === "open" ? ["Its pull request on GitHub closes too."] : []), → ...(change.pullRequest?.state === "closed" ? ["Its pull request on GitHub closes too."] : []),
it("WK90: Drop names the unshipped work, the branch it leaves and every recorded consequence of this press", () => {
  const base = { ...details, change: { may: ["drop"] as const } };
  const pullRequest = {
    state: "open",
    url: "https://github.com/acme/weather/pull/9",
    number: 9,
  } as const;
  const waitingTitle = "Hourly rainfall";
  const plain = workDropConfirmation(base);
  expect(plain.question).toContain(base.title);
  expect(plain.consequences).toHaveLength(1);
  expect(plain.consequences[0]).toMatch(/nothing.*main.*Stage.*production/i);
  expect(plain.consequences[0]).toMatch(/branch.*Amos.*new work/i);
  expect(plain.consequences[0]).toMatch(/can’t undo/i);

  const withPr = workDropConfirmation({ ...base, change: { ...base.change, pullRequest } });
  expect(withPr.consequences.slice(1)).toEqual([expect.stringMatching(/GitHub closes/)]);
  expect(
    workDropConfirmation({
      ...base,
      change: { ...base.change, pullRequest: { ...pullRequest, state: "closed" } },
    }),
  ).toEqual(plain);

  const withWaiting = workDropConfirmation({ ...base, waitingTitle });
  expect(withWaiting.consequences.slice(1)).toEqual([
    expect.stringMatching(/Amos opens.*Hourly rainfall/),
  ]);

  expect(
    workDropConfirmation({ ...base, change: { ...base.change, pullRequest }, waitingTitle })
      .consequences,
  ).toEqual([...plain.consequences, withPr.consequences[1], withWaiting.consequences[1]]);
});

// witness: packages/client-runtime/src/zerops/work/workDrop.ts | change.may.includes("end-task") → change.may.includes("drop")
it("WK115: Drop names and ends the linked task in the same pinned request only when HQ offers end-task", () => {
  const task = {
    id: "forecast-task",
    title: details.title,
    source: { kind: "board", putBy: "dana", title: details.title },
  } as const;
  const decodeMay = Schema.decodeUnknownSync(HqChangeLifecycleFields.may);
  const change = { ...changeBarFixtures["bar-ready"].change, task };
  const keep = workDropConfirmation({
    ...details,
    change: { ...change, may: decodeMay(["drop"]) },
  });
  const end = workDropConfirmation({
    ...details,
    change: { ...change, may: decodeMay(["drop", "end-task"]) },
  });
  expect(keep.action).toEqual(drop);
  expect(keep.consequences).not.toContain("The task ends too.");
  expect(end.action).toEqual({ ...drop, write: { ...drop.write, endTask: true } });
  expect(end.consequences).toEqual([...keep.consequences, "The task ends too."]);
});

// witness: packages/client-runtime/src/zerops/work/workDrop.ts | : reader.person(change.closedBy); → : reader.person(reader.userId ?? "");
it("WK92: A person sees their Drop's way back as a new work, and a watcher sees who dropped it", () => {
  const fixture = changeBarFixtures["bar-ready"];
  const change = {
    ...fixture.change,
    ...standingLiterals.droppedInMate,
    state: "closed" as const,
    closedBy: "dana",
    closedAt: "2026-01-19T11:52:00.000Z",
  };
  const look = changeReviewLook(change, undefined);
  const when = "just now";
  const outcome = workAftermath(change, look, change.title, fixture.reader, true, when);
  expect(outcome).toMatchObject({
    kind: "dropped",
    meta: expect.stringMatching(/just now/),
    line: expect.stringMatching(/nothing reached main.*kept on its branch/i),
    ask: { prompt: expect.stringMatching(/kept branch as a new work/) },
  });

  const other = { ...fixture.reader, userId: "theo" };
  expect(workAftermath(change, look, change.title, other, false, when)).toMatchObject({
    kind: "dropped",
    meta: expect.stringMatching(/Dana/),
    ask: undefined,
  });

  const closedOnGitHub = { ...change, ...standingLiterals.droppedOnGitHub };
  expect(
    workAftermath(
      closedOnGitHub,
      changeReviewLook(closedOnGitHub, undefined),
      change.title,
      fixture.reader,
      true,
      when,
    ).kind,
  ).toBe("dropped");
});
