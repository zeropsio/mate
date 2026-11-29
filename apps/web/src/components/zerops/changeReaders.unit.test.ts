import { expect, it } from "vite-plus/test";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { HqNavigationChange } from "@t3tools/shared/hqStream";
import { Schema } from "effect";
import {
  changeReviewActions,
  changeStandingWords,
  mateStandingRows,
  mateStandingStrip,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { flowChange } from "@t3tools/client-runtime/zerops/projectFlow";
import {
  navigationStandingLiteral,
  navigationStandingLiterals,
  readyDraftReader,
  standingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { standingRow } from "@t3tools/client-runtime/zerops/standingTable";
import { deriveTimelineEntries } from "~/session-logic";
import { changeStandingEvents } from "~/zerops/changeStandingEvents";
import { conversationChangeEvents } from "~/zerops/useZeropsChangeLandedEvents";
import { deriveMessagesTimelineRows } from "../chat/MessagesTimeline.logic";
import { chatStandingRow } from "../chat/runResult.logic";
import { overviewStandingRows } from "./projects/projectsPageRows";
import { mateHeaderReview, menuStandingItem, reviewMarkOf } from "./SidebarProjectReview.logic";
import { mateDraftLine } from "./SidebarMateRow.logic";
import { mateSitesRows } from "./SidebarProjectSites.logic";
import { lineMarkOf } from "./system/projectLine.logic";

const groupId = "app";
const reader = { mateName: "Wren", person: () => undefined, clock: (at: string) => at };

function menuItem(
  change: (typeof navigationStandingLiterals)[number],
  among = navigationStandingLiterals,
) {
  return menuStandingItem({ change, among, groupId, by: undefined, reader });
}

// witness: apps/web/src/components/chat/runResult.logic.ts | const { phraseKey, presses, number, title, words, button, repository } = line; → const { presses, number, title, words, button, repository } = line; const phraseKey = "mergeable";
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
    if (standing.presses.length === 0) {
      expect(overview[index]?.button).toBeUndefined();
      expect(menu?.standingLine?.button).toBeUndefined();
      expect(chat?.action).toBeNull();
    } else {
      const button = overview[index]?.button;
      expect(button).toBeDefined();
      if (stripRow !== undefined) expect(button).toBe(stripRow.button);
      expect(menu?.standingLine?.button).toBe(button);
      expect(chat?.action).toMatchObject({ label: button, target: { number: change.number } });
    }
  }
  const { standing: _standing, ...unanswered } = navigationStandingLiterals[0]!;
  expect(overviewStandingRows([unanswered], "mate", reader)).toEqual([]);
  expect(menuItem(unanswered)).toBeUndefined();
  expect(chatStandingRow(unanswered, groupId, reader)).toBeNull();
});

const firstAt = "2026-01-15T08:00:00.000Z";
const acceptedAt = "2026-01-15T08:10:00.000Z";
const mergedAt = "2026-01-15T08:20:00.000Z";
const droppedAt = "2026-01-15T08:30:00.000Z";
const version = {
  number: 1,
  title: "Colours",
  acceptedAt,
  head: "b".repeat(40),
  body: "",
  text: "",
  main: "a".repeat(40),
  builtTree: "c".repeat(40),
  buildId: "build-1",
  latestBuildId: "build-1",
  snapshot: { services: [], vaultDigest: "vault" },
  headRef: "refs/keep/1",
  builtRef: "refs/keep/built/1",
} satisfies NonNullable<HqChange["acceptedVersion"]>;
const changeDetail = {
  appId: groupId,
  repo: "web",
  number: 1,
  mateProjectId: "mate",
  title: "Colours",
  body: "",
  state: "merged",
  head: null,
  mergedSha: null,
  landedHead: null,
  openedAt: firstAt,
  mergedAt,
  closedAt: mergedAt,
  updatedAt: mergedAt,
  mergeability: "clean",
  behind: false,
  comments: 0,
  acceptedVersion: version,
  versions: [version],
  ...L.mergedInMate,
} satisfies HqChange;
const dropped = {
  ...changeDetail,
  number: 2,
  mergedAt: null,
  closedAt: droppedAt,
  state: "closed",
  ...L.droppedInMate,
} satisfies HqChange;

