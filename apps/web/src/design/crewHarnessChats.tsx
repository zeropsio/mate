/**
 * The conversation column of the Crew tab's flow (`crewHarness.tsx`): the Mate's own chat, where
 * its crew card stands, or one crewmate's chat with its task cards — each in the real conversation
 * list (`KeptTimelines`) under the conversation's line, beside the Crew tab at the same phase. So a
 * row the crew adds to a conversation, and whatever pops in as its data reads, is seen in the flow
 * before it ships.
 *
 * The crew card reads its crew as the app does (`useCrew`): the flow answers the crew feed and the
 * Mate's directory with its own fixtures in a registry of its own. Fixtures only: nothing here
 * ships.
 */
import { agentCard } from "@t3tools/shared/agentCards";
import { RegistryContext } from "@effect/atom-react";
import { deriveCrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import { emptyAgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import {
  type CrewCard,
  type CrewSnapshot,
  type CrewTask,
  type EnvironmentId,
  MessageId,
  type ThreadLiveStep,
  ThreadId,
  TurnId,
} from "@t3tools/contracts";
import { MATE_SHAPE_OF_TINT, type MateTintId } from "@t3tools/shared/brand";
import type { LegendListRef } from "@legendapp/list/react";
import { AtomRegistry } from "effect/reactivity";
import { useEffect, useMemo, useRef, useState } from "react";

import { AppBarView, type AppBarViewProps } from "~/components/chat/appBar/AppBar";
import { deriveDock } from "~/components/chat/conversationDock.logic";
import { harnessRunCards } from "~/components/chat/__fixtures__/runCards";
import { KeptTimelines } from "~/components/chat/KeptTimelines";
import { GivenRunCards } from "~/components/chat/useEngineCardPaging";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import type { CrewTimeline } from "~/components/zerops/crew/CrewTaskCard";
import type { TimelineEntry } from "~/session-logic";
import { zeropsFeeds } from "~/zerops/feeds";
import { emptyInventoryRegistry } from "./mount";
import { readCrewThread, type CrewRead } from "~/zerops/crew/useCrew";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import { zeropsMatesAtom } from "~/zerops/useZeropsMates";
import { harnessAppBar } from "./app-bar.fixtures";
import { harnessAppearance } from "./harnessPage";

export interface CrewChatSeat {
  readonly handle: string;
  readonly displayName: string;
  readonly tint: MateTintId;
  readonly kind: "lead" | "writer" | "reader";
  readonly job: string;
}

/** A crewmate's chat as the flow's state has it: at rest since `ago` minutes, or at work on `step`. */
export interface CrewChatThread {
  readonly ago: number;
  readonly step?: ThreadLiveStep;
  readonly asked?: string;
  readonly said?: string;
}

/** A crew's feed as the app reads it once it is read: settled, its `ordinal`th frame. */
const crewKnown = (snapshot: CrewSnapshot, ordinal: number) =>
  ({
    state: "known",
    value: snapshot,
    asOf: { ordinal, atMs: 0 },
    coverage: "complete",
    freshness: { kind: "settled" },
  }) as const;

const ROLES = { lead: "lead", writer: "builder", reader: "reviewer" } as const;

/**
 * The crew card the Mate drew in its chat, as a `crew-ask` fence, and its key: the crew the flow
 * stands is the one this card set up.
 */
export function crewCardFence(
  seats: ReadonlyArray<CrewChatSeat>,
  goal: string,
  host: string | null,
): { readonly code: string; readonly key: string } {
  const code = JSON.stringify({
    title: "Set up a crew for seasons",
    why: "The server, the rules and the clients can each take their part at once, and the lead keeps them to the goal.",
    goal,
    crew: seats.map((seat) => ({
      name: seat.displayName,
      role: ROLES[seat.kind],
      part: seat.job.split("\n")[0] ?? seat.job,
      ...(seat.kind === "writer" && host !== null ? { host } : {}),
    })),
  });
  return { code, key: agentCard("crew-ask", code)!.key };
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const message = (
  id: string,
  role: "user" | "assistant",
  text: string,
  at: string,
  fields: { readonly turnId?: TurnId; readonly streaming?: boolean; readonly card?: CrewCard } = {},
): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at,
  message: {
    id: MessageId.make(id),
    role,
    text,
    turnId: fields.turnId ?? null,
    createdAt: at,
    updatedAt: at,
    streaming: fields.streaming ?? false,
    ...(fields.card === undefined ? {} : { crewCard: fields.card }),
  },
});

const cardOf = (kind: CrewCard["kind"], task: CrewTask, why: string): CrewCard => ({
  kind,
  taskId: task.id,
  number: task.number,
  title: task.title,
  why,
  doneWhen: kind === "task" && task.doneWhen !== "" ? task.doneWhen : null,
  links: [],
});

/** Turns before the crew was asked for, `count` of them: the chat's end a scroll from its start. */
function earlierTurns(count: number): TimelineEntry[] {
  return Array.from({ length: count }, (_, index) => {
    const at = minutesAgo(26 * 60 + 20 + (count - index) * 3);
    return [
      message(
        `fen-before-ask-${index}`,
        "user",
        `How does the world keep its state, part ${index + 1}?`,
        at,
      ),
      message(
        `fen-before-answer-${index}`,
        "assistant",
        "The server writes the world's state on every tick and keeps the last hour of snapshots, so a restart picks up where it stopped. Players see nothing of it but a short pause.",
        at,
        { turnId: TurnId.make(`turn-fen-before-${index}`) },
      ),
    ];
  }).flat();
}

/** The Mate's own chat: the person's ask, and the answer with the crew card in it. */
function mateChat(fence: string, before: number): TimelineEntry[] {
  const asked = minutesAgo(26 * 60 + 12);
  const answered = minutesAgo(26 * 60 + 11);
  return [
    ...earlierTurns(before),
    message(
      "fen-ask",
      "user",
      "Seasons come next for Mossgate. Can a crew build them while I keep the server running?",
      asked,
    ),
    message(
      "fen-answer",
      "assistant",
      `Three parts can be built side by side, so here is a crew for them.\n\n\`\`\`crew-ask\n${fence}\n\`\`\``,
      answered,
      { turnId: TurnId.make("turn-fen") },
    ),
  ];
}

/** What a crewmate said back on a task, by where the task stands. */
function answerOf(task: CrewTask): string | null {
  switch (task.state) {
    case "blocked":
      return task.question ?? "I'm stuck on this one.";
    case "review":
    case "ready":
    case "landing":
    case "landed":
      return `Done: ${task.title.toLowerCase()}. The check passes, and the change is ready to review.`;
    case "rework":
      return null;
    default:
      return null;
  }
}

/** A crewmate's chat: each task card the crew sent it, and what it answered or is at now. */
function crewmateChat(
  seat: CrewChatSeat,
  thread: CrewChatThread,
  tasks: ReadonlyArray<CrewTask>,
): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  const handle = seat.handle;
  // The lead's turns are the person's asks, and the reviews the crew hands it.
  const mine =
    seat.kind === "lead"
      ? tasks.filter((task) => task.state === "review" || task.state === "ready")
      : // A piece the person's own message opened has no card: the message is its turn.
        tasks.filter((task) => task.owner === handle && task.direct !== true);
  if (thread.asked !== undefined) {
    entries.push(message(`${handle}-asked`, "user", thread.asked, minutesAgo(thread.ago + 1)));
    if (thread.said !== undefined) {
      entries.push(
        message(`${handle}-said`, "assistant", thread.said, minutesAgo(thread.ago), {
          turnId: TurnId.make(`turn-${handle}-asked`),
        }),
      );
    }
  }
  mine.forEach((task, index) => {
    const at = minutesAgo(thread.ago + (mine.length - index) * 6);
    const turnId = TurnId.make(`turn-${handle}-${task.id}`);
    const card =
      seat.kind === "lead"
        ? cardOf("review", task, `${task.title} is finished: review it against its Done when.`)
        : task.state === "rework"
          ? cardOf("rework", task, task.review?.note ?? task.reason ?? "Sent back.")
          : cardOf("task", task, task.brief);
    entries.push(message(`${handle}-card-${task.id}`, "user", card.title, at, { card }));
    const answer = seat.kind === "lead" ? "Reading the change against the goal." : answerOf(task);
    if (answer !== null) {
      entries.push(message(`${handle}-answer-${task.id}`, "assistant", answer, at, { turnId }));
    }
    // A question the person answered: the question, their answer, and the crewmate at it again.
    if (task.answered !== undefined && seat.kind !== "lead") {
      const later = (minutes: number) => new Date(Date.parse(at) + minutes * 60_000).toISOString();
      const { question, answer: given } = task.answered;
      entries.push(message(`${handle}-asks-${task.id}`, "assistant", question, at, { turnId }));
      entries.push(message(`${handle}-given-${task.id}`, "user", given, later(1)));
      entries.push(
        message(
          `${handle}-goes-on-${task.id}`,
          "assistant",
          "On it. Writing its tests now.",
          later(2),
          {
            turnId: TurnId.make(`turn-${handle}-${task.id}-answered`),
          },
        ),
      );
    }
  });
  return entries;
}

