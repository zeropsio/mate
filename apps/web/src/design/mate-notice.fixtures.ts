import { EnvironmentId, MessageId } from "@t3tools/contracts";
import { changeNoticeFixtures } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import type { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import type { MateMessageRow } from "~/components/zerops/MateMessageRow";
import type { TimelineEntry } from "~/session-logic";
import type { EvidenceFixture, FlowEvidence } from "./mount";

type NoticeProps = ComponentProps<typeof MateMessageRow>;
type TimelineProps = ComponentProps<typeof MessagesTimeline>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;

const orgId = "notice-fixture";
const deliveredAt = "2026-11-25T12:00:00Z";
const settledAt = "2026-11-25T12:10:00Z";
const environmentId = EnvironmentId.make("environment-wren");
const hqRevision = { kind: "hq", incarnation: orgId, revision: 1 } as const;
const ignore = () => undefined;

export const repairNotice = {
  item: {
    id: "colours-conflict",
    kind: "notice",
    about: {
      appId: "app",
      repo: "web",
      number: 6,
      branch: "colours",
      head: "a".repeat(40),
      conflict: { version: 2, paths: ["web/index.ts", "web/theme.ts"] },
    },
  },
  text: "Please merge main into the branch for change #6 of web, resolve the conflicts, and push the branch.",
  mateName: "Wren",
  markdownCwd: undefined,
  threadRef: undefined,
  skills: [],
} satisfies NoticeProps;

const { appId, repo, number, branch, head } = repairNotice.item.about;

const conflictingChange: HqChange = {
  appId,
  repo,
  number,
  branch,
  head,
  mateProjectId: "wren",
  title: "Adjust theme colours",
  body: "",
  state: "open",
  mergedSha: null,
  landedHead: null,
  openedAt: deliveredAt,
  mergedAt: null,
  closedAt: null,
  updatedAt: deliveredAt,
  mergeability: "conflict",
  behind: true,
  comments: 0,
  standing: { draft: null, change: { kind: "conflict", mateAsked: true } },
  may: [],
  asks: false,
};

export const noticeChanges = {
  conflict: conflictingChange,
  merged: {
    ...conflictingChange,
    state: "merged",
    mergedSha: "b".repeat(40),
    landedHead: head,
    mergedAt: settledAt,
    updatedAt: settledAt,
    mergeability: "already_merged",
    behind: false,
    standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
  },
  dropped: {
    ...conflictingChange,
    state: "closed",
    closedAt: settledAt,
    updatedAt: settledAt,
    mergeability: "unknown",
    behind: false,
    standing: { draft: null, change: { kind: "dropped", reason: "in Mate" } },
  },
} satisfies Record<string, HqChange>;

function baseline(scope: Baseline["scope"], rows: Baseline["rows"]): Baseline {
  return {
    kind: "baseline-commit",
    scope,
    generation: 0,
    via: scope.startsWith("hq:") ? "hq-stream" : "zerops-read",
    members: rows.map(({ id }) => id),
    rows,
  };
}

const names = [
  baseline(`hq:${orgId}:hq-apps`, []),
  baseline(`hq:${orgId}:hq-placements`, [
    {
      family: "placement",
      id: "wren",
      revision: hqRevision,
      value: {
        projectId: "wren",
        appId: null,
        name: "Wren",
        kind: "mate",
        mate: { face: "", madeBy: null, standupRequestedBy: null },
      },
    },
  ]),
  baseline(`zerops:${orgId}:members:${orgId}`, [
    {
      family: "organizationMembers",
      id: orgId,
      revision: { kind: "zerops", version: null },
      value: [
        { id: "ada", name: "Ada K.", firstName: "Ada" },
        { id: "ada-other", name: "Ada N.", firstName: "Ada" },
        { id: "dana", name: "Dana", firstName: "Dana" },
        { id: "sam", name: "Sam R.", firstName: "Sam" },
        { id: "sam-other", name: "Sam L.", firstName: "Sam" },
      ].map(({ id, name, firstName }) => ({
        id: `member-${id}`,
        userId: id,
        status: "ACTIVE" as const,
        user: { id, fullName: name, firstName, avatar: null },
      })),
    },
  ]),
];

function timelineFixture(entry: TimelineEntry, commits: ReadonlyArray<Commit>) {
  return {
    kind: "evidence",
    route: { path: "/conversation", entry: "/conversation" },
    props: {
      listRef: { current: null },
      timelineEntries: [entry],
      routeThreadKey: "design-mate-notice",
      activeThreadEnvironmentId: environmentId,
      isWorking: false,
      activeTurnStartedAt: null,
      latestTurn: null,
      runningTurnId: null,
      onImageExpand: ignore,
      markdownCwd: undefined,
      resolvedTheme: "light",
      timestampFormat: "24-hour",
      workspaceRoot: undefined,
      anchorMessageId: null,
      onAnchorReady: ignore,
      contentInsetEndAdjustment: 0,
      liveFollowEnabled: true,
      onIsAtEndChange: ignore,
      onPersonInput: ignore,
      onManualNavigation: ignore,
    },
    evidence: {
      viewer: { activeOrganization: null, user: null },
      atomSeeds: {
        mates: new Map([
          [
            environmentId,
            {
              name: "Wren",
              projectId: "wren",
              project: undefined,
              tint: "sky",
              shape: "pick",
              projectUrl: "https://app.example.test/project/wren",
              connected: true,
            },
          ],
        ]),
      },
      account: { orgId, commits },
    },
  } satisfies EvidenceFixture<TimelineProps>;
}

export function noticeWithChange(change: HqChange) {
  const messageId = MessageId.make(repairNotice.item.id);
  const id = `${appId}/changes`;
  return timelineFixture(
    {
      kind: "message",
      id: messageId,
      createdAt: deliveredAt,
      message: {
        id: messageId,
        role: "user",
        text: repairNotice.text,
        mateMessage: repairNotice.item,
        turnId: null,
        createdAt: deliveredAt,
        updatedAt: deliveredAt,
        streaming: false,
      },
    },
    [
      baseline(`hq:${orgId}:hq-app-detail:${appId}`, [
        {
          family: "hqAppDetail",
          id,
          revision: hqRevision,
          value: { kind: "changes", value: [change] },
        },
      ]),
    ],
  );
}

export function changeNotice(n: keyof typeof changeNoticeFixtures) {
  const event = changeNoticeFixtures[n];
  return timelineFixture(
    { kind: "change-notice", id: event.key, createdAt: event.at, event },
    names,
  );
}
