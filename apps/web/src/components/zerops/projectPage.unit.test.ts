import type { FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { putLiveProgress } from "~/zerops/putLive.logic";
import { changeGroups, lineGroupOf } from "./project/projectPage.logic";
import { cardChanges } from "./projects/projectCard.logic";

const merged: FlowPullRequest = {
  repository: "web",
  number: 4,
  title: "Add a landing page",
  kind: "code",
  mateProjectId: "mate-1",
  url: undefined,
  merged: true,
  mergedAt: "2026-11-29T10:05:00Z",
  mergeCommitSha: "new-head",
  headSha: undefined,
  baseBranch: "main",
  line: "web #4",
  updatedAt: undefined,
};

const lastRelease = [
  { tag: "v0.1.0", taggedAt: "2026-11-29T10:00:00Z", standing: "live" },
] as const;

// witness: apps/web/src/zerops/putLive.logic.ts | title: `Review ${project}'s first release`, → title: `${project} isn't live yet`,
it("MN223: A project page says not live yet once", () => {
  const groupCases = [
    { name: "no production", input: { production: false }, label: "On main", segment: "ready" },
    {
      name: "production in Mate",
      input: { production: true, releases: lastRelease },
      label: "On main, ready for production",
      segment: "ready",
    },
    {
      name: "production in Mate with the change on stage",
      input: {
        production: true,
        releases: lastRelease,
        stage: { runs: ["new-head"], deploying: [], mainHeads: new Map<string, string>() },
      },
      label: "On stage, ready for production",
      segment: "ready",
    },
    {
      name: "production outside Mate",
      input: { production: false, productionOutside: true },
      label: "On main",
      segment: undefined,
    },
  ] as const;
  for (const { name, input, label, segment } of groupCases) {
    const changes = cardChanges({
      open: [],
      merged: [merged],
      releases: [],
      stage: undefined,
      limit: 1,
      ...input,
    });
    const { groups } = changeGroups(changes);
    expect(
      groups.map((group) => [group.label, lineGroupOf(group)]),
      name,
    ).toEqual([[label, segment]]);
  }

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
