import { expect, it } from "vite-plus/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { HqNavigationChange } from "@t3tools/shared/hqStream";
import { ReleaseHistory } from "@t3tools/shared/hqRelease";
import { Schema } from "effect";
import {
  knownCopies,
  pooledDraftRead,
  previewStageRead,
} from "@t3tools/client-runtime/zerops/__fixtures__/addressFacts";
import {
  projectChangeNoticeFixtures,
  skippedStageReason,
} from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import { changeStageLifecycle, droppedRepair, mergedRepair } from "~/design/mate-notice.fixtures";
import type { TimelineEntry } from "~/session-logic";
import {
  changeNoticeRows,
  canViewChange,
  changeReviewActions,
  changeStandingWords,
  mateAddressSites,
  mateStandingRows,
  mateStandingStrip,
  mostUrgentStanding,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { flowChange } from "@t3tools/client-runtime/zerops/projectFlow";
import { poolPairsOf } from "@t3tools/client-runtime/zerops/serviceMap";
import {
  changeNoticeLiterals as N,
  navigationStandingLiteral,
  navigationStandingLiterals,
  noticeStackLiterals,
  readyDraftReader,
  standingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { standingEnded, standingRow } from "@t3tools/client-runtime/zerops/standingTable";
import { deriveTimelineEntries } from "~/session-logic";
import {
  conversationChangeNotices,
  conversationReleases,
  mateChangesByNumber,
} from "~/zerops/useZeropsChangeLandedEvents";
import { deriveMessagesTimelineRows } from "../chat/MessagesTimeline.logic";
import { chatStandingRow } from "../chat/runResult.logic";
import { mateNoticeLook } from "./MateMessageRow.logic";
import { overviewStandingRows } from "./projects/projectsPageRows";
import { mateHeaderReview, menuStandingItem, reviewMarkOf } from "./SidebarProjectReview.logic";
import { ProjectReviewMarks } from "./SidebarProjectReview";
import { mateSitesRows } from "./SidebarProjectSites.logic";
import { releaseOfferView } from "./proposal/productionAsk.logic";
import { lineMarkOf } from "./system/projectLine.logic";

// witness: apps/web/src/components/zerops/SidebarProjectReview.tsx | door={draft !== undefined} → door={false}
it("MN277: A sidebar mark for one readable Draft opens its review sheet while the Mate works", () => {
  const change = navigationStandingLiteral(3, "Add the contact page", L.working);
  const item = menuStandingItem({
    change,
    among: [change],
    groupId: "app",
    by: undefined,
    reader: { mateName: "Wren", person: () => undefined, clock: (at) => at },
  });
  expect(item?.target).toEqual({ kind: "change", groupId: "app", repository: "web", number: 3 });
  const html = renderToStaticMarkup(
    createElement(ProjectReviewMarks, {
      groupId: "app",
      projectName: "Sprig",
      items: item === undefined ? [] : [item],
      release: undefined,
    }),
  );
  expect(html).toMatch(/<span[^>]+aria-label="View Draft #3 Add the contact page"/u);
  expect(html).toContain("cursor-pointer");
});

// witness: packages/shared/src/hqRelease.ts | removed: Schema.optionalKey(Schema.Array(ReleaseHistoryChange)), →
it("MN274: A completed rollback appears in the conversation of work that it removes", () => {
  const history = Schema.decodeSync(ReleaseHistory)({
    ranges: [],
    changes: [],
    removed: [{ repo: "web", number: 3, title: "Make a wider table" }],
    commitCount: 0,
    outsideCommitCount: 0,
  });
  const taggedAt = "2026-11-30T08:30:00.000Z";
  const event = {
    key: "release-ended:v0.1.2:live",
    tag: "v0.1.2",
    taggedAt,
    outcome: "live",
    rollbackOf: "v0.1.0",
    endedAt: "2026-11-30T08:40:00.000Z",
    cause: undefined,
    stillRuns: undefined,
  } as const;
  const input = {
    events: [event],
    releases: [{ tag: event.tag, taggedAt, history }],
    messages: [{ text: "", createdAt: "2026-11-30T08:00:00.000Z" }],
    hqAddress: undefined,
    asks: [],
  };
  expect(conversationReleases({ ...input, mine: new Set(["web#3"]) })).toEqual([event]);
  expect(conversationReleases({ ...input, mine: new Set(["api#3"]) })).toEqual([]);
});

// witness: apps/web/src/zerops/useZeropsChangeLandedEvents.ts | const carried = history?.changes.filter(isOurs) ?? []; → const carried = history?.changes ?? [];
it("MN305: A live release leaves a chat row for each carried change that belongs to the conversation, using its release title.", () => {
  const at = "2026-11-30T08:30:00.000Z";
  const event = {
    key: "live:v2",
    tag: "v2",
    taggedAt: at,
    endedAt: at,
    outcome: "live",
    cause: undefined,
    stillRuns: undefined,
  } as const;
  const changes = [
    { repo: "web", number: 2, title: "Green buttons" },
    { repo: "web", number: 3, title: "Wider table" },
    { repo: "api", number: 4, title: "Inventory" },
  ];
  expect(
    conversationReleases({
      events: [event],
      releases: [{ tag: event.tag, taggedAt: at, history: { changes } }],
      messages: [{ text: "", createdAt: "2026-11-30T08:00:00.000Z" }],
      hqAddress: undefined,
      asks: ["2026-11-30T08:20:00.000Z"],
      mine: new Set(["web#2", "web#3"]),
    }),
  ).toEqual([
    { ...event, key: "live:v2:web#2", changeTitle: "Green buttons" },
    { ...event, key: "live:v2:web#3", changeTitle: "Wider table" },
  ]);
});

// witness: apps/web/src/components/zerops/proposal/productionAsk.logic.ts | outcome.historical === true || outcome.rollbackOf !== undefined → outcome.rollbackOf !== undefined
it("MN275: A release ask describes a previous success in the past tense and names a rollback as a rollback", () => {
  const taggedAt = "2026-11-30T08:30:00.000Z";
  const event = {
    key: "release-ended:v0.1.2:live",
    tag: "v0.1.2",
    taggedAt,
    outcome: "live",
    endedAt: taggedAt,
    cause: undefined,
    stillRuns: undefined,
  } as const;
  const input = {
    params: { head: "f".repeat(40), suggestion: event.tag },
    askedAt: "2026-11-30T08:00:00.000Z",
    live: undefined,
    releases: [event],
    newerAsk: false,
    decision: undefined,
    decisionKnown: true,
    address: "https://app.example.com",
    by: null,
    at: null,
  };
  expect(
    releaseOfferView({ ...input, ended: [{ ...event, historical: true }] }).state,
  ).toMatchObject({ kind: "done", words: "v0.1.2 went live" });
  expect(
    releaseOfferView({ ...input, ended: [{ ...event, rollbackOf: "v0.1.0" }] }).state,
  ).toMatchObject({ kind: "done", words: "Rolled back to v0.1.0 as v0.1.2" });
});

const groupId = "app";
const reader = { mateName: "Wren", person: () => undefined, clock: (at: string) => at };

// witness: apps/web/src/components/chat/runResult.logic.ts | const label = status.press === "Stop" ? "View" : (askToMerge?.label ?? button); → const label = status.press === "Stop" ? "View" : button;
it("MN306: The result box names HQ's merge recipient when Ask is offered and opens Review for the same change.", () => {
  const change = { ...N.accepted, ...L.mergeableAuthorMayAsk, mergeCandidates: ["ada"] };
  const author = {
    ...reader,
    userId: "dana",
    person: (id: string) => (id === "ada" ? "Ada K." : undefined),
  };
  expect(chatStandingRow(change, groupId, author)?.action).toEqual({
    kind: "review",
    label: "Ask Ada K. to merge",
    sentence: expect.any(String),
    target: { kind: "change", groupId, repository: change.repo, number: change.number },
  });
  expect(
    chatStandingRow(
      { ...change, ...L.mergeableAuthorHasAsked, asked: { userId: "ada", at: change.updatedAt } },
      groupId,
      author,
    )?.action,
  ).toMatchObject({ label: "View" });
});

// witness: apps/web/src/components/chat/conversation.logic.ts | return drawnNotices.has(event.phraseKey); → return event.phraseKey !== "merged-by-person" && drawnNotices.has(event.phraseKey);
it("MN300: The author's chat draws a Merge row with the person HQ recorded merging the change.", () => {
  const change = {
    ...N.merged,
    merge: { id: "merge", state: "merged", via: "hq", version: 1, by: "ada" },
  } as const satisfies HqChange;
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      [],
      [],
      [],
      [],
      [],
      changeNoticeRows([change], "mate", "dana"),
    ),
    isWorking: false,
    activeTurnStartedAt: null,
  });
  expect(rows).toContainEqual(
    expect.objectContaining({
      kind: "event",
      event: expect.objectContaining({
        type: "change-notice",
        event: expect.objectContaining({ phraseKey: "merged-by-person", personId: "ada" }),
      }),
    }),
  );
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | if (endedChanges.has(changeRoutePath(appId, repo, number))) return null; → if (endedChanges.has(changeRoutePath(appId, repo, number)) && fromMate.settled !== undefined) return null;
it("MN249: A Merge or Drop settles the repair notice for that exact change.", () => {
  const visible = (timelineEntries: ReadonlyArray<TimelineEntry>) =>
    deriveMessagesTimelineRows({
      timelineEntries,
      isWorking: false,
      activeTurnStartedAt: null,
    }).flatMap((row) => (row.kind === "mate-message" ? [row.id] : []));

  for (const { props } of [droppedRepair, mergedRepair]) {
    const [repair, ending] = props.timelineEntries;
    if (repair?.kind !== "message" || ending?.kind !== "change-notice")
      throw new Error("Expected a repair and its change outcome");
    expect(visible([repair, ending])).toEqual([]);
    expect(visible([repair])).toEqual([repair.id]);
    for (const other of [{ appId: "another-app" }, { repo: "another-repo" }, { number: 7 }]) {
      expect(
        visible([
          repair,
          {
            ...ending,
            event: { ...ending.event, changeRef: { ...ending.event.changeRef, ...other } },
          },
        ]),
      ).toEqual([repair.id]);
    }
  }
});

function menuItem(
  change: (typeof navigationStandingLiterals)[number],
  among = navigationStandingLiterals,
) {
  return menuStandingItem({ change, among, groupId, by: undefined, reader });
}

// witness: apps/web/src/components/chat/runResult.logic.ts | const { phraseKey, presses, number, title, words, button, repository, askToMerge } = line; → const { presses, number, title, words, button, repository, askToMerge } = line; const phraseKey = "mergeable";
it("MN182: The overview, menu and chat use the strip's standing phrase and offers for each HQ answer in their given order; breaks: the overview says ready to merge above a strip that says it conflicts.", () => {
  const overview = overviewStandingRows(navigationStandingLiterals, "mate", reader);
  const menus = navigationStandingLiterals.map((change) => menuItem(change));
  const chats = navigationStandingLiterals.map((change) =>
    chatStandingRow(change, groupId, reader),
  );
  expect(overview.map((row) => row.number)).toEqual(
    navigationStandingLiterals.map((row) => row.number),
  );
  const strip = new Map(
    mateStandingRows(navigationStandingLiterals, reader).map((row) => [row.number, row]),
  );
  for (const [index, change] of navigationStandingLiterals.entries()) {
    const standing = standingRow(change)!;
    const menu = menus[index];
    const chat = chats[index];
    expect(overview[index]).toMatchObject(standing);
    expect(menu?.standingLine).toMatchObject(standing);
    expect(chat).toMatchObject({ phraseKey: standing.phraseKey, presses: standing.presses });
    const stripRow = strip.get(change.number);
    if (stripRow !== undefined) expect(stripRow.phraseKey).toBe(standing.phraseKey);
    if (!canViewChange(standing)) {
      expect(overview[index]?.button).toBeUndefined();
      expect(menu?.standingLine?.button).toBeUndefined();
      expect(chat?.action).toBeNull();
    } else {
      const button = overview[index]?.button;
      expect(button).toBeDefined();
      if (stripRow !== undefined) expect(button).toBe(stripRow.button);
      expect(menu?.standingLine?.button).toBe(button);
      // An ended change's box offers nothing in the chat: its number in the words opens it.
      if (standingEnded(standing)) expect(chat?.action).toBeNull();
      else
        expect(chat?.action).toMatchObject({ kind: "review", target: { number: change.number } });
    }
  }
});

// witness: apps/web/src/zerops/useZeropsChangeLandedEvents.ts | mentioned.has(`${row.changeRef.repo}#${row.changeRef.number}`) && →
it("MN183: Chat draws each Acceptance and Merge once in fact order for the changes this conversation names.", () => {
  const { acceptedVersion: _accepted, versions: _versions, ...record } = N.closedOnGitHub;
  const dropped = {
    ...record,
    ...L.droppedInMate,
    number: 2,
    closedAt: "2026-01-15T08:30:00.000Z",
  } satisfies HqChange;
  const otherThread = { ...N.closedOnGitHub, number: 3 };
  const mergedAsPartOf = {
    ...record,
    ...L.mergedAsPartOf,
    number: 4,
    closedAt: "2026-01-15T08:24:00.000Z",
  } satisfies HqChange;
  const { merge: _merge, ...merged } = N.merged;
  const notices = changeNoticeRows(
    [merged, dropped, otherThread, merged, mergedAsPartOf],
    "mate",
    "dana",
  );
  const placed = conversationChangeNotices(
    notices,
    [{ text: "", createdAt: record.openedAt }],
    undefined,
    new Set(["web#1", "web#2", "web#4"]),
    mateChangesByNumber([], "mate"),
  );
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries([], [], [], [], [], placed),
    isWorking: false,
    activeTurnStartedAt: null,
  });
  expect(placed.map((row) => row.phraseKey)).toEqual([
    "accepted",
    "merged-in-mate",
    "merged-as-part-of",
    "dropped-in-mate",
  ]);
  expect(
    rows.flatMap((row) =>
      row.kind === "event" && row.event.type === "change-notice" ? [row.event.event.key] : [],
    ),
  ).toEqual(placed.slice(0, 3).map((row) => row.key));
  expect(
    conversationChangeNotices(
      notices,
      [{ text: "", createdAt: "2026-01-15T08:15:00.000Z" }],
      undefined,
      new Set(["web#1"]),
      mateChangesByNumber([], "mate"),
    ).map((row) => row.phraseKey),
  ).toEqual(["merged-in-mate"]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts | return drawnNotices.has(event.phraseKey); → return event.phraseKey !== "on-stage" && drawnNotices.has(event.phraseKey);
it("MN318: The timeline places Stage success and failure among the conversation's change facts.", () => {
  const { timelineEntries } = changeStageLifecycle.props;
  const rows = deriveMessagesTimelineRows({
    timelineEntries,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  const stageRows = rows.flatMap((row) =>
    row.kind === "event" &&
    row.event.type === "change-notice" &&
    (row.event.event.phraseKey === "on-stage" || row.event.event.phraseKey === "stage-failed")
      ? [row.event.event]
      : [],
  );
  expect(stageRows).toMatchObject([
    { phraseKey: "on-stage", changeRef: { title: "Search" } },
    {
      phraseKey: "stage-failed",
      changeRef: { title: "Inbox" },
      state: { reason: skippedStageReason },
    },
  ]);
});

// witness: apps/web/src/zerops/useZeropsChangeLandedEvents.ts | (row.phraseKey !== "preview-failed" || !toldFailures.has(row.buildId)), → (row.phraseKey !== "preview-failed" || toldFailures.has(row.buildId)),
it("MN308: A delivered repair notice is the chat's only row for the Preview build it names.", () => {
  const failure = projectChangeNoticeFixtures().previewFailed;
  if (failure.phraseKey !== "preview-failed") throw new Error("Missing failed Preview build");
  const { item } = noticeStackLiterals.previewFailure;
  const told = { ...item, about: { ...item.about, buildId: failure.buildId } };
  const place = (mateMessage?: typeof told) =>
    conversationChangeNotices(
      [failure],
      [{ text: "", createdAt: N.accepted.openedAt, mateMessage }],
      undefined,
      new Set([`${failure.changeRef.repo}#${failure.changeRef.number}`]),
      mateChangesByNumber([N.accepted], N.accepted.mateProjectId),
    );
  expect(place()).toEqual([failure]);
  expect(place(item)).toEqual([failure]);
  expect(place(told)).toEqual([]);
  expect(mateNoticeLook(told, N.accepted).heading).toBe('"Colours" did not pass on the Preview');
});

// witness: apps/web/src/zerops/useZeropsChangeLandedEvents.ts | if (change !== undefined) named.add(`${change.repo}#${number}`); → if (change !== undefined && left.size > 0) named.add(`${change.repo}#${number}`);
it("MN251: A conversation that names its Mate's change by number alone places that change's notices; breaks: the author drops or accepts a change in the chat that made it and the chat says nothing.", () => {
  const dropped = {
    ...N.closedOnGitHub,
    ...L.droppedInMate,
    number: 2,
    closedAt: "2026-01-15T08:30:00.000Z",
  } satisfies HqChange;
  const other = { ...dropped, repo: "api", mateProjectId: "another-mate" };
  const twin = { ...dropped, repo: "api" };
  const longer = { ...dropped, number: 21 };
  const placed = (
    text: string,
    changes: ReadonlyArray<HqChange> = [dropped, other, longer],
    createdAt: string = dropped.openedAt,
  ) =>
    conversationChangeNotices(
      changeNoticeRows(changes, "mate", "dana"),
      [{ text, createdAt }],
      undefined,
      new Set(),
      mateChangesByNumber(changes, "mate"),
    ).map(({ changeRef, phraseKey }) => `${changeRef.repo}#${changeRef.number} ${phraseKey}`);

  expect(placed("Never merge Draft #2")).toEqual(["web#2 accepted", "web#2 dropped-in-mate"]);
  expect(placed("#2 again: **#2**, (#2)", [dropped, dropped])).toEqual([
    "web#2 accepted",
    "web#2 dropped-in-mate",
  ]);
  expect(placed("Draft #2", [dropped], "2026-01-15T08:20:00.000Z")).toEqual([
    "web#2 dropped-in-mate",
  ]);
  expect(placed("Never merge Draft #2", [dropped, twin])).toEqual([]);
  expect(placed("Draft #2", [other])).toEqual([]);
  for (const text of [
    "v#2 abc#2 ##2 #2x #3",
    "`#2`",
    "```\n#2 DONE 0.3s\n```",
    "```\n#2 DONE",
    "[#2](https://github.example/o/r/pull/2)",
    "https://elsewhere.example/#2",
  ])
    expect(placed(text)).toEqual([]);
  expect(placed("#21")).toEqual(["web#21 accepted", "web#21 dropped-in-mate"]);
});

// witness: packages/client-runtime/src/zerops/mateAddresses.ts | draftDisposition(change) === "open"; → draftDisposition(change) === "open" && (change.may?.length ?? 0) > 0;
it("MN181: Each reader surface shows an HQ Draft with View and no author presses when may is empty; breaks: a colleague loses a Draft on one surface.", () => {
  const change = Schema.decodeSync(HqNavigationChange)(
    navigationStandingLiteral(1, "Colours", readyDraftReader),
  );
  const { acceptedVersion: _accepted, versions: _versions, ...record } = N.accepted;
  const firstAt = record.openedAt;
  const { value: lease } = pooledDraftRead;
  const { snapshots } = previewStageRead;
  const author = {
    ...record,
    ...L.ready,
    state: "open",
    title: change.title,
    body: "Bring back the original palette.",
    branch: lease.branch,
    authorUserId: "dana",
    revision: { head: "a".repeat(40), text: "words-1", state: "ready" },
  } satisfies HqChange;
  const detail = { ...author, ...readyDraftReader };
  const [overview] = overviewStandingRows([change], "mate", reader);
  const named = { ...reader, person: () => "Dana" };
  const standing = mateStandingRows([{ ...change, authorUserId: "dana" }], named);
  const pill = mateHeaderReview(standing, reader.mateName);
  const strip = mateStandingStrip(standing, reader.mateName);
  const menu = menuItem(change, [change])!;
  const yourApp = { preview: undefined, changes: [change], history: [detail] };
  const { sites } = mateAddressSites({
    projectId: "mate",
    routes: [],
    hostnames: snapshots.map(({ hostname }) => hostname),
    controlPlane: undefined,
    pools: [lease.pool],
    poolPairs: poolPairsOf(knownCopies({ services: snapshots })),
    repositories: [
      {
        name: detail.repo,
        url: lease.repo!,
        mainHead: null,
        updatedAt: firstAt,
      },
    ],
    leases: [lease],
    yourApp,
  });
  const site = mateSitesRows({
    projectId: "mate",
    name: "Wren",
    owner: "Dana",
    read: { sites, yourApp, routesRead: true, runs: undefined },
  }).find((service) => service.url === lease.devServers![0]!.url);
  const doors = [pill?.rows[0], strip?.lead, overview, menu.standingLine];
  for (const door of doors) {
    expect(door).toMatchObject({ number: change.number, title: change.title, button: "View" });
  }
  expect(site?.kind).toBe("draft");
  expect(chatStandingRow(change, groupId, reader)).toMatchObject({
    action: { label: "View", target: { repository: change.repo, number: change.number } },
    presses: [],
  });
  expect(mostUrgentStanding([change])?.key).toBe("ready");
  expect(reviewMarkOf([menu], reader.mateName).asks).toBe(false);
  expect(strip).toMatchObject({ asking: [], button: "View" });
  expect(
    lineMarkOf(
      { pull: flowChange(detail, "https://hq.example"), tone: "off", standing: overview },
      new Set(),
    ),
  ).toBe("work");
  const look = changeReviewLook(detail, undefined);
  expect(look).toMatchObject({ body: author.body, title: author.title, draft: true });
  expect(changeStandingWords(detail, look.row, { ...named, userId: "ada" }).ready).toContain(
    "Dana",
  );
  expect(changeReviewActions(detail, look)).toEqual([]);
});
