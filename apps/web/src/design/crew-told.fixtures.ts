import type { CrewCard, Crewmate } from "@t3tools/contracts";
import {
  callItem,
  engineRow,
  engineRun,
  engineRunCardsOfRecords,
  engineShellThreadOfRecords,
  engineThreadOfRecords,
  noteItem,
  type EngineRecords,
} from "@t3tools/client-runtime/data/fixtures";
import type { CrewTimeline } from "~/components/zerops/crew/CrewTaskCard";
import { timelineFixture } from "./mate-notice.fixtures";
import { engineFixtureTimeline } from "./mount";
import { minutesAgo } from "./time.fixtures";

const IRIS = { handle: "iris", displayName: "Iris", tint: "coral", kind: "writer" } as Crewmate;
const LEAD = { handle: "ada", displayName: "Ada", tint: "violet", kind: "lead" } as Crewmate;

/** The crew the conversation's crewmate works in: Ada leads it, for the Mate Wren. */
export const crewToldCrew: CrewTimeline = {
  crewId: "crew",
  firstCardId: null,
  origin: null,
  tasks: [],
  crewmate: { handle: "iris", profile: IRIS },
  lead: LEAD,
  crewmates: [LEAD, IRIS],
  mateName: "Wren",
  mateTint: "sky",
  onOpenThread: () => undefined,
  onSaveJob: null,
};

const landed = (
  pieces: ReadonlyArray<readonly [handle: string, number: number, title: string]>,
) => ({
  why: [
    ...pieces.map(
      ([handle, number, title]) =>
        `Meanwhile @${handle}'s piece ${number} “${title}” landed in the code your piece goes into.`,
    ),
    "Landed code comes into your copy when you report done, before its check. If your piece needs it sooner, or your last checks should cover it, take it in with crew_take_landed before you run them and stop your turn.",
  ].join("\n"),
  links: pieces.map(([handle]) => ({ kind: "crewmate" as const, handle })),
});

const TELLS = {
  landed: landed([["max", 12, "Show delivery dates in the cart"]]),
  many: landed([
    ["max", 12, "Show delivery dates in the cart"],
    ["noor", 14, "Keep the chosen delivery slot through sign-in, sign-out and an expired session"],
    ["max", 15, "Delivery prices by country"],
  ]),
  said: {
    why: "Keep the slot picker to one screen. The client reads it on a phone, so no second step.",
    links: [{ kind: "crewmate" as const, handle: "ada" }],
  },
  unnamed: {
    why: "The dates come from /api/slots now, not from the cart.",
    links: [{ kind: "crewmate" as const, handle: "max" }],
  },
  mateAnswers: {
    kind: "answer",
    why: "The shop's opening hours stand in /api/hours now, with the days it is closed.",
    links: [{ kind: "conversation" as const, conversationId: "conversation-wren" as never }],
  },
  personAnswers: {
    kind: "answer",
    why: "Two hours a slot, and none on Sundays.",
    links: [],
  },
} satisfies Record<string, Pick<CrewCard, "why" | "links"> & { readonly kind?: "answer" }>;

/** A crewmate builds its piece and its crew writes into the turn, as the engine records it. */
export function crewTold({
  live,
  tells,
}: {
  readonly live: boolean;
  readonly tells: keyof typeof TELLS;
}) {
  const environmentId = "environment-wren";
  const conversationId = `design-crew-told-${tells}-${live}`;
  const key = { environmentId, conversationId } as never;
  const run = `${conversationId}/r/1`;
  const s = (sec: number) => Date.parse(minutesAgo(9)) + sec * 1000;
  const piece = { taskId: "task-13", number: 13, title: "Let a shopper pick a delivery slot" };
  const card = (kind: "task" | "message", words: Pick<CrewCard, "why" | "links">) =>
    ({ kind, ...piece, doneWhen: null, ...words }) as CrewCard;
  let seq = 0;
  const at = <T extends { readonly seq: number; readonly at: number }>(item: T, sec: number): T => {
    seq += 1;
    return { ...item, seq, rev: seq, at: s(sec) };
  };
  const told = card("message", TELLS[tells]);
  const records = {
    runs: [
      engineRun(conversationId, 1, {
        ...(live ? { state: "running", end: null, endSource: null, endedAt: null } : {}),
        queuedAt: s(0),
        admittedAt: s(0),
        startedAt: s(0),
        ...(live ? {} : { endedAt: s(420) }),
        summary: {
          items: 7,
          calls: { command: 3 },
          answerItemId: live ? null : `${run}/i/7`,
          lastItemSeq: 7,
        },
      } as never),
    ],
    items: [
      at(
        noteItem(run, 1, "Piece 13", {
          card: card("task", {
            why: "A shopper picks a day and a two-hour slot before paying.",
            links: [],
          }),
        } as never),
        0,
      ),
      at(noteItem(run, 2, "I'll start with the slots a shop offers, then the picker."), 20),
      at(callItem(run, 3, { words: "Read the cart's delivery step", endedAt: s(44) } as never), 40),
      at(
        noteItem(run, 4, `Piece 13 \u201c${piece.title}\u201d\n\n${told.why}`, {
          card: told,
        } as never),
        180,
      ),
      at(noteItem(run, 5, "The picker stands. Next, its tests."), 240),
      at(callItem(run, 6, { words: "Ran the slot picker's tests", endedAt: s(300) } as never), 280),
      ...(live
        ? []
        : [
            at(
              noteItem(
                run,
                7,
                "A shopper picks a day and a slot before paying, and the order keeps both.",
              ),
              418,
            ),
          ]),
    ],
    row: engineRow(
      environmentId as never,
      conversationId,
      live
        ? {
            state: { kind: "working", since: s(0), waitsOnHelpers: false },
            activeRunId: run as never,
            latestRun: { id: run as never, end: null, endedAt: null, turnState: "running" },
          }
        : {},
    ),
    header: {
      activeRunId: live ? (run as never) : null,
      latestRunId: run as never,
      runStatus: live ? "running" : "ready",
    },
  } satisfies EngineRecords & { readonly row: unknown };
  const thread = engineThreadOfRecords(key, records);
  const v1 = { id: conversationId, projectId: "wren", session: null, latestTurn: null };
  const shell = engineShellThreadOfRecords(key, records, v1 as never);
  const fixture = timelineFixture(
    thread === null ? [] : engineFixtureTimeline(thread as never),
    [],
  );
  return {
    ...fixture,
    props: {
      ...fixture.props,
      routeThreadKey: conversationId,
      isWorking: live,
      activeTurnStartedAt: live ? new Date(s(0)).toISOString() : null,
      latestTurn: shell?.latestTurn ?? null,
      runningTurnId: shell?.session?.activeTurnId ?? null,
      givenRunCards: engineRunCardsOfRecords(key, records),
    },
  };
}
