import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { standingLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";

import { changeBarFixtures } from "~/design/work/bar.states";

import { workAftermath, workDropConfirmation } from "./workDrop.logic";

// witness: apps/web/src/components/zerops/work/workDrop.logic.ts | ...(pullRequest?.state === "open" ? ["Its pull request on GitHub closes too."] : []), → ...(pullRequest?.state === "closed" ? ["Its pull request on GitHub closes too."] : []),
it("WK90: Drop names the unshipped work, the branch it leaves and every recorded consequence of this press", () => {
  const base = { title: "Three-day forecast", mateName: "Amos", task: false };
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

  const withPr = workDropConfirmation({ ...base, pullRequest });
  expect(withPr.consequences.slice(1)).toEqual([expect.stringMatching(/GitHub closes/)]);
  expect(
    workDropConfirmation({ ...base, pullRequest: { ...pullRequest, state: "closed" } }),
  ).toEqual(plain);

  const withWaiting = workDropConfirmation({ ...base, waitingTitle });
  expect(withWaiting.consequences.slice(1)).toEqual([
    expect.stringMatching(/Amos opens.*Hourly rainfall/),
  ]);

  const fromTask = workDropConfirmation({ ...base, task: true });
  expect(fromTask.consequences.slice(1)).toEqual([
    expect.stringMatching(/Amos keeps the task.*Stop it on the Board/),
  ]);
  expect(
    workDropConfirmation({ ...base, pullRequest, waitingTitle, task: true }).consequences,
  ).toEqual([
    ...plain.consequences,
    withPr.consequences[1],
    withWaiting.consequences[1],
    fromTask.consequences[1],
  ]);
});

// witness: apps/web/src/components/zerops/work/workDrop.logic.ts | : reader.person(change.closedBy); → : reader.person(reader.userId ?? "");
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
  const now = Date.parse("2026-01-19T11:52:15.000Z");
  const outcome = workAftermath(change, look, change.title, fixture.reader, true, now);
  expect(outcome).toMatchObject({
    kind: "dropped",
    meta: expect.stringMatching(/just now/),
    line: expect.stringMatching(/nothing reached main.*kept on its branch/i),
    ask: { prompt: expect.stringMatching(/kept branch as a new work/) },
  });

  const other = { ...fixture.reader, userId: "theo" };
  expect(workAftermath(change, look, change.title, other, false, now)).toMatchObject({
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
      now,
    ).kind,
  ).toBe("other");
});
