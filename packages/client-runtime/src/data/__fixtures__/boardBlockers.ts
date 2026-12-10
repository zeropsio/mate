/**
 * A blocked Board's band and phase headings as an Owner reads them, every blocker at once, worded by its rule
 * (`boardBlockersOf`, `boardBlockerView`): the design harness draws it.
 */
import { boardBlockersOf, boardBlockerView } from "../projections/work/boardBlockers.ts";
import { boardHeadingsOf, boardHeadingView } from "../projections/work/boardHeadings.ts";

const RECONNECT = { who: "structure-writers", move: "reconnect" } as const;

export const blockedBoard = boardBlockersOf({
  creditOut: true,
  discord: {
    channel: "tasks",
    health: { state: "down", since: "2026-12-08T12:00:00.000Z", cause: "bot-removed" },
  },
  changes: [{ repository: "app", next: RECONNECT, asks: true }],
  mates: [{ projectId: "p-kai", name: "Kai", holdsWork: true, signedOut: true }],
}).map((blocker) => boardBlockerView(blocker, { billing: true, sources: true }));

/** A Board with tasks queued and nothing in progress, no automated Mate: the reader's Mate is free. */
export const freeHeadings = Object.fromEntries(
  Object.entries(
    boardHeadingsOf({
      queued: 2,
      progress: 0,
      changes: {},
      automated: [],
      own: ["Kai"],
      creditOut: false,
      signedOut: [],
      topFor: null,
      accepts: {},
    }),
  ).map(([lane, heading]) => [lane, boardHeadingView(heading, { addMates: true })]),
);

/** Its phases' headings: the Backlog waits for credit, In review cannot merge. */
export const blockedHeadings = Object.fromEntries(
  Object.entries(
    boardHeadingsOf({
      queued: 1,
      progress: 1,
      changes: { review: [{ s: "blocked" }] },
      automated: ["Wren", "Moss"],
      own: [],
      creditOut: true,
      signedOut: [],
      topFor: null,
      accepts: {},
    }),
  ).map(([lane, heading]) => [lane, boardHeadingView(heading, { addMates: true })]),
);

/** Three Drafts in progress wait on the reader's Accept: In progress's heading accepts them all. */
export const acceptAllHeadings = Object.fromEntries(
  Object.entries(
    boardHeadingsOf({
      queued: 0,
      progress: 3,
      changes: {},
      automated: [],
      own: ["Kai"],
      creditOut: false,
      signedOut: [],
      topFor: null,
      accepts: {
        progress: [
          ["12", "Wishlist sharing", "merge"],
          ["14", "Gift wrap at checkout", "change"],
          ["15", "Sort the catalogue by season", "change"],
        ].map(([number = "", title = "", wish]) => ({
          number: `#${number}`,
          title,
          link: { appId: "app-krls", repo: "shop", number: Number(number) },
          expectedHead: `head-${number}`,
          expectedText: title,
          wish: wish === "merge" ? ("merge" as const) : ("change" as const),
        })),
      },
    }),
  ).map(([lane, heading]) => [lane, boardHeadingView(heading, { addMates: false })]),
);
