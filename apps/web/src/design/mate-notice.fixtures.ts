import { EnvironmentId, type MateNoticeCheck, MessageId, TurnId } from "@t3tools/contracts";
import type { ChangeNoticeRow } from "@t3tools/client-runtime/zerops";
import { projectChangeNoticeFixtures } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import type { HqChange, HqChangeRepo } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import type { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import { setupFailedNotice } from "~/components/chat/conversationNotices";
import type { MateMessageRow } from "~/components/zerops/MateMessageRow";
import type { TimelineEntry } from "~/session-logic";
import {
  callItem,
  engineRow,
  engineRun,
  engineRunCardsOfRecords,
  engineShellThreadOfRecords,
  engineThreadOfRecords,
  markerItem,
  noteItem,
  personItem,
  thoughtItem,
  workItem,
  type EngineRecords,
} from "@t3tools/client-runtime/data/fixtures";
import { engineFixtureTimeline, type EvidenceFixture, type FlowEvidence } from "./mount";
import { navigationApps } from "./navigation-apps.fixtures";
import { minutesAgo } from "./time.fixtures";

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

/** The same notice of a change that clashes in two of its repositories: each file says which. */
export const reposNotice = {
  ...repairNotice,
  item: {
    ...repairNotice.item,
    id: "colours-conflict-repos",
    about: {
      ...repairNotice.item.about,
      conflict: {
        version: 2,
        paths: ["src/index.ts", "src/theme.ts"],
        heads: { api: "b".repeat(40), web: "a".repeat(40) },
        clashes: [
          { repo: "api", paths: ["src/index.ts"] },
          { repo: "web", paths: ["src/index.ts", "src/theme.ts"] },
        ],
      },
    },
  },
} satisfies NoticeProps;

const { appId, repo, number, branch, head } = repairNotice.item.about;

/** HQ's words for a GitHub check notice: the Mate's to read, never drawn. */
const checksWords = `GitHub's checks failed on change #${number} (repository ${repo}, branch ${branch}): pull request #41 https://github.example/acme/web/pull/41, commit ${head}.`;

/** The failing checks a notice lists, as HQ sends them: name, conclusion, page. */
const checksOf = (checks: ReadonlyArray<readonly [string, string, number]>) =>
  checks.map(([name, conclusion, id]) => ({
    name,
    conclusion,
    url: `https://github.example/acme/web/actions/runs/9100/job/${id}`,
  }));

const checkNotice = (
  id: string,
  failed: ReadonlyArray<"preview-build" | "github">,
  checks?: ReadonlyArray<MateNoticeCheck>,
): NoticeProps => ({
  ...repairNotice,
  item: {
    id,
    kind: "notice",
    about: {
      appId,
      repo,
      number,
      branch,
      head,
      failed,
      ...(checks === undefined ? {} : { checks }),
    },
  },
  text: checksWords,
});

export const checkNotices = {
  github: checkNotice(
    "colours-checks",
    ["github"],
    checksOf([
      ["Release smoke", "failure", 7001],
      ["Unit tests", "timed_out", 7002],
    ]),
  ),
  many: checkNotice(
    "colours-many-checks",
    ["github"],
    checksOf([
      ["Lint", "failure", 7101],
      ["Type check", "failure", 7102],
      ["Unit tests (node 22, ubuntu-latest, shard 1 of 4)", "failure", 7103],
      ["Unit tests (node 22, ubuntu-latest, shard 2 of 4)", "failure", 7104],
      ["End-to-end", "cancelled", 7105],
      ["Release smoke", "failure", 7106],
      ["Bundle size", "action_required", 7107],
    ]),
  ),
  unread: checkNotice("colours-checks-unread", ["github"]),
};

/** The branch a change merged into, as HQ names it in the notice's about and words. */
const mergedInto = "main";

/** HQ's notice of a change merged unchecked (Merge now, unchecked): what GitHub's checks then did on the merged code. */
const mergedChecksNotice = (
  id: string,
  mergedChecks: "failed" | "unread",
  checks?: ReadonlyArray<MateNoticeCheck>,
): NoticeProps => ({
  ...repairNotice,
  item: {
    id,
    kind: "notice",
    about: {
      appId,
      repo,
      number,
      branch: mergedInto,
      head,
      mergedChecks,
      ...(checks === undefined ? {} : { checks }),
    },
  },
  text:
    mergedChecks === "failed"
      ? `Merged · GitHub's Release smoke failed on ${mergedInto}: change #${number} merged to ${mergedInto} in ${repo} without waiting for checks (Merge now, unchecked). Fix it in a new Draft only when asked.`
      : `Merged · GitHub's checks on ${mergedInto} not read: change #${number} merged to ${mergedInto} in ${repo} without waiting for checks (Merge now, unchecked).`,
});

export const mergedChecksNotices = {
  failed: mergedChecksNotice(
    "colours-merged-checks",
    "failed",
    checksOf([["Release smoke", "failure", 7201]]),
  ),
  unread: mergedChecksNotice("colours-merged-checks-unread", "unread"),
};

/** HQ's notice that a service the Mate's project was made with did not come up. */
export const serviceNotice = {
  ...repairNotice,
  item: {
    id: "worker-did-not-come-up",
    kind: "notice",
    about: {
      service: {
        name: "worker",
        serviceId: "wren-worker",
        processId: "worker-build",
        code: "zeropsYamlSetupNotFound",
      },
    },
  },
  text: 'The service "worker" of this project did not come up when the project was made.',
} satisfies NoticeProps;

const conflictingRepo: HqChangeRepo = {
  repo,
  head,
  mergedSha: null,
  landedHead: null,
  mergeability: "conflict",
  behind: true,
};
const conflictingChange: HqChange = {
  appId,
  number,
  repos: [conflictingRepo],
  branch,
  mateProjectId: "wren",
  title: "Adjust theme colours",
  body: "",
  state: "open",
  openedAt: deliveredAt,
  mergedAt: null,
  closedAt: null,
  updatedAt: deliveredAt,
  comments: 0,
  standing: { draft: null, change: { kind: "conflict", notice: "taken" } },
  may: [],
  asks: false,
  open: null,
};

export const noticeChanges = {
  conflict: conflictingChange,
  checksFailed: {
    ...conflictingChange,
    repos: [
      {
        ...conflictingRepo,
        mergeability: "clean",
        behind: false,
        pullRequest: {
          number: 41,
          url: "https://github.example/acme/web/pull/41",
          state: "open",
          checks: "failing",
        },
      },
    ],
    standing: { draft: null, change: { kind: "github-wait", reason: "checks" } },
  },
  merged: {
    ...conflictingChange,
    state: "merged",
    repos: [
      {
        ...conflictingRepo,
        mergedSha: "b".repeat(40),
        landedHead: head,
        mergeability: "already_merged",
        behind: false,
      },
    ],
    mergedAt: settledAt,
    updatedAt: settledAt,
    standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
    work: {
      key: `c:${conflictingChange.number}`,
      title: conflictingChange.title,
      state: "merged",
      stands: null,
    },
  },
  dropped: {
    ...conflictingChange,
    state: "closed",
    closedAt: settledAt,
    updatedAt: settledAt,
    repos: [{ ...conflictingRepo, mergeability: "unknown", behind: false }],
    standing: { draft: null, change: { kind: "dropped", reason: "in Mate" } },
    work: {
      key: `c:${conflictingChange.number}`,
      title: conflictingChange.title,
      state: "ended",
      stands: null,
    },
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
  baseline(`hq:${orgId}:hq-structures`, []),
  baseline(`hq:${orgId}:hq-app-changes`, []),
  baseline(`hq:${orgId}:hq-app-releases`, []),
  baseline(`hq:${orgId}:hq-app-deploys`, []),
  baseline(`hq:${orgId}:hq-app-board`, []),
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

export function timelineFixture(
  timelineEntries: TimelineProps["timelineEntries"],
  commits: ReadonlyArray<Commit>,
) {
  return {
    kind: "evidence",
    route: { path: "/conversation", entry: "/conversation" },
    props: {
      listRef: { current: null },
      timelineEntries,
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

function lifecycleEntry(event: ChangeNoticeRow): TimelineEntry {
  return { kind: "change-notice", id: event.key, createdAt: event.at, event };
}

export function noticeWithChange(
  change: HqChange,
  ending?: ChangeNoticeRow,
  notice: NoticeProps = repairNotice,
): EvidenceFixture<TimelineProps> {
  const messageId = MessageId.make(notice.item.id);
  const id = `${appId}/changes`;
  // The menu's row of the change: what navigation lists of it, no Accepted version here.
  const { acceptedVersion: _version, versions: _versions, ...listed } = change;
  const entries: TimelineEntry[] = [
    {
      kind: "message",
      id: messageId,
      createdAt: deliveredAt,
      message: {
        id: messageId,
        role: "user",
        text: notice.text,
        mateMessage: notice.item,
        turnId: null,
        createdAt: deliveredAt,
        updatedAt: deliveredAt,
        streaming: false,
      },
    },
  ];
  if (ending !== undefined) entries.push(lifecycleEntry(ending));
  return timelineFixture(entries, [
    // The menu's list names the change for a notice that reads no detail of it.
    ...navigationApps(
      orgId,
      [
        {
          id: appId,
          name: "Web",
          projectIds: ["wren"],
          changes: [
            {
              ...listed,
              repos: change.repos.map(({ repo, head }) => ({ repo, hasHead: head !== null })),
            },
          ],
        },
      ],
      hqRevision,
    ),
    baseline(`hq:${orgId}:hq-app-detail:${appId}`, [
      {
        family: "hqAppDetail",
        id,
        revision: hqRevision,
        value: { kind: "changes", value: [change], unread: 0 },
      },
    ]),
  ]);
}

export const droppedRepair = noticeWithChange(noticeChanges.dropped, {
  key: "app:web#6:closed",
  at: settledAt,
  changeRef: { appId, number, title: conflictingChange.title },
  phraseKey: "dropped",
});

export const mergedRepair = noticeWithChange(noticeChanges.merged, {
  key: "app:web#6:merged",
  at: settledAt,
  changeRef: { appId, number, title: conflictingChange.title },
  phraseKey: "merged",
});

export const commentedNotice = timelineFixture(
  [lifecycleEntry(projectChangeNoticeFixtures().commented)],
  names,
);

export const setupFailureEvidence = {
  name: "Wren",
  key: "stand-up",
  failure: { what: "the web Preview didn't come up", causes: [] },
  answer: undefined,
  onHandOver: ignore,
};

export function failedSetup(working: boolean) {
  const fixture = timelineFixture([], names);
  return {
    ...fixture,
    props: { ...fixture.props, notices: [setupFailedNotice({ ...setupFailureEvidence, working })] },
  };
}

/**
 * The run HQ's checks notice woke: the notice quoted inside its card, under the head, in the
 * failed ink while the run still works and quiet once it ends.
 */
/** The engine summarises the earlier conversation on its own after the checks run's answer. */
export function compactingAfterAnswer(): EvidenceFixture<TimelineProps> {
  const fixture = wokenByNotice(false);
  return { ...fixture, props: { ...fixture.props, compactingSince: Date.now() - 42_000 } };
}

/** A run HQ's notice woke; the replies say what the Mate found, still working and at its end. */
export function wokenByNotice(
  live: boolean,
  notice: NoticeProps = checkNotices.github,
  replies: { readonly working: string; readonly ended: string } = {
    working: "Release smoke times out on the theme switch; looking at the unit tests next.",
    ended: "The theme switch waited on a font that never loaded; both checks pass now.",
  },
): EvidenceFixture<TimelineProps> {
  const fixture = noticeWithChange(noticeChanges.checksFailed, undefined, notice);
  const run = TurnId.make("checks-run");
  const ranAt = "2026-11-25T12:02:00Z";
  const answeredAt = "2026-11-25T12:04:00Z";
  const replyId = MessageId.make("checks-reply");
  return {
    ...fixture,
    props: {
      ...fixture.props,
      isWorking: live,
      activeTurnStartedAt: live ? deliveredAt : null,
      timelineEntries: [
        ...fixture.props.timelineEntries,
        {
          kind: "work",
          id: "checks-run",
          createdAt: ranAt,
          entry: {
            id: "checks-run",
            createdAt: ranAt,
            turnId: run,
            toolCallId: "call-checks-run",
            label: "Run command",
            tone: "tool",
            itemType: "command_execution",
            command: "vp test run web/theme",
            toolLifecycleStatus: "completed",
          },
        },
        {
          kind: "message",
          id: replyId,
          createdAt: answeredAt,
          message: {
            id: replyId,
            role: "assistant",
            text: live ? replies.working : replies.ended,
            turnId: run,
            createdAt: answeredAt,
            updatedAt: answeredAt,
            streaming: live,
          },
        },
      ],
    },
  };
}

/**
 * A run the agent opened itself, woken by a background command it started: its record names the
 * command (`trigger.wokenBy`), and its card quotes that command under its head, never the other
 * one that ended between the runs.
 */
export function wokenByTask(live: boolean) {
  const key = { environmentId, conversationId: "design-mate-notice" } as never;
  const r = (n: number) => `design-mate-notice/r/${n}`;
  const s = (sec: number) => Date.parse(minutesAgo(3)) + sec * 1000;
  const records: EngineRecords = {
    runs: [
      engineRun("design-mate-notice", 1, {
        queuedAt: s(0),
        admittedAt: s(0),
        startedAt: s(0),
        endedAt: s(20),
        summary: { items: 4, calls: {}, answerItemId: `${r(1)}/i/4`, lastItemSeq: 4 },
      } as never),
      engineRun("design-mate-notice", 2, {
        queuedAt: s(120),
        admittedAt: s(120),
        startedAt: s(120),
        joins: r(1),
        trigger: { kind: "wake", cause: "self", wakeId: null, wokenBy: ["work-2"] },
        ...(live
          ? { state: "running", end: null, endedAt: null, turnState: "running" }
          : { endedAt: s(150) }),
        summary: {
          items: 1,
          calls: {},
          answerItemId: live ? null : `${r(2)}/i/1`,
          lastItemSeq: 1,
        },
      } as never),
    ],
    items: [
      {
        ...personItem(r(1), 1, "Run the unit and browser suites, then tell me."),
        seq: 1,
        at: s(0),
      },
      {
        ...workItem(r(1), 2, {
          workKind: "command",
          status: "completed",
          title: "Unit suite",
          endedAt: s(110),
        } as never),
        seq: 2,
        at: s(2),
      },
      {
        ...workItem(r(1), 3, {
          workKind: "command",
          status: "completed",
          title: "Browser suite",
          endedAt: s(60),
        } as never),
        seq: 3,
        at: s(3),
      },
      {
        ...noteItem(r(1), 4, "Both suites are running; I'll read them as they end."),
        seq: 4,
        at: s(18),
      },
      {
        ...noteItem(
          r(2),
          1,
          live ? "Reading the unit suite's output." : "The unit suite passed: 412 tests.",
        ),
        seq: 5,
        at: s(140),
      },
    ],
  };
  const thread = engineThreadOfRecords(key, records);
  const entries = thread === null ? [] : engineFixtureTimeline(thread as never);
  const fixture = timelineFixture(entries, names);
  return {
    ...fixture,
    props: {
      ...fixture.props,
      isWorking: live,
      activeTurnStartedAt: live ? new Date(s(120)).toISOString() : null,
      givenRunCards: engineRunCardsOfRecords(key, records),
    },
  };
}

/**
 * A run Claude's weekly limit cut mid-work, then the person's Continue (on Claude again, or on
 * Codex, `onAnother`): the engine's usage resume joins the cut run and is taking up its session,
 * the menu row naming it on. The view reads the thread the row lays over the records, as a Mate's
 * conversation does.
 */
export function continuedAfterLimit(onAnother: boolean) {
  const conversationId = "design-limit-continue";
  const key = { environmentId, conversationId } as never;
  const r = (n: number) => `${conversationId}/r/${n}`;
  const s = (sec: number) => Date.parse(minutesAgo(3)) + sec * 1000;
  const records = {
    runs: [
      engineRun(conversationId, 1, {
        agent: { driver: "claudeAgent", switched: false },
        queuedAt: s(0),
        admittedAt: s(0),
        startedAt: s(0),
        endedAt: s(40),
        end: { kind: "usage-limit", resetsAt: s(86_400), driver: "claudeAgent", window: "7-day" },
        summary: { items: 3, calls: {}, answerItemId: null, lastItemSeq: 3 },
      } as never),
      engineRun(conversationId, 2, {
        agent: { driver: onAnother ? "codex" : "claudeAgent", switched: onAnother },
        trigger: { kind: "wake", cause: "usage-resume", wakeId: null },
        joins: r(1),
        state: "sending",
        queuedAt: s(160),
        admittedAt: s(160),
        startedAt: null,
        endedAt: null,
        end: null,
        summary: { items: 0, calls: {}, answerItemId: null, lastItemSeq: null },
      } as never),
    ],
    items: [
      {
        ...personItem(r(1), 1, "Add a status page with the uptime and the last deploy."),
        at: s(0),
      },
      {
        ...callItem(r(1), 2, { words: "Read src/server/router.ts", endedAt: s(9) } as never),
        at: s(8),
      },
      {
        ...noteItem(r(1), 3, "You've hit your weekly limit · resets Dec 16, 2am (UTC)"),
        at: s(40),
      },
    ],
    row: engineRow(environmentId, conversationId, {
      state: { kind: "working", since: s(160), waitsOnHelpers: false },
      activeRunId: r(2) as never,
      latestRun: { id: r(2) as never, end: null, endedAt: null, turnState: "running" },
    }),
  } satisfies EngineRecords & { readonly row: unknown };
  const thread = engineThreadOfRecords(key, records);
  const v1 = { id: conversationId, projectId: "wren", session: null, latestTurn: null };
  const shell = engineShellThreadOfRecords(key, records, v1 as never);
  const fixture = timelineFixture(
    thread === null ? [] : engineFixtureTimeline(thread as never),
    names,
  );
  return {
    ...fixture,
    props: {
      ...fixture.props,
      routeThreadKey: conversationId,
      isWorking: true,
      activeTurnStartedAt: new Date(s(0)).toISOString(),
      latestTurn: shell?.latestTurn ?? null,
      runningTurnId: shell?.session?.activeTurnId ?? null,
      givenRunCards: engineRunCardsOfRecords(key, records),
    },
  };
}

/** A Board brief an expired sign-in refused, started again by the engine once its person signed in. */
export function startedAfterSignIn() {
  const conversationId = "design-signed-in-again";
  const key = { environmentId, conversationId } as never;
  const r = (n: number) => `${conversationId}/r/${n}`;
  const s = (sec: number) => Date.parse(minutesAgo(9)) + sec * 1000;
  const records: EngineRecords = {
    runs: [
      engineRun(conversationId, 1, {
        queuedAt: s(0),
        admittedAt: null,
        startedAt: null,
        endedAt: s(4),
        end: { kind: "failed", reason: "Claude's sign-in has expired.", next: null },
        taskId: "task-menu",
      } as never),
      engineRun(conversationId, 2, {
        trigger: { kind: "wake", cause: "signed-in", wakeId: null },
        joins: r(1),
        taskId: "task-menu",
        queuedAt: s(300),
        admittedAt: s(300),
        startedAt: s(302),
        endedAt: s(420),
        summary: { items: 2, calls: {}, answerItemId: `${r(2)}/i/2`, lastItemSeq: 3 },
      } as never),
    ],
    items: [
      {
        ...personItem(r(1), 1, "Fit the menu to the picture on a phone.", {
          from: { kind: "task", taskId: "task-menu", source: { kind: "board" } } as never,
          delivery: { state: "refused", at: null },
        }),
        seq: 1,
        at: s(0),
      },
      {
        ...callItem(r(2), 1, {
          words: "Edited src/menu.css",
          step: "edit",
          endedAt: s(330),
        } as never),
        seq: 2,
        at: s(320),
      },
      {
        ...noteItem(r(2), 2, "The menu now fits the picture at 390 pixels."),
        seq: 3,
        at: s(418),
      },
    ],
  };
  const thread = engineThreadOfRecords(key, records);
  const fixture = timelineFixture(
    thread === null ? [] : engineFixtureTimeline(thread as never),
    names,
  );
  return {
    ...fixture,
    props: { ...fixture.props, givenRunCards: engineRunCardsOfRecords(key, records) },
  };
}

/**
 * Claude's turn ends 0.7 s after the person steered a message into it, before reading it; the
 * engine's `/compact` joins that turn, and Claude takes the message (and a background job's notice)
 * into it and works there, so the compaction is the Mate's turn (`RunTakenUp`). A background job
 * of the ended turn still runs, as does one its helper started; `live`: the compaction's turn still
 * works, else it ended with an answer and nothing works.
 */
export function steeredIntoCompaction(live: boolean) {
  const conversationId = "design-late-steer";
  const key = { environmentId, conversationId } as never;
  const r = (n: number) => `${conversationId}/r/${n}`;
  const s = (sec: number) => Date.parse(minutesAgo(12)) + sec * 1000;
  let seq = 0;
  const at = <T extends { readonly seq: number; readonly at: number }>(item: T, sec: number): T => {
    seq += 1;
    return { ...item, seq, rev: seq, at: s(sec) };
  };
  const ended = s(653);
  const records = {
    runs: [
      engineRun(conversationId, 1, {
        queuedAt: s(0),
        admittedAt: s(0),
        startedAt: s(0),
        endedAt: s(40),
        summary: { items: 3, calls: {}, answerItemId: `${r(1)}/i/3`, lastItemSeq: 3 },
      } as never),
      engineRun(conversationId, 2, {
        trigger: { kind: "wake", cause: "self", wakeId: null, wokenBy: ["job-suite"] },
        joins: r(1),
        queuedAt: s(60),
        admittedAt: s(60),
        startedAt: s(60),
        endedAt: ended,
        summary: { items: 9, calls: { command: 2 }, answerItemId: `${r(2)}/i/8`, lastItemSeq: 12 },
      } as never),
      engineRun(conversationId, 3, {
        trigger: { kind: "wake", cause: "compaction", wakeId: null },
        joins: r(2),
        ...(live ? { state: "running", end: null, endSource: null, endedAt: null } : {}),
        queuedAt: ended,
        admittedAt: ended,
        startedAt: ended + 1_200,
        ...(live ? {} : { endedAt: s(700) }),
        summary: {
          items: 5,
          calls: { command: 2 },
          answerItemId: live ? null : `${r(3)}/i/4`,
          lastItemSeq: 19,
        },
      } as never),
    ],
    items: [
      at(
        personItem(r(1), 1, "Rebuild the website and the landing pages, then lint and test them."),
        0,
      ),
      at(
        callItem(r(1), 20, {
          words: "Run the unit suite",
          tool: { name: "Bash" },
          shows: {
            toolName: "Bash",
            input: {
              command: "vp test run",
              description: "Run the unit suite",
              run_in_background: true,
            },
            rawOutput: { content: "Command running in background with ID: job-suite" },
          },
          endedAt: s(4),
        } as never),
        4,
      ),
      at(
        workItem(r(1), 2, {
          work: "job-suite",
          call: `${r(1)}/i/20`,
          workKind: "shell",
          status: "completed",
          title: "Run the unit suite",
          endedAt: s(59),
        } as never),
        5,
      ),
      at(
        noteItem(
          r(1),
          3,
          "The unit suite is running in the background; I'll read it when it ends.",
        ),
        40,
      ),
      at(callItem(r(2), 1, { words: "Read the unit suite's output", endedAt: s(70) } as never), 65),
      at(
        callItem(r(2), 20, {
          words: "Build the website and landing pages, test and lint",
          tool: { name: "Bash" },
          shows: {
            toolName: "Bash",
            input: {
              command: "vp run build && vp check",
              description: "Build the website and landing pages, test and lint",
              run_in_background: true,
            },
            rawOutput: { content: "Command running in background with ID: job-build" },
          },
          endedAt: s(149),
        } as never),
        149,
      ),
      at(
        workItem(r(2), 2, {
          work: "job-build",
          call: `${r(2)}/i/20`,
          workKind: "shell",
          status: "running",
          title: "Build the website and landing pages, test and lint",
        } as never),
        150,
      ),
      at(
        workItem(r(2), 3, {
          work: "job-fix",
          workKind: "helper",
          status: "running",
          title: "Fix the landing page's broken links",
        } as never),
        200,
      ),
      at(
        callItem(r(2), 4, {
          words: "Edited src/pages/pricing.tsx",
          step: "edit",
          endedAt: s(260),
        } as never),
        255,
      ),
      at(
        callItem(r(2), 21, {
          words: "Lint the site",
          tool: { name: "Bash" },
          shows: {
            toolName: "Bash",
            input: { command: "vp lint", description: "Lint the site", run_in_background: true },
            rawOutput: { content: "Command running in background with ID: job-lint" },
          },
          endedAt: s(399),
        } as never),
        399,
      ),
      at(
        workItem(r(2), 5, {
          work: "job-lint",
          call: `${r(2)}/i/21`,
          workKind: "shell",
          status: "completed",
          title: "Lint the site",
          endedAt: s(420),
        } as never),
        400,
      ),
      at(
        {
          ...workItem(r(2), 6, {
            work: "job-typecheck",
            workKind: "shell",
            status: "running",
            title: "Type-check the landing pages",
          } as never),
          by: { kind: "helper", helperId: "job-fix" },
        } as never,
        630,
      ),
      at(
        callItem(r(2), 7, { words: "Ran the pricing page's tests", endedAt: s(600) } as never),
        560,
      ),
      at(
        noteItem(r(2), 8, "My part of the fixes is done. Next I'm checking the build's output."),
        645,
      ),
      at(
        personItem(r(2), 9, "Why does the build say 32 vCPUs here when the service has 8?", {
          delivery: { state: "steered", at: ended - 700 },
        } as never),
        652.3,
      ),
      at(markerItem(r(3), 1, { kind: "compacted" }), 655),
      at(thoughtItem(r(3), 2, "The person asks where the 32 vCPUs come from."), 656),
      at(callItem(r(3), 3, { words: "Read the service's scaling", endedAt: s(662) } as never), 658),
      at(
        callItem(r(3), 20, {
          words: "Type-check, test, lint and build",
          tool: { name: "Bash" },
          shows: {
            toolName: "Bash",
            input: {
              command: "vp run typecheck && vp test && vp check && vp run build",
              description: "Type-check, test, lint and build",
              run_in_background: true,
            },
            rawOutput: { content: "Command running in background with ID: job-check" },
          },
          endedAt: s(679),
        } as never),
        679,
      ),
      at(
        workItem(r(3), 5, {
          work: "job-check",
          call: `${r(3)}/i/20`,
          workKind: "shell",
          status: "running",
          title: "Type-check, test, lint and build",
        } as never),
        680,
      ),
      at(
        noteItem(
          r(3),
          4,
          "The 32 vCPUs are the build container's, not your service's: builds run on their own machine, and your service still has 8.",
          { answer: !live } as never,
        ),
        690,
      ),
    ],
    row: engineRow(
      environmentId,
      conversationId,
      live
        ? {
            state: { kind: "working", since: ended + 1_200, waitsOnHelpers: false },
            activeRunId: r(3) as never,
            latestRun: { id: r(3) as never, end: null, endedAt: null, turnState: "running" },
          }
        : {},
    ),
    header: {
      activeRunId: live ? (r(3) as never) : null,
      latestRunId: r(3) as never,
      runStatus: live ? "running" : "ready",
    },
  } satisfies EngineRecords & { readonly row: unknown };
  const thread = engineThreadOfRecords(key, records);
  const v1 = { id: conversationId, projectId: "wren", session: null, latestTurn: null };
  const shell = engineShellThreadOfRecords(key, records, v1 as never);
  const fixture = timelineFixture(
    thread === null ? [] : engineFixtureTimeline(thread as never),
    names,
  );
  return {
    ...fixture,
    props: {
      ...fixture.props,
      routeThreadKey: conversationId,
      isWorking: live,
      activeTurnStartedAt: live ? new Date(ended + 1_200).toISOString() : null,
      latestTurn: shell?.latestTurn ?? null,
      runningTurnId: shell?.session?.activeTurnId ?? null,
      givenRunCards: engineRunCardsOfRecords(key, records),
    },
  };
}
