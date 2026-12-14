/**
 * The Mate's own chat with a crew run that reports to it, the run's card placed by the item the
 * conversation had last when the run was started (`from.itemId`), never by a clock: after the
 * Mate's answer, after the card that holds a note it wrote mid-run, or, named by no item (an older
 * Mate's), at the end; once a piece it worked landed, after what was said before that landing.
 * Fixtures only: nothing here ships.
 */
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { EnvironmentId, MessageId, TurnId, type CrewSnapshot } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import type { TimelineEntry } from "~/session-logic";
import { minutesAgo } from "./time.fixtures";
import type { SnapshotCrewChat } from "./crewHarnessChats";

type Props = ComponentProps<typeof SnapshotCrewChat>;

const environmentId = EnvironmentId.make("design-attached-rows");
const at = (ago: number) => minutesAgo(ago);

const said = (id: string, ago: number, text: string, turn?: string): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(ago),
  message: {
    id: MessageId.make(id),
    role: turn === undefined ? "user" : "assistant",
    text,
    turnId: turn === undefined ? null : TurnId.make(turn),
    streaming: false,
    createdAt: at(ago),
    updatedAt: at(ago),
  },
});

const ran = (id: string, ago: number, turn: string): TimelineEntry => ({
  id,
  kind: "work",
  createdAt: at(ago),
  entry: {
    id,
    createdAt: at(ago),
    turnId: TurnId.make(turn),
    label: "Run command",
    tone: "tool",
    itemType: "command_execution",
    command: "vp test run seasons",
    toolLifecycleStatus: "completed",
  },
});

const entries: ReadonlyArray<TimelineEntry> = [
  said("ask-seasons", 75, "Can a crew build the seasons while I keep the server running?"),
  said(
    "note-split",
    74,
    "Three parts can be built side by side; checking the tests first.",
    "turn-seasons",
  ),
  ran("run-tests", 73, "turn-seasons"),
  said("answer-seasons", 72, "The tests pass. A crew builds the three parts now.", "turn-seasons"),
  said("ask-footer", 50, "While they work: make the footer text grey."),
  said("answer-footer", 49, "The footer is grey now, on the dev copy.", "turn-footer"),
];

// Said after a piece of the crew's landed: it stacks under the run's card.
const afterLanding: ReadonlyArray<TimelineEntry> = [
  said("ask-title", 30, "And the page title: say Seasons."),
  said("answer-title", 29, "The title says Seasons now.", "turn-title"),
];

/** The crew's run started at `itemId`; with `landedAgo`, a piece it worked landed then. */
const crewStarted = (itemId: string | undefined, landedAgo?: number): CrewSnapshot => {
  const base = crewSnapshotFixture();
  const { ask: _ask, ...run } = base.run!;
  return {
    ...base,
    board: {
      tasks: base.board.tasks.map((task) =>
        landedAgo !== undefined && task.state === "landed"
          ? { ...task, landedAt: at(landedAgo) }
          : task,
      ),
    },
    // One crew, read at the default feed: the run's card is the Mate's own.
    crews: [],
    run: {
      ...run,
      id: "run-seasons",
      state: "running",
      // The crew's clock a minute behind the Mate's: no clock places the card.
      startedAt: at(73),
      from: { conversationId: "thread-fen", ...(itemId === undefined ? {} : { itemId }) },
    },
  };
};

const state = (itemId: string | undefined, loadedFrom?: number): Props => ({
  environmentId,
  mate: { name: "Fen", tint: "violet" },
  seats: [],
  snapshot: crewStarted(itemId),
  threads: {},
  chat: "fen",
  fence: "",
  entries:
    loadedFrom === undefined
      ? entries
      : entries.filter((entry) => Date.parse(entry.createdAt) >= Date.parse(at(loadedFrom))),
  ...(loadedFrom === undefined ? {} : { earlierFrom: at(loadedFrom) }),
});

/** Started at the Mate's answer; a piece landed after the footer talk, then more was said. */
const landed = (): Props => ({
  ...state("answer-seasons"),
  snapshot: crewStarted("answer-seasons", 45),
  entries: [...entries, ...afterLanding],
});

// The chat reads its address (a card to show): it is drawn on a route, as the app draws it.
const routed = (props: Props) => ({
  kind: "route" as const,
  props,
  route: { path: "/" as const, entry: "/" as const },
});

export const attachedRowsFixtures = {
  "run-at-answer": routed(state("answer-seasons")),
  "run-at-note": routed(state("note-split")),
  "run-older-mate": routed(state(undefined)),
  // The seasons turns not loaded yet: the live run stands right under the load-earlier line.
  "run-live-unloaded": routed(state("answer-seasons", 50)),
  "run-landed": routed(landed()),
} as const;