function chatEvents(changes: ReadonlyArray<HqChange>) {
  const placed = conversationChangeEvents(
    changeStandingEvents(changes, "mate"),
    [{ text: "", createdAt: firstAt }],
    undefined,
    new Set(["web#1", "web#2", "web#3"]),
  );
  const timeline = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries([], [], [], [], [], placed),
    isWorking: false,
    activeTurnStartedAt: null,
  });
  return timeline.flatMap((row) =>
    row.kind === "event" && row.event.type === "change-standing" ? [row.event.event] : [],
  );
}

// witness: apps/web/src/zerops/changeStandingEvents.ts | const fact = `${key}:accepted:${version.number}`; → const fact = `${key}:accepted:${version.number}:${events.size}`;
it("MN183: Chat places each reader-visible Acceptance, Merge and Drop once in fact order; breaks: a merge is announced twice or a reader is told about a change they never saw.", () => {
  const { acceptedVersion: _acceptedVersion, versions: _versions, ...withoutVersion } = dropped;
  expect(
    chatEvents([withoutVersion, changeDetail, changeDetail]).map(({ phraseKey, number }) => [
      phraseKey,
      number,
    ]),
  ).toEqual([
    ["accepted", 1],
    ["merged-in-mate", 1],
    ["dropped-in-mate", 2],
  ]);
  expect(chatEvents([withoutVersion]).map((event) => event.number)).toEqual([2]);
  expect(chatEvents([])).toEqual([]);
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | draftDisposition(change) === "open"; → draftDisposition(change) === "open" && (change.may?.length ?? 0) > 0;
it("MN181: Each reader surface shows an HQ Draft with View and no author presses when may is empty; breaks: a colleague loses a Draft on one surface.", () => {
  const change = Schema.decodeSync(HqNavigationChange)(
    navigationStandingLiteral(1, "Colours", readyDraftReader),
  );
  const { acceptedVersion: _accepted, versions: _versions, ...record } = changeDetail;
  const branch = "feature/colours";
  const author = {
    ...record,
    ...L.ready,
    state: "open",
    title: change.title,
    body: "Bring back the original palette.",
    branch,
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
  const site = mateSitesRows({
    projectId: "mate",
    name: "Wren",
    owner: "Dana",
    routes: [],
    hostnames: ["webpool", "webstage"],
    controlPlane: undefined,
    pools: ["webpool"],
    poolPairs: [{ pool: "webpool", stages: [{ hostname: "webstage" }] }],
    repositories: [
      {
        name: detail.repo,
        url: "https://hq.example/git/org/app/web.git",
        mainHead: null,
        updatedAt: firstAt,
      },
    ],
    leases: [
      {
        alias: "webpool-1",
        pool: "webpool",
        state: "held",
        acquiredAt: firstAt,
        branch,
        repo: "https://hq.example/git/org/app/web.git",
        devServers: [
          { name: "web", status: "running", url: "https://draft.example", readAt: firstAt },
        ],
      },
    ],
    yourApp: { preview: undefined, changes: [change], history: [detail] },
  })?.services.find((service) => service.url === "https://draft.example");
  const doors = [pill?.rows[0], strip?.lead, overview, menu.standingLine];
  for (const door of doors) {
    expect(door).toMatchObject({ number: change.number, title: change.title, button: "View" });
  }
  expect(site?.kind).toBe("draft");
  expect(chatStandingRow(change, groupId, reader)).toMatchObject({
    action: { label: "View", target: { repository: change.repo, number: change.number } },
    presses: [],
  });
  expect(mateDraftLine([overview!])).toBeDefined();
  expect(reviewMarkOf([menu], reader.mateName).asks).toBe(false);
  expect(strip).toMatchObject({ asking: [], reviewAll: false, button: "View" });
  expect(
    lineMarkOf(
      { pull: flowChange(detail, "https://hq.example"), tone: "off", standing: overview },
      new Set(),
    ),
  ).toBe("work");
  const look = changeReviewLook(detail, undefined);
  expect(look).toMatchObject({ body: author.body, title: author.title, draft: true });
  expect(changeStandingWords(detail, look.row, { ...named, userId: "ada" }).draftFor).toBe("Dana");
  expect(changeReviewActions(detail, look, "dana")).toEqual([]);
});
