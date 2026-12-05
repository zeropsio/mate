import { expect, it } from "vite-plus/test";

import { putLiveProgress } from "~/zerops/putLive.logic";
import { firstReleaseWaiting } from "./project/projectPage.logic";
import { FRESH } from "./projects/flowTestFixtures";

// witness: apps/web/src/components/zerops/project/projectPage.logic.ts | const count = releaseSummary === undefined ? main.notLive : releaseSummary.changeCount; → const count = releaseSummary?.changeCount ?? 0;
it("MN448: A project with no production shows how much on main waits for its first release when that count is known", () => {
  const { flow } = FRESH;
  expect(firstReleaseWaiting(flow)).toBeUndefined();
  const main = { ...flow.main, notLive: 3, notLiveAtLeast: true };
  expect(firstReleaseWaiting({ ...flow, main })).toEqual({
    count: 3,
    atLeast: true,
  });
  expect(
    firstReleaseWaiting({ ...flow, main, production: { kind: "outside", address: null } }),
  ).toBeUndefined();
});

// witness: apps/web/src/zerops/putLive.logic.ts | title: `Review ${project}'s first release`, → title: `${project} isn't live yet`,
it("MN223: A project page says not live yet once", () => {
  const titleCases = [
    { standing: { kind: "going", releasing: false, since: undefined }, title: "Putting p1 live" },
    { standing: { kind: "going", releasing: true, since: undefined }, title: "Putting p1 live" },
    { standing: { kind: "review" }, title: "Review p1's first release" },
    {
      standing: {
        kind: "waiting",
        id: "op-1",
        yours: true,
        press: "Continue",
        line: "Your Zerops sign-in ran out before it finished.",
      },
      title: "Putting p1 live is on hold",
    },
    {
      standing: {
        kind: "failed",
        failure: {
          step: "create",
          code: "projectLimitReached",
          at: "2026-11-29T10:05:00Z",
          origin: "zerops",
        },
      },
      title: "Couldn't put p1 live",
    },
  ] as const;
  for (const { standing, title } of titleCases) {
    expect(putLiveProgress("p1", standing).title, standing.kind).toBe(title);
  }
  expect(putLiveProgress("p1", { kind: "review" }).step).toBe(
    "Production is made. Its release waits for your review.",
  );
});
