// A page the Mate published for the person, and what its run's report draws beside it.
import {
  callItem,
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  noteItem,
  personItem,
  type EngineRecords,
} from "@t3tools/client-runtime/data/fixtures";
import { deriveZeropsThreadModel } from "@t3tools/client-runtime/zerops/model";
import { expect, it } from "vite-plus/test";
import { deriveTimelineEntries, deriveWorkLogEntries } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

const key = { environmentId: "e1", conversationId: "c1" };
const r = (n: number) => `c1/r/${n}`;
const T = 1_760_000_000_000;
const s = (sec: number) => T + sec * 1000;

/** Where zcp keeps the page it published: its result names the file. */
const PAGE_FILE = "/var/www/.zcp/state/pages/page-0123456789abcdef.html";

const occurrence = (id: string, digest: string, mimeType: string) => ({
  id,
  threadId: "c1",
  ownerId: r(2),
  name: id,
  provenance: "capture",
  original: { status: "ready", digest: digest.repeat(64), mimeType, sizeBytes: 10 },
});

/** The Mate's browser opening an address and taking its picture. */
const look = (ordinal: number, url: string, digest: string, sec: number) => ({
  ...callItem(r(2), ordinal, {
    step: "tool",
    tool: { name: "zerops_browser", server: "zerops" },
    words: "Checked the page",
    endedAt: s(sec) + 500,
    shows: { toolName: "mcp__zerops__zerops_browser", input: { url } },
    result: {
      toolName: "zerops_browser",
      resultText: JSON.stringify({
        url,
        steps: [{ command: ["open", url], success: true }],
        screenshot: { path: "/tmp/shot.png" },
      }),
      images: [
        {
          mimeType: "image/png",
          width: 1280,
          height: 800,
          asset: occurrence(`take-${ordinal}.png`, digest, "image/png"),
        },
      ],
    },
  } as never),
  seq: ordinal + 3,
  at: s(sec),
});

/**
 * A person's run answered that a helper started; the run the helper's end woke published a page,
 * opened that page's own file to look at it, looked at the app's page, and answered.
 */
const records: EngineRecords = {
  runs: [
    engineRun("c1", 1, {
      queuedAt: s(0),
      admittedAt: s(0),
      startedAt: s(0),
      endedAt: s(10),
      summary: { items: 2, calls: {}, answerItemId: `${r(1)}/i/2`, lastItemSeq: 2 },
    } as never),
    engineRun("c1", 2, {
      queuedAt: s(30),
      admittedAt: s(30),
      startedAt: s(30),
      endedAt: s(40),
      joins: r(1),
      trigger: { kind: "wake", cause: "self", wakeId: null },
      summary: { items: 4, calls: {}, answerItemId: `${r(2)}/i/4`, lastItemSeq: 7 },
    } as never),
  ],
  items: [
    { ...personItem(r(1), 1, "Revise the design."), seq: 1, at: s(0) },
    { ...noteItem(r(1), 2, "I've started a helper on a revision."), seq: 2, at: s(9) },
    {
      ...callItem(r(2), 1, {
        step: "tool",
        tool: { name: "zerops_publish_page", server: "zerops" },
        words: "Published the page",
        endedAt: s(31) + 500,
        shows: {
          toolName: "mcp__zerops__zerops_publish_page",
          input: { title: "Design v2", path: "/var/www/.pages/design-v2/index.html" },
        },
        result: {
          toolName: "zerops_publish_page",
          resultText: JSON.stringify({
            page: { file: PAGE_FILE, title: "Design v2" },
            message: "Published: the person sees the page above your final reply",
          }),
          page: {
            asset: occurrence("page-0123456789abcdef.html", "c", "text/html"),
            title: "Design v2",
            bytes: 10,
            publishedAt: s(31) + 500,
          },
        },
      } as never),
      seq: 3,
      at: s(31),
    },
    look(2, `file://${PAGE_FILE}`, "a", 32),
    look(3, "https://appstage-1a2b-3000.prg1.zerops.app/", "b", 33),
    { ...noteItem(r(2), 4, "Here is the revision."), seq: 7, at: s(38) },
  ],
};

/** The conversation's rows as its timeline draws them, Zerops calls read as the chat reads them. */
const rowsOf = (given: EngineRecords) => {
  const thread = engineThreadOfRecords(key, given);
  if (thread === null) throw new Error("no thread");
  const zerops = deriveZeropsThreadModel({ activities: thread.activities });
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread.messages,
      [],
      deriveWorkLogEntries(thread.activities, { exclude: zerops.zeropsActivityIds }),
      [],
      zerops.entries,
    ),
    runCards: engineRunCardsOfRecords(key, given),
    isWorking: false,
    activeTurnStartedAt: null,
    latestTurn: thread.latestTurn,
    runningTurnId: null,
    nowMs: s(60),
  });
};

// witness: packages/client-runtime/src/zerops/publishedPage.ts |   if (address.protocol !== "file:") return false; →   if (address.protocol !== "file") return false;
it("CS-OWN-PAGE-LOOK: A run that opened the file of a page it published draws no picture of that page in its report, the page standing whole right above its answer, and keeps the pictures of the other pages it looked at; breaks: a small picture of the published page stands under the answer, below the crew card the answer drew, repeating the page above it", () => {
  const rows = rowsOf(records);
  const answer = rows.findIndex((row) => row.kind === "message" && row.id === `${r(2)}/i/4`);
  const row = rows[answer];
  expect({
    above: rows[answer - 1]?.kind,
    pictures:
      row?.kind === "message"
        ? row.report?.pictures.map((picture) => (picture.kind === "check" ? picture.page : null))
        : null,
  }).toEqual({
    above: "page",
    pictures: ["appstage-1a2b-3000.prg1.zerops.app/"],
  });
});
