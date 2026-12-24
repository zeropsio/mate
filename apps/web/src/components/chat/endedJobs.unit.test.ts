// Where an ended run's background jobs stand while they still run (docs/internals/zerops/conversation.md).
import { expect, it } from "vite-plus/test";
import { steeredIntoCompaction } from "../../design/mate-notice.fixtures";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

/** The recorded conversation's rows: a compaction's turn at work (`live`), or answered. */
const rowsOf = (live: boolean) => {
  const { props } = steeredIntoCompaction(live);
  return deriveMessagesTimelineRows({
    timelineEntries: props.timelineEntries,
    runCards: props.givenRunCards,
    isWorking: props.isWorking,
    activeTurnStartedAt: props.activeTurnStartedAt,
    latestTurn: props.latestTurn,
    runningTurnId: props.runningTurnId,
  });
};

/** Each card's jobs as its list holds them, by title and state. */
const jobsOf = (live: boolean) =>
  rowsOf(live).flatMap((row) =>
    row.kind === "background" && row.jobs !== undefined
      ? [row.jobs.map((job) => `${job.title}: ${job.state}`)]
      : [],
  );

// witness: apps/web/src/components/chat/timelineRows/backgroundRows.logic.ts | return job === null || (isWorking && job.state === "running") ? [] : [job]; → return job === null ? [] : [job];
it("CS-ENDED-JOBS: While the conversation works, a job an ended run sent to the background and that still runs is not on that run's card: the working card's band holds it; with nothing at work, each ended card lists its own; breaks: a running job stands twice, once bare under a card that ended", () => {
  expect(jobsOf(true)).toEqual([["Run the unit suite: done"], ["Lint the site: done"]]);
  expect(jobsOf(false)).toEqual([
    ["Run the unit suite: done"],
    ["Build the website and landing pages, test and lint: running", "Lint the site: done"],
    ["Type-check, test, lint and build: running"],
  ]);
});

// witness: apps/web/src/components/chat/timelineRows/placed.logic.ts |     if (lists) for (let index = start; index < end; index += 1) listed.add(index); →     if (lists) listed.add(start);
it("CS-LISTED-CARD: A finished run's card that lists a running job folded paints its tray on every row, its line, its jobs and its edge, so the jobs stand in the card; breaks: running jobs float bare under a card folded to its line", () => {
  const rows = rowsOf(false);
  const listing = rows.flatMap((row, index) =>
    row.kind === "background" && row.jobs?.some((job) => job.state === "running") ? [index] : [],
  );
  expect(listing).toHaveLength(2);
  for (const at of listing) {
    const start = rows.findLastIndex((row, index) => index <= at && row.card === "top");
    const end = rows.findIndex((row, index) => index >= at && row.card === "bottom");
    expect(rows.slice(start, end + 1).every((row) => row.cardListed === true)).toBe(true);
  }
});
