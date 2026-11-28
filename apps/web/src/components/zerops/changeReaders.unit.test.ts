import { expect, it } from "vite-plus/test";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { mateStandingRows } from "@t3tools/client-runtime/zerops";
import {
  colleagueStandingLiterals,
  navigationStandingLiteral,
  navigationStandingLiterals,
  standingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { standingRow } from "@t3tools/client-runtime/zerops/standingTable";
import { deriveTimelineEntries } from "~/session-logic";
import { changeStandingEvents } from "~/zerops/changeStandingEvents";
import { conversationChangeEvents } from "~/zerops/useZeropsChangeLandedEvents";
import { deriveMessagesTimelineRows } from "../chat/MessagesTimeline.logic";
import { chatStandingRow } from "../chat/runResult.logic";
import { overviewStandingRows } from "./projects/projectsPageRows";
import { menuStandingItem } from "./SidebarProjectReview.logic";

const groupId = "app";
const reader = { mateName: "Wren", person: () => undefined, clock: (at: string) => at };

function menuItem(
  change: (typeof navigationStandingLiterals)[number],
  among = navigationStandingLiterals,
) {
  return menuStandingItem({ change, among, groupId, by: undefined, reader });
}

// witness: apps/web/src/components/chat/runResult.logic.ts | const { phraseKey, presses, number, title, words, button, repository } = line; → const { presses, number, title, words, button, repository } = line; const phraseKey = "mergeable";
it("MN+3: The overview, menu and chat use the strip's standing phrase and offers for each HQ answer in their given order; breaks: the overview says ready to merge above a strip that says it conflicts.", () => {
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
it("MN+4: Chat places each reader-visible Acceptance, Merge and Drop once in fact order; breaks: a merge is announced twice or a reader is told about a change they never saw.", () => {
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

// witness: apps/web/src/components/zerops/projects/projectsPageRows.ts | if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO) return []; → if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO || change.standing?.draft === null) return [];
it("MN+5: A colleague's overview, menu and chat show the HQ-visible changes without the author's private draft; breaks: another person's unfinished work appears in the overview.", () => {
  const draft = navigationStandingLiteral(3, "Private revision", L.ready);
  const authored = [draft, ...colleagueStandingLiterals];
  const colleague = [...colleagueStandingLiterals];
  expect(overviewStandingRows(undefined, "mate", reader)).toEqual([]);
  expect(overviewStandingRows(authored, "mate", reader).map((row) => row.number)).toEqual([
    3, 1, 2,
  ]);
  expect(overviewStandingRows(colleague, "mate", reader).map((row) => row.number)).toEqual([1, 2]);
  expect(colleague.map((change) => menuItem(change, colleague)?.standingLine?.number)).toEqual([
    1, 2,
  ]);
  expect(colleague.map((change) => chatStandingRow(change, groupId, reader)?.action)).toEqual(
    [1, 2].map((number) =>
      expect.objectContaining({ target: { kind: "change", groupId, repository: "web", number } }),
    ),
  );
});
