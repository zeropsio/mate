import type { AppAddress, FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { LiveTab } from "~/components/zerops/work/LiveTab";
import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const tag = "v0.2.0";
const at = new Date(2026, 11, 1, 14, 2).toISOString();
const { app, changes, mates } = workFixture({ production: 30 });
const empty = workFixture({ draft: 1, stage: 2 }, { production: false });
const mine = workFixture(
  { draft: 6, preview: 3, production: 30 },
  {
    shared: true,
    arriveAfterPaint: true,
    merge: { picture: new URL("./live-preview.htm?no-inline", import.meta.url) },
  },
);
const address: AppAddress = {
  key: "deleteme.app",
  host: "deleteme.app",
  url: new URL("./live-preview.htm?no-inline", import.meta.url).href,
  place: "production",
  kind: "production",
  answers: "serves",
  tab: `Live ${tag}`,
  line: ["Live", tag, "14:02"],
  versionKey: tag,
};
const place: PlaceLine = {
  kind: "production",
  name: "prod",
  projectId: "delete-me-production",
  dot: "running",
  words: ["Running"],
  trouble: false,
  addresses: [address],
  addressVersion: {
    kind: "production",
    environmentId: "delete-me-production",
    projectId: "delete-me-production",
    release: tag,
    line: ["Live", tag, "14:02"],
  },
};
const merged: ReadonlyArray<FlowPullRequest> = changes.map((change) => ({
  repository: change.repo,
  number: change.number,
  title: change.title,
  kind: "code",
  mateProjectId: change.mateProjectId,
  url: undefined,
  baseBranch: "main",
  headSha: undefined,
  merged: true,
  mergedAt: change.mergedAt ?? undefined,
  line: `#${String(change.number)}`,
  updatedAt: change.updatedAt,
}));
const nextRelease = {
  tag: "v0.2.1",
  taggedAt: at,
  history: {
    ranges: [],
    changes: [{ repo: "appdev", number: 124, title: "Keep restored dates" }],
    commitCount: 1,
    outsideCommitCount: 0,
  },
};
const release = {
  tag,
  taggedAt: at,
  history: {
    ranges: [],
    changes: changes.toReversed().map(({ repo, number, title }) => ({ repo, number, title })),
    commitCount: changes.length,
    outsideCommitCount: 0,
  },
};
const live = defineFlow(
  { title: workStates.title, area: workStates.area, states: [{ id: "live", label: "live" }] },
  {
    view: LiveTab,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    states: {
      live: {
        className: "p-4",
        groupId: app.id,
        groupRead: "known",
        items: [],
        mateOf: (projectId) => {
          const mate = mates.find((candidate) => candidate.projectId === projectId);
          return mate === undefined ? undefined : { name: mate.name, tint: "violet" };
        },
        merged,
        place,
        releases: [nextRelease, release],
      },
    },
  },
);
const page = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "live-not-yet", label: "live-not-yet" },
      { id: "live-mine", label: "live-mine" },
    ],
  },
  {
    view: WorkPage,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    states: {
      "live-not-yet": {
        kind: "evidence",
        props: {
          target: { groupId: empty.app.id, tab: "draft" },
          threadRef: {
            environmentId: EnvironmentId.make("work-design"),
            threadId: ThreadId.make("live-not-yet"),
          },
        },
        evidence: empty.evidence,
      },
      "live-mine": {
        kind: "evidence",
        props: {
          target: { groupId: mine.app.id, tab: "production" },
          threadRef: {
            environmentId: EnvironmentId.make("work-design"),
            threadId: ThreadId.make("live-mine"),
          },
        },
        evidence: { ...mine.evidence, workMine: { groupId: mine.app.id, mine: true } },
      },
    },
  },
);

export default {
  live: stateElement(live, "live"),
  "live-not-yet": stateElement(page, "live-not-yet"),
  "live-mine": stateElement(page, "live-mine"),
};