const COMPOSER_HEIGHT = 132;
const noop = () => {};
const keptForever = () => true;
const readsNothing = () => null;

/**
 * The conversation column: the line (the Mate, then its crew, the chat on screen a pill) over the
 * chat `chat` names — `fen`, the Mate's own, or a crewmate's handle — and a composer's stand-in.
 */
export function CrewChat({
  environmentId,
  mate,
  seats,
  crew,
  threads,
  chat,
  fence,
  pill,
  entries: given,
  earlierFrom,
  before = 0,
  later,
  runHere = false,
}: {
  readonly environmentId: EnvironmentId;
  readonly mate: { readonly name: string; readonly tint: MateTintId };
  readonly seats: ReadonlyArray<CrewChatSeat>;
  readonly crew: CrewRead;
  readonly threads: Readonly<Record<string, CrewChatThread>>;
  readonly chat: string;
  readonly fence: string;
  /** What the pill says and its project, where the state has the Mate at work; at rest otherwise. */
  readonly pill?: Pick<AppBarViewProps, "bar" | "project"> | undefined;
  /** The Mate's own chat as the state has it, in place of the crew's ask. */
  readonly entries?: ReadonlyArray<TimelineEntry> | undefined;
  /** Where the loaded turns begin, older ones not loaded yet: the load-earlier line stands there. */
  readonly earlierFrom?: string | undefined;
  /** Turns above the Mate's own chat. */
  readonly before?: number;
  /** The crew's run reports to this chat: its card stands at the chat's end. */
  readonly runHere?: boolean;
  /** The crew as its feed says it `atMs` after the chat is drawn, moved in place. */
  readonly later?: { readonly snapshot: CrewSnapshot; readonly atMs: number } | undefined;
}) {
  // The crew as its feed says it now: as given, then `later`'s once its moment comes.
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    if (later === undefined) return;
    const timer = setTimeout(() => setMoved(true), later.atMs);
    return () => clearTimeout(timer);
  }, [later]);
  const snapshot = moved && later !== undefined ? later.snapshot : crew.snapshot;
  // The crew card reads the crew feed and the Mate's directory: the flow answers both.
  const registry = useMemo(
    () =>
      emptyInventoryRegistry(
        AtomRegistry.make({
          initialValues: [
            // The crew shown; with a run that reports here, the same crew by its id too, as the
            // Mate's list of crews names it and the run's card reads it.
            ...[{}, ...(snapshot === null || !runHere ? [] : [{ crewId: snapshot.crewId }])].map(
              (input) =>
                [
                  zeropsFeeds.crew({ environmentId, input }),
                  snapshot === null
                    ? ({ state: "unread", waitingFor: null } as const)
                    : crewKnown(snapshot, moved ? 2 : 1),
                ] as const,
            ),
            [
              zeropsMatesAtom,
              new Map([
                [
                  environmentId,
                  {
                    name: mate.name,
                    tint: mate.tint,
                    shape: MATE_SHAPE_OF_TINT[mate.tint],
                    project: "Mossgate",
                    projectUrl: "https://app.zerops.io/project/harness",
                    connected: true,
                  },
                ],
              ]),
            ],
          ],
        }),
      ),
    [environmentId, mate, moved, runHere, snapshot],
  );

  const seat = seats.find((candidate) => candidate.handle === chat) ?? null;
  const thread = seat === null ? null : (threads[seat.handle] ?? { ago: 60 });
  const tasks = crew.snapshot?.board.tasks ?? [];
  const entries = useMemo(
    () =>
      seat === null || thread === null
        ? given === undefined
          ? mateChat(fence, before)
          : [...given]
        : crewmateChat(seat, thread, tasks),
    [before, fence, given, seat, tasks, thread],
  );
  const working = thread?.step !== undefined;
  const threadId = ThreadId.make(seat === null ? "thread-fen" : `thread-crew-${seat.handle}`);
  const routeThreadKey = `${environmentId}:${threadId}`;
  const latestTurn = useMemo(
    () => ({
      turnId: TurnId.make(`turn-${chat}`),
      state: working ? ("running" as const) : ("completed" as const),
      startedAt: minutesAgo(thread?.ago ?? 60),
      completedAt: working ? null : minutesAgo(thread?.ago ?? 60),
    }),
    [chat, thread, working],
  );
  // The engine's word on the chat's runs, as a Mate's conversation has it: each turn one run.
  const runCards = useMemo(
    () =>
      harnessRunCards({
        timelineEntries: entries,
        isWorking: working,
        runningTurnId: working ? latestTurn.turnId : null,
        latestTurn,
      }),
    [entries, latestTurn, working],
  );
  const dock = useMemo(
    () =>
      deriveDock({
        timelineEntries: entries,
        isWorking: working,
        runningTurnId: working ? latestTurn.turnId : null,
        agentPanelModel: emptyAgentPanelModel(),
        plan: null,
        pause: null,
      }),
    [entries, latestTurn, working],
  );
  const profile =
    seat === null
      ? null
      : (crew.snapshot?.crewmates.find((candidate) => candidate.handle === seat.handle) ?? null);
  const crewTimeline: CrewTimeline | null =
    seat === null
      ? null
      : {
          crewId: crew.snapshot?.crewId ?? "crew",
          firstCardId: entries.find((entry) => entry.id.includes("-card-"))?.id ?? null,
          origin: null,
          tasks,
          crewmate: { handle: seat.handle, profile },
          lead: crew.snapshot?.crewmates.find((candidate) => candidate.kind === "lead") ?? null,
          crewmates: crew.snapshot === null ? null : crew.snapshot.crewmates,
          mateName: mate.name,
          mateTint: mate.tint,
          onOpenThread: noop,
          onSaveJob: null,
        };
  const listRef = useRef<LegendListRef | null>(null);
  // Following its end as the app's conversation does: a person's own navigation (a fold opened in
  // place) holds where they read, and their return to the end follows it again.
  const [follows, setFollows] = useState(true);
  return (
    <RegistryContext value={registry}>
      <main className="flex min-w-0 flex-1 flex-col">
        <WorkspacePageHeader
          className="relative bg-toolbar text-toolbar-foreground"
          data-chat-header
        >
          <AppBarView
            {...harnessAppBar({
              mate: { name: mate.name, tint: mate.tint, state: "idle" },
              crewmate: seat === null ? null : { name: seat.displayName, tint: seat.tint },
              ...pill,
            })}
          />
        </WorkspacePageHeader>
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative flex min-h-0 flex-1 flex-col">
            <GivenRunCards value={runCards}>
              <KeptTimelines
                alive={keptForever}
                crewTimeline={crewTimeline}
                open={routeThreadKey}
                Reader={readsNothing}
                timeline={{
                  isWorking: working,
                  activeTurnStartedAt: working ? latestTurn.startedAt : null,
                  listRef,
                  timelineEntries: entries,
                  latestTurn,
                  runningTurnId: working ? latestTurn.turnId : null,
                  working: dock,
                  routeThreadKey,
                  onImageExpand: noop,
                  activeThreadEnvironmentId: environmentId,
                  markdownCwd: undefined,
                  resolvedTheme: harnessAppearance,
                  timestampFormat: "locale",
                  workspaceRoot: undefined,
                  anchorMessageId: null,
                  onAnchorReady: noop,
                  contentInsetEndAdjustment: COMPOSER_HEIGHT,
                  liveFollowEnabled: follows,
                  onIsAtEndChange: (atEnd, { byPerson }) => {
                    if (atEnd && byPerson) setFollows(true);
                  },
                  onPersonInput: noop,
                  onManualNavigation: () => setFollows(false),
                  hideEmptyPlaceholder: false,
                  loading: false,
                  syncing: false,
                  topFadeEnabled: true,
                  loadEarlier:
                    earlierFrom === undefined
                      ? null
                      : { loading: false, onLoadEarlier: noop, from: earlierFrom },
                }}
              />
            </GivenRunCards>
          </div>
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-5 pt-2"
            style={{ height: COMPOSER_HEIGHT }}
          >
            <div
              className="mx-auto max-w-3xl rounded-sheet border border-border bg-card shadow-sm"
              style={{ height: COMPOSER_HEIGHT - 20 }}
            />
          </div>
        </div>
      </main>
    </RegistryContext>
  );
}

// Dana is signed in, as in the crew harness: a card writes to its conversation as her.
const SNAPSHOT_VIEWER = {
  status: "signed-in",
  user: { id: "dana", fullName: "Dana Novak" },
  activeOrganization: null,
} as unknown as ZeropsSessionValue;

/**
 * A Mate's chat on its page, signed in, whose crew is read from a snapshot as the app reads one:
 * applied and current.
 */
export function SnapshotCrewChat({
  snapshot,
  ...props
}: Omit<Parameters<typeof CrewChat>[0], "crew"> & { readonly snapshot: CrewSnapshot }) {
  const crew = useMemo<CrewRead>(
    () => ({
      status: "applied",
      snapshot,
      view: deriveCrewView(snapshot, [], readCrewThread),
      current: true,
    }),
    [snapshot],
  );
  return (
    <ZeropsSessionContext.Provider value={SNAPSHOT_VIEWER}>
      <div className="flex h-screen bg-background text-foreground">
        <CrewChat {...props} crew={crew} />
      </div>
    </ZeropsSessionContext.Provider>
  );
}
