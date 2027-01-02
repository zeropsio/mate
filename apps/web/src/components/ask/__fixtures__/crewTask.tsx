/**
 * A crew's task drawn from made-up data, for the design harness: `CrewTaskStill` is the task's
 * lifecycle card (`CrewChangeCard`) read from a crew's snapshot as a conversation reads it
 * (`crewRunCard`, `crewOnCard`), and `CrewTaskScene` the app's picture around it at the owner's
 * size — the left menu's ground, the Mate's answer with the card in it, and beside it the Crew tab
 * (`CrewSection`) or the task's side panel (`CrewChangeSheet`). Fixtures only: nothing here ships.
 */
import { minutesAgo } from "@t3tools/client-runtime/zerops/__fixtures__/kitClock";
import { crewRunsOnMarks } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import {
  crewLineUp,
  type CrewLineUpReader,
  type CrewLineUpSeat,
} from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type { CrewStartHeld } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_PRESS_WORKING } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewTabLine } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { mateBarSeats, type MateBarCrew } from "@t3tools/client-runtime/zerops/mateBar";
import type { ProcessMate, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { CrewCommand, CrewTask } from "@t3tools/contracts";
import { UsersIcon } from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { type CrewCommandPress, crewCommandKey, crewPressState } from "~/zerops/crew/crewAct";
import { FixedNowContext } from "~/zerops/useNowMs";
import { ANSWER_CARD, ANSWER_CARD_EDGE, TEXT_EDGE } from "../../chat/runTray";
import { Button } from "../../ui/button";
import { Text } from "../../ui/text";
import { type CrewCardPresses, CrewSection } from "../../zerops/crew/CrewSection";
import { MateFace } from "../../zerops/primitives";
import { ChangeCard } from "../../zerops/process/ChangeCard";
import { useWorkSheetWide, WorkSheetCard } from "../../zerops/review/WorkSheet";
import { CrewChangeCard, type CrewTaskChange } from "../CrewChangeCard";
import { CrewChangeSheet } from "../CrewChangeSheet";
import {
  type CrewCardAct,
  type CrewCardActions,
  type CrewOnCard,
  type CrewOnCardInput,
  type CrewProposal,
  crewLineUpSeats,
  crewOnCard,
  withCrewPress,
} from "../crewOnCard.logic";
import type { CrewReportFace } from "../CrewReport";
import { type CrewRunCard, type CrewRunCardInput, crewRunCard } from "../crewRunCard.logic";

/** Who and what every still of a harness page is about. */
export interface CrewTaskFrame {
  readonly mate: ProcessMate;
  readonly reader: ProcessReader;
  readonly app: string;
  /** The crew's own name, which the stills' snapshot is read under. */
  readonly crewName: string;
  /** The task, in its goal's own first words. */
  readonly task: string;
  /** The goal as the Mate wrote it for the crew. */
  readonly brief: string;
  /** Who reviews while no crewmate does. */
  readonly you: CrewLineUpReader;
  readonly faces: ReadonlyArray<CrewReportFace>;
  /** What each crewmate runs on by its handle, as the proposal said it under its name. */
  readonly notes: Readonly<Record<string, string>>;
}

/** What a still says of its task's card. */
export interface CrewTaskCardState {
  readonly title?: string;
  /** The crew the card proposes. */
  readonly proposal?: CrewProposal;
  readonly pressed?: boolean;
  readonly copies?: NonNullable<CrewOnCardInput["copies"]>;
  /** The crew's run, as `crewRunCard` reads it from the crew's snapshot. */
  readonly run?: CrewRunCardInput;
  /** A run its host already read, in place of `run`. */
  readonly card?: CrewRunCard | null;
  readonly short?: { readonly handle: string; readonly words: string | null };
  readonly removed?: boolean;
  readonly putOff?: string;
  /** The task was taken again since: the card is of an earlier take. */
  readonly takenAgain?: boolean;
  /** When its run ended, as its report came. */
  readonly endedWhen?: string;
  readonly change?: CrewTaskChange;
  readonly opening?: boolean;
  readonly folded?: boolean;
  readonly picked?: boolean;
  readonly piecesOpen?: boolean;
  readonly refused?: string;
  /** Why its start waits on the Mate, in the crew's words (`crewStartHeld`). */
  readonly held?: CrewStartHeld;
  /** Its start waits up next, behind the crew whose turn it is. */
  readonly upNext?: {
    readonly crew: string | null;
    readonly behind: string | null;
    readonly key?: string;
  };
  /** Its start waited up next and could not begin when its turn came. */
  readonly missed?: boolean;
  /** The Mate's crews to pick among, where the card cannot tell which the task is for. */
  readonly pick?: ReadonlyArray<{ readonly crewId: string; readonly name: string }>;
  /** No crewmate has a conversation to open, so a piece's row opens nothing. */
  readonly closed?: boolean;
  /** Its Board task's press and ways, the card being that task's one card in its chapter. */
  readonly task?: CrewOnCardInput["task"];
}

/**
 * Its pieces begun, each some minutes apart: how long each has taken shows on its row. One whose
 * fixture says when it began keeps that.
 */
const begun = (tasks: ReadonlyArray<CrewTask>): ReadonlyArray<CrewTask> =>
  tasks.map((task, index) => {
    if (task.state === "proposed" || task.state === "queued") return task;
    const minutes = 3 + index * 9;
    if (task.state !== "landed") return { ...task, begunAt: task.begunAt ?? minutesAgo(minutes) };
    const landedAt = task.landedAt ?? minutesAgo(1);
    const begunAt = new Date(Date.parse(landedAt) - minutes * 60_000).toISOString();
    return { ...task, begunAt, landedAt };
  });

/**
 * What crewmates at work do this moment, as their conversations say it (`liveStepWords`): a builder
 * one of a builder's steps, a lead and a reviewer what they do, who read and run and edit nothing.
 */
const STEPS = [
  "Editing ProductGrid.tsx",
  "Running the filter's tests",
  "Reading stock.service.ts",
  "Thinking",
  "Checking the page on a phone's width",
  "Searching for the price formatter",
];
const STEP_OF = { lead: "Reading catalogue.routes.ts", reader: "Running the product page's tests" };
const doingOf = (input: CrewRunCardInput): NonNullable<CrewRunCardInput["doing"]> =>
  Object.fromEntries(
    (input.crew?.crewmates ?? []).flatMap(({ handle, kind }, index) =>
      input.working.has(handle)
        ? [
            [
              handle,
              {
                words: kind === "writer" ? STEPS[index % STEPS.length]! : STEP_OF[kind],
                since: minutesAgo(2 + index),
              },
            ] as const,
          ]
        : [],
    ),
  );

/** The fixtures' run under the crew's own name, its pieces begun. */
function runOf(input: CrewRunCardInput, frame: CrewTaskFrame): CrewRunCard | null {
  const crew =
    input.crew === null
      ? null
      : {
          ...input.crew,
          board: { tasks: begun(input.crew.board.tasks) },
          crew: {
            ...input.crew.crew,
            name: frame.crewName,
            briefTitle: frame.task,
            briefVersion: 1,
            briefExcerpt: "",
          },
        };
  const card = crewRunCard({
    ...input,
    crew,
    doing: input.doing ?? doingOf(input),
    runsOn: Object.fromEntries(
      Object.entries(crewRunsOnMarks(crew?.crewmates ?? [], [])).map(([handle, mark]) => [
        handle,
        { ...mark, note: frame.notes[handle] ?? mark.note },
      ]),
    ),
  });
  // Its lead still plans: the run began a minute ago, not with the pieces' two hours.
  return card?.phase !== "planning"
    ? card
    : { ...card, startedAt: new Date(frame.reader.now - 72_000).toISOString() };
}

/** The crew a still draws, as its card reads it. */
export function stillCrew(state: CrewTaskCardState, frame: CrewTaskFrame): CrewOnCard | null {
  return crewOnCard({
    proposal: state.proposal ?? null,
    pressed: state.pressed ?? false,
    copies: state.copies ?? null,
    run: state.card ?? (state.run === undefined ? null : runOf(state.run, frame)),
    short: state.short ?? null,
    you: frame.you,
    removed: state.removed ?? false,
    held: state.held ?? null,
    upNext: state.upNext ?? null,
    missed: state.missed ?? false,
    putOff: state.putOff ?? null,
    takenAgain: state.takenAgain,
    pick: state.pick,
    endedWhen: state.endedWhen ?? null,
    mateName: frame.mate.name,
    task: state.task,
  });
}

/**
 * That crew as the top bar's faces read it: from the run itself, as the app's bar does, never from
 * the task's card. None for a state no run tells.
 */
export function stillBarCrews(
  state: CrewTaskCardState,
  frame: CrewTaskFrame,
): ReadonlyArray<MateBarCrew> {
  if (state.run?.crew == null) return [];
  const roster = runOf(state.run, frame)?.roster ?? [];
  return [
    {
      id: "crew",
      name: frame.crewName,
      doing: { kind: "at-work", task: { id: null, title: frame.task }, draft: null },
      seats: mateBarSeats(state.run.crew.crewmates, roster, null),
      work: null,
    },
  ];
}

/** What a still's running clocks count to, where its made-up run is dated; absent, the page's own. */
export function CrewTaskClock({
  now,
  children,
}: {
  readonly now: number | undefined;
  readonly children: ReactNode;
}) {
  return now === undefined ? children : <FixedNowContext value={now}>{children}</FixedNowContext>;
}

/** The faces the Crew tab shows while that crew is at its task. */
export const stillTabLineUp = (
  seats: ReadonlyArray<
    Omit<CrewLineUpSeat, "state"> & { readonly working: boolean; readonly asks: boolean }
  >,
): ReturnType<typeof crewLineUp> =>
  crewLineUp({
    seats: seats.map((seat) => ({
      ...seat,
      state: seat.asks ? "asks" : seat.working ? "working" : "idle",
    })),
    you: null,
    editing: false,
    size: 44,
  });

/** A still's presses do nothing. */
const STILL = () => {};

/** The task's lifecycle card in a state, as a conversation draws it. */
export function CrewTaskStill({
  state,
  frame,
  crew: given,
  onAct = STILL,
  onReply = STILL,
}: {
  readonly state: CrewTaskCardState;
  readonly frame: CrewTaskFrame;
  /** The card's crew, where its scene already read it. */
  readonly crew?: CrewOnCard | null;
  /** A press of the crew's on it; a still does nothing. */
  readonly onAct?: (act: CrewCardAct) => void;
  /** What the reader wrote on it; a still does nothing. */
  readonly onReply?: CrewCardActions["onReply"];
}) {
  const crew = given === undefined ? stillCrew(state, frame) : given;
  if (crew === null) return null;
  return (
    <CrewChangeCard
      app={frame.app}
      change={state.change}
      crew={crew}
      faces={frame.faces}
      folded={state.folded}
      mate={frame.mate}
      nowMs={frame.reader.now}
      onAct={onAct}
      faceOpens={() => (state.closed ? null : () => {})}
      onOpen={() => {}}
      onOpenChat={() => {}}
      onPiece={() => {}}
      onReply={onReply}
      opening={state.opening}
      picked={state.picked}
      piecesOpen={state.piecesOpen}
      reader={frame.reader}
      refused={state.refused}
      title={state.title ?? frame.task}
    />
  );
}

/** A Draft's own card in the conversation, as a crew built it: the crew's line at rest under it. */
function DraftCard({
  change,
  frame,
  title,
}: {
  readonly change: CrewTaskChange;
  readonly frame: CrewTaskFrame;
  readonly title: string;
}) {
  const process = change.process;
  return (
    <ChangeCard
      facts={change.facts}
      minimised={false}
      nowMs={frame.reader.now}
      number={change.number}
      onMinimised={() => {}}
      onOpen={() => {}}
      onPress={() => {}}
      process={process}
      reader={frame.reader}
      title={title}
      waits={change.waits}
    />
  );
}

/** The left menu's width at the owner's size. */
const MENU = 435;

/** One crew's card on the Crew tab beside the conversation. */
export interface CrewTaskTabCrew {
  readonly name: string;
  readonly line: CrewTabLine;
  /** Who sits in it; absent, the task's own crew at what the card says each is at. */
  readonly seats?: ReadonlyArray<CrewLineUpSeat>;
  /** The reader reviews: nobody sits in Reviews. */
  readonly you?: boolean;
  /** The task it works. */
  readonly work?: {
    readonly title: string;
    /** What its run waits on the reader for, at the line's end. */
    readonly need?: { readonly words: string; readonly more: number };
  };
}

export interface CrewTaskSceneProps {
  readonly frame: CrewTaskFrame;
  /** The Mate's words over the card. */
  readonly said: string;
  readonly card: CrewTaskCardState;
  /** The Crew tab beside the conversation: the Mate's crews, in order. */
  readonly tab?: ReadonlyArray<CrewTaskTabCrew>;
  /** The task's side panel over the conversation: the card expanded. */
  readonly panel?: boolean;
  /** The Crew tab's task was pressed: its card stands rung, brought into view. */
  readonly shown?: boolean;
  /**
   * A later answer of the Mate's, which opened the task's Draft: the Draft's own card under it,
   * the crew that built it on its line at rest.
   */
  readonly later?: { readonly said: string; readonly change: CrewTaskChange };
  /**
   * A press of the card's played as a live Mate answered it: from the press, the crew's answer and
   * the record's frames, each at its time. The press stands as the product draws it
   * (`crewPressState`) over the record its step shows.
   */
  readonly play?: ReadonlyArray<CrewTaskPlayStep>;
}

/** What reaches the card at `atMs` from the press: the crew's answer, or a frame of its record. */
export type CrewTaskPlayStep =
  | { readonly atMs: number; readonly answer: true }
  | { readonly atMs: number; readonly card: CrewTaskCardState };

/** The card's state and its press, `played` from the press on (`CrewTaskSceneProps.play`). */
function usePlayedCard(
  card: CrewTaskCardState,
  frame: CrewTaskFrame,
  play: ReadonlyArray<CrewTaskPlayStep> | undefined,
) {
  const [press, setPress] = useState<CrewCommandPress | null>(null);
  const [shown, setShown] = useState(card);
  // Played once from its press: the answer's own change of the press restarts nothing.
  const started = press !== null;
  useEffect(() => {
    if (!started || play === undefined) return;
    const timers = play.map((step) =>
      window.setTimeout(() => {
        if ("answer" in step) setPress((pressed) => pressed && { ...pressed, taken: true });
        else setShown(step.card);
      }, step.atMs),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [started, play]);
  const crew = stillCrew(shown, frame);
  const record = shown.run?.crew ?? null;
  const working = crewPressState(press, record)?.stage === "working";
  const tag = press?.command._tag;
  const drawn =
    crew === null || press === null || !working
      ? crew
      : withCrewPress(
          crew,
          {
            command: press.command,
            word:
              tag === "planAccept" || tag === "answer"
                ? CREW_PRESS_WORKING[tag]
                : CREW_PRESS_WORKING.sending,
            cue: false,
          },
          crewCommandKey,
        );
  const start = (command: CrewCommand) => {
    if (play === undefined || press !== null) return;
    setPress({
      key: crewCommandKey(command),
      command,
      seen: record,
      pressedAt: Date.now(),
      taken: false,
      failure: null,
    });
  };
  const onAct = (act: CrewCardAct) => {
    if (act.kind === "command") start(act.command);
  };
  const onReply: CrewCardActions["onReply"] = (reply, text, taken) => {
    start(
      reply.kind === "tell"
        ? { _tag: "tell", text, mentions: [] }
        : { _tag: "answer", handle: reply.handle, taskId: reply.taskId, text },
    );
    taken?.();
  };
  return { shown, crew: drawn, onAct, onReply };
}

const NO_PRESSES: Omit<CrewCardPresses, "work" | "mateName"> = {
  busy: false,
  creating: false,
  give: {
    tasks: [],
    giving: null,
    onGive: () => {},
    onNewTask: null,
    held: null,
  },
  takesOff: null,
  onFix: () => {},
  onNeed: () => {},
  onEdit: () => {},
  onDone: () => {},
  onRemoveCrew: () => {},
  onRemove: () => {},
  onKeep: () => {},
  onCreate: () => {},
  onCancel: () => {},
  // Every crew here has a lead: its setting stands off, as a crew starts.
  asksFirst: { on: false, offered: true, onChange: () => {} },
};

const stillActions = (frame: CrewTaskFrame): CrewCardActions => ({
  onPress: () => {},
  onReply: () => {},
  onMenu: () => {},
  onPiece: () => {},
  faces: frame.faces,
  onOpenChat: () => {},
  faceOpens: () => () => {},
});

/** The Crew tab: each of the Mate's crews as its card, then New crew. */
function CrewTab({
  crews,
  crew,
  frame,
  onShow,
}: {
  readonly crews: ReadonlyArray<CrewTaskTabCrew>;
  /** The task's crew as its card draws it, for a tab card that follows it. */
  readonly crew: CrewOnCard | null;
  readonly frame: CrewTaskFrame;
  readonly onShow: () => void;
}) {
  return (
    <aside
      className="flex w-135 shrink-0 flex-col border-s border-border bg-background"
      data-crew-tab=""
    >
      <div className="flex h-16 shrink-0 items-center px-2">
        <span className="flex h-7 items-center gap-1.5 rounded-control bg-foreground/6 px-2 text-caption font-medium">
          <UsersIcon aria-hidden="true" className="size-3.5" />
          Crew
        </span>
      </div>
      <div className="grid content-start gap-4 px-5 pb-6">
        {crews.map((row) => (
          <CrewSection
            error={null}
            ghostMenu={undefined}
            key={row.name}
            line={row.line}
            lineUp={crewLineUp({
              seats: row.seats ?? (crew === null ? [] : crewLineUpSeats(crew)),
              you: row.you === true ? frame.you : null,
              editing: row.line.kind === "create" || row.line.kind === "edit",
              size: 44,
            })}
            atTask={crew === null ? null : { crew, actions: stillActions(frame), refused: null }}
            lock={null}
            name={row.name}
            onFace={() => {}}
            onName={() => {}}
            onRemoveFace={undefined}
            presses={{
              ...NO_PRESSES,
              mateName: frame.mate.name,
              work:
                row.work === undefined
                  ? null
                  : {
                      ...row.work,
                      need: row.work.need ?? null,
                      onOpen: onShow,
                      onAnswer: onShow,
                    },
            }}
            removable={row.line.kind === "create" ? null : row.line.kind === "give"}
          />
        ))}
        <div>
          <Button size="sm" variant="secondary">
            New crew
          </Button>
        </div>
      </div>
    </aside>
  );
}

/** The task's side panel over the conversation: the card in its expanded mode. */
function Panel({
  card,
  crew,
  frame,
}: {
  readonly card: CrewTaskCardState;
  readonly crew: CrewOnCard;
  readonly frame: CrewTaskFrame;
}) {
  const title = card.title ?? frame.task;
  const wide = useWorkSheetWide(title);
  const run = card.run === undefined ? null : runOf(card.run, frame);
  return (
    <WorkSheetCard label={title} onClose={() => {}} wide={wide}>
      <CrewChangeSheet
        actions={stillActions(frame)}
        brief={frame.brief}
        app={frame.app}
        change={card.change}
        crew={crew}
        mate={frame.mate}
        nowMs={frame.reader.now}
        onClose={() => {}}
        reader={frame.reader}
        refused={card.refused ?? null}
        title={title}
        usage={card.change === undefined ? (run?.usage ?? []) : []}
      />
    </WorkSheetCard>
  );
}

/**
 * The app's picture at the owner's size: the left menu's ground, the conversation with the Mate's
 * answer and the task's card in it, and beside it the Crew tab or the task's side panel.
 */
export function CrewTaskScene({
  frame,
  said,
  card,
  tab,
  panel = false,
  shown: shownAtFirst = false,
  later,
  play,
}: CrewTaskSceneProps) {
  const played = usePlayedCard(card, frame, play);
  const crew = played.crew;
  const [shown, setShown] = useState(shownAtFirst);
  const cardRef = useRef<HTMLDivElement>(null);
  // The Crew tab's task pressed: its card is brought into view and rung for a moment.
  useEffect(() => {
    if (!shown || shownAtFirst) return;
    cardRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const timer = window.setTimeout(() => setShown(false), 1600);
    return () => window.clearTimeout(timer);
  }, [shown, shownAtFirst]);
  return (
    <div
      className="flex h-dvh bg-background text-foreground"
      style={{ "--menu": `${String(MENU)}px` } as CSSProperties}
    >
      <div className="w-(--menu) shrink-0 border-e max-sm:hidden border-border bg-sidebar" />
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className={cn("mx-auto w-full min-w-0 max-w-3xl py-10", TEXT_EDGE)}>
          <div
            className={cn("grid gap-3 py-3", ANSWER_CARD, ANSWER_CARD_EDGE)}
            data-crew-task-answer=""
          >
            <div className="flex items-center gap-2">
              <MateFace size={16} state="idle" tint={frame.mate.tint} />
              <Text variant="heading">{frame.mate.name}</Text>
              <Text variant="voice">wrote 8s</Text>
            </div>
            <p className="m-0 text-typed text-foreground">{said}</p>
            <div
              className={cn(
                "rounded-card transition-shadow duration-200 ease-out",
                shown && "ring-2 ring-ring ring-offset-2 ring-offset-run-tray",
              )}
              ref={cardRef}
            >
              <CrewTaskStill
                crew={crew}
                frame={frame}
                onAct={played.onAct}
                onReply={played.onReply}
                state={{ ...played.shown, picked: panel }}
              />
            </div>
          </div>
          {later === undefined ? null : (
            <div className={cn("mt-6 grid gap-3 py-3", ANSWER_CARD, ANSWER_CARD_EDGE)}>
              <div className="flex items-center gap-2">
                <MateFace size={16} state="idle" tint={frame.mate.tint} />
                <Text variant="heading">{frame.mate.name}</Text>
                <Text variant="voice">wrote 2s</Text>
              </div>
              <p className="m-0 text-typed text-foreground">{later.said}</p>
              <DraftCard change={later.change} frame={frame} title={card.title ?? frame.task} />
            </div>
          )}
        </div>
      </main>
      {tab === undefined ? null : (
        <CrewTab crew={crew} crews={tab} frame={frame} onShow={() => setShown(true)} />
      )}
      {!panel || crew === null ? null : <Panel card={card} crew={crew} frame={frame} />}
    </div>
  );
}
