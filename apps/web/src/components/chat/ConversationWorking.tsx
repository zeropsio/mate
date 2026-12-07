/**
 * What runs alongside the Mate while it works, under its record: a status
 * bar for each thing that runs — a deploy stepping through its pipeline in the
 * Zerops GUI's words, a service in trouble, the task list, the helpers, the
 * background tasks. A bar says what runs now; the chat says when it started
 * and how it ended. The browser is no drawer here: a check is its row of the
 * chat, from its start. Pipelines and tasks unfold here. The helpers line
 * opens the Helpers page.
 *
 * It is the card's bottom, so it may change shape: a bar that arrives opens
 * its room, and one that leaves gives it back, easing shut as a run's work
 * folds into its line. After the turn the helpers and the Mate's own jobs
 * stand at the conversation's bottom until they finish.
 */
import { RUN_TRAY_GLYPH, RUN_TRAY_WHOLE } from "./runTray";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { isGitPushOnly, type ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import {
  createContext,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { ChevronDownIcon, ChevronRightIcon, TerminalIcon } from "lucide-react";

import { useChangedSinceShown } from "~/hooks/useChangedSinceShown";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { useOperationCard } from "../zerops/operation/useOperationCard";
import { useStandupReading } from "../../zerops/activity/useStandupReading";
import { Button } from "../ui/button";
import { Row } from "../ui/row";
import {
  formatWorkDuration,
  incidentsAtRest,
  incidentsStanding,
  servicesWithStandIns,
  type IncidentModel,
} from "./conversation.logic";
import { standInOf } from "@t3tools/client-runtime/zerops/serviceMap";
import { useZeropsMateCopies, useZeropsTopology } from "../../zerops/useZeropsFeeds";
import {
  detailLines,
  importLines,
  lineSegments,
  observedLinesOf,
  operationSubject,
  PIPELINE_BAR,
  settledOperationWords,
} from "./operationBar.logic";
import { opensOnto, standsOpen } from "./opens.logic";
import { StatusBar, type BarTone } from "./StatusBar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { DockHelpersLine, DockModel } from "./conversationDock.logic";
import { ElapsedSince, type ConversationSpeaker } from "./ConversationRows";
import { DetailRow, spanOf, ToneDot } from "./DetailRow";
import { usePanelDraws } from "./conversationWatch";
import { showHelper } from "./helperFocus";
import { standupBar } from "./standupBar.logic";
import { OperationDetail } from "./RunOperationBubbles";
import { useHoldReading } from "./runCardContext";
import { PlanSteps } from "./RunPlanSteps";
import { drawerEase, stepHeight, type CarriedRow } from "./stepHeight";
import { useEasedRoom } from "./runRoom";
import { STOPPING_WORDS } from "../../zerops/conversationStop.logic";
import { backgroundBand, TASK_TONE, type BandLine } from "./workingBands.logic";

// ---------------------------------------------------------------------------
// Arriving live
// ---------------------------------------------------------------------------

/** Whether the panel has been drawn once: set after its first commit. */
const PanelShownContext = createContext<{ readonly current: boolean }>({ current: true });

/**
 * Whether something drawn now arrived while the person watched: what a
 * conversation opens onto is simply there, and only what arrives after the
 * panel was first drawn eases in (the owner, 2026-09-26: "retriggering
 * animation of existing items").
 */
function useArrivedLive(): boolean {
  const shown = use(PanelShownContext);
  const [arrived] = useState(() => shown.current);
  return arrived;
}

// ---------------------------------------------------------------------------
// The status bars
// ---------------------------------------------------------------------------

const STEP_BAR: Record<string, BarTone> = {
  done: "done",
  running: "running",
  failed: "failed",
  queued: "waiting",
};

const INCIDENT_BAR: Record<IncidentModel["tone"], BarTone> = {
  attention: "attention",
  ok: "done",
  failed: "failed",
  rest: "waiting",
};

function TrayChevron({ opens }: { readonly opens: boolean }) {
  return opens ? (
    <ChevronDownIcon
      aria-hidden="true"
      className={cn(
        RUN_TRAY_GLYPH,
        "text-muted-foreground transition-[color,rotate] duration-150 group-hover/row:text-foreground group-aria-expanded/row:rotate-180 motion-reduce:transition-none",
      )}
    />
  ) : (
    <span aria-hidden="true" className={RUN_TRAY_GLYPH} />
  );
}

/**
 * One pipeline's status bar in the tray's grid, with its current step and
 * clock. Given `onToggle`, its chevron opens the detail below it.
 */
function Instrument({
  subject,
  bar,
  words,
  figure = null,
  failed = false,
  label,
  open = false,
  onToggle = null,
}: {
  readonly subject: string;
  readonly bar: ReadonlyArray<{ readonly key: string; readonly tone: BarTone }>;
  readonly words: ReactNode;
  readonly figure?: ReactNode;
  readonly failed?: boolean;
  readonly label: string;
  readonly open?: boolean;
  readonly onToggle?: (() => void) | null;
}) {
  // Narrow, the name takes its own line over the bar and the words, so the
  // words stay readable; either way a name past its room gives way, whole on
  // hover, and nothing runs over the figure.
  const title = (
    <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 @md/panel:flex-nowrap">
      <Tooltip>
        <TooltipTrigger
          render={
            <span className="min-w-0 basis-full truncate text-start font-medium text-foreground @md/panel:min-w-24 @md/panel:max-w-1/2 @md/panel:shrink-0 @md/panel:basis-auto" />
          }
        >
          {subject}
        </TooltipTrigger>
        <TooltipPopup side="top">{subject}</TooltipPopup>
      </Tooltip>
      <StatusBar className="w-14 shrink-0 @md/panel:w-28" segments={bar} />
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-start",
          failed ? "text-status-failed-text" : "text-muted-foreground",
        )}
      >
        {words}
      </span>
    </span>
  );
  if (onToggle === null) {
    return (
      <Row
        aria-label={label}
        control={<TrayChevron opens={false} />}
        controlStays
        meta={figure}
        role="group"
        size="bar"
        title={title}
      />
    );
  }
  return (
    <Row
      aria-expanded={open}
      aria-label={label}
      control={<TrayChevron opens />}
      controlStays
      meta={figure}
      onClick={onToggle}
      pressable
      render={<button type="button" />}
      size="bar"
      title={title}
    />
  );
}

/**
 * The background tasks' band, as one line:
 * its mark says how it stands, then what it names it by — a count where there
 * are several, the background's glyph — the title of the one in focus, the
 * others in words, and its time. One line in every state, so nothing shifts
 * as work starts and ends; a new title eases in, only once the person watched
 * the old one.
 */
function Band({
  line,
  glyph = null,
  open = false,
  onToggle = null,
}: {
  readonly line: BandLine;
  readonly glyph?: ReactNode;
  readonly open?: boolean;
  readonly onToggle?: (() => void) | null;
}) {
  const changed = useChangedSinceShown(line.title);
  const title = (
    <span className="flex min-w-0 items-center gap-2">
      {glyph}
      <span
        key={line.title}
        className={cn(
          "min-w-0 truncate text-foreground",
          changed && "animate-words-in motion-reduce:animate-none",
        )}
      >
        {line.title}
      </span>
      {line.others === null ? null : (
        <span className="min-w-0 max-w-1/2 shrink-0 truncate text-muted-foreground">
          · {line.others}
        </span>
      )}
    </span>
  );
  const lead = <ToneDot tone={line.tone} />;
  const meta = spanOf(line.startedAt, line.endedAt);
  if (onToggle === null) {
    return (
      <Row
        aria-label={line.label}
        control={<TrayChevron opens={false} />}
        controlStays
        lead={lead}
        meta={meta}
        role="group"
        size="bar"
        title={title}
      />
    );
  }
  return (
    <Row
      aria-expanded={open}
      aria-label={`${line.label}. ${open ? "Hide" : "Show"} each one`}
      control={<TrayChevron opens />}
      controlStays
      lead={lead}
      meta={meta}
      onClick={onToggle}
      pressable
      render={<button type="button" />}
      size="bar"
      title={title}
    />
  );
}

function HelpersLine({
  line,
  threadRef,
  onOpenAgents,
}: {
  readonly line: DockHelpersLine;
  readonly threadRef: ScopedThreadRef | null;
  readonly onOpenAgents: () => void;
}) {
  const opens = usePanelDraws({ kind: "agents" });
  const count = `${line.count} ${line.count === 1 ? "helper" : "helpers"}`;
  const waiting =
    line.waiting === 0
      ? null
      : line.waitsOn !== null
        ? `${line.waiting} ${line.waiting === 1 ? "waits" : "wait"} on ${line.waitsOn}`
        : line.count === 1
          ? "needs you"
          : `${line.waiting} ${line.waiting === 1 ? "needs" : "need"} you`;
  const prefix = [
    count,
    waiting,
    line.failed > 0 ? `${line.failed} failed` : null,
    line.cutOff > 0 ? `${line.cutOff} cut off` : null,
    line.done ? "done" : null,
  ]
    .filter((part) => part !== null)
    .join(" · ");
  const names = line.names.join(", ");
  const label = names ? `${prefix} · ${names}` : prefix;
  const tone =
    line.waiting > 0 && line.waitsOn === null
      ? "attention"
      : line.failed > 0 || line.cutOff > 0
        ? "failed"
        : null;
  const title = (
    <span
      className="flex h-5 max-w-full flex-wrap overflow-hidden whitespace-pre"
      aria-hidden="true"
    >
      <span
        className={cn(
          "max-w-full shrink-0 truncate",
          line.away ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {prefix}
      </span>
      {names ? (
        // The hidden sample takes just enough space for a readable cut. If it
        // wraps, the second line is clipped and the separator goes with it.
        <span className={cn("relative flex-auto", line.away && "text-muted-foreground")}>
          <span className="invisible">
            {" · "}
            {names.length > 8 ? `${names.slice(0, 8)}…` : names}
          </span>
          <span className="absolute inset-0 overflow-hidden text-ellipsis whitespace-pre">
            {" · "}
            {names}
          </span>
        </span>
      ) : null}
    </span>
  );
  return (
    <Row
      aria-label={label}
      className="[&_[data-slot=row-title]]:w-full"
      control={
        opens ? (
          <ChevronRightIcon
            aria-hidden="true"
            className={cn(RUN_TRAY_GLYPH, "text-muted-foreground group-hover/row:text-foreground")}
          />
        ) : (
          <TrayChevron opens={false} />
        )
      }
      controlStays
      data-helpers-line=""
      lead={
        tone === null || line.away ? null : (
          <span aria-hidden="true">
            <ToneDot tone={tone} />
          </span>
        )
      }
      meta={line.clock === null ? null : spanOf(line.clock.startedAt, line.clock.endedAt)}
      onClick={
        opens
          ? () => {
              if (threadRef !== null)
                showHelper(scopedThreadKey(threadRef), line.helperId, line.rowId);
              onOpenAgents();
            }
          : undefined
      }
      pressable={opens}
      render={opens ? <Button variant="bare" /> : <div role="group" />}
      size="bar"
      title={title}
    />
  );
}

/** What a bar holds, opened under it: it eases into its room, once. */
function InstrumentDetail({ children }: { readonly children: ReactNode }) {
  return (
    <div className="grid animate-room-open motion-reduce:animate-none" data-working-detail>
      <div className="min-h-0 overflow-hidden">
        <div className="ps-9 pe-3.5 pt-1 pb-3">{children}</div>
      </div>
    </div>
  );
}

/**
 * Where a deploy stands: the step running now in the Zerops GUI's own
 * sentence, a segment per step of its pipeline in its state's tone.
 */
function useDeployReading(operation: ZeropsOperation, environmentId: EnvironmentId | null) {
  const regions = useOperationCard(operation, environmentId);
  const pipeline = regions.observed?.pipeline;
  const steps = regions.observed?.steps ?? operation.steps;
  const running = operation.phase === "running";
  const failed = operation.phase === "failed";
  const pipelineStep =
    pipeline === undefined
      ? undefined
      : (pipeline.steps.find((step) => step.id === pipeline.currentStepId) ??
        pipeline.steps.at(-1));
  const fallbackStep =
    steps.find((step) => step.state === "running") ??
    steps.find((step) => step.state === "failed") ??
    steps.findLast((step) => step.state === "done");
  // A service of a batch has one step, named by the service: its state is
  // the words, never its name a second time. A git push is its status word
  // throughout ("Pushing", "Pushed"): it has no build to watch.
  const pushOnly = isGitPushOnly(operation);
  const words =
    !running || pushOnly
      ? operation.statusWord
      : pipeline?.calculating
        ? "Calculating steps"
        : pipelineStep !== undefined
          ? pipelineStep.sentence
          : fallbackStep !== undefined && fallbackStep.label !== operation.subject
            ? fallbackStep.label
            : operation.statusWord;
  const live =
    pipeline !== undefined && pipeline.steps.length > 0
      ? pipeline.steps.map((step) => ({ key: step.id, tone: PIPELINE_BAR[step.state] }))
      : steps.length > 0
        ? steps.map((step) => ({ key: step.id, tone: STEP_BAR[step.state] ?? "waiting" }))
        : [{ key: "whole", tone: "running" as const }];
  // Settled, the bar says how it ended even when the feed has not caught up:
  // a deploy that finished is whole, one that failed stops where it failed.
  const bar = live.map((segment) => ({
    key: segment.key,
    tone: running
      ? segment.tone
      : failed
        ? segment.tone === "running"
          ? ("failed" as const)
          : segment.tone
        : ("done" as const),
  }));
  return { regions, words, bar, running, failed };
}

/**
 * A bar whose control stopped opening — its rows dropped to none — is shut,
 * not left open behind it: when it opens again it starts closed, never
 * springing open by itself.
 */
function useShutWhenItStopsOpening(open: boolean, opens: boolean, onShut: () => void) {
  useLayoutEffect(() => {
    if (open && !opens) onShut();
  });
}

/** A deploy's status bar: its service, its pipeline, the step running now, how long. */
function DeployInstrument({
  operation,
  environmentId,
  open,
  onToggle,
  onShut,
  detail,
}: {
  readonly operation: ZeropsOperation;
  readonly environmentId: EnvironmentId | null;
  readonly open: boolean;
  readonly onToggle: () => void;
  /** Its control stopped opening: it is shut. */
  readonly onShut: () => void;
  /** What it opens to, under it. */
  readonly detail: ReactNode;
}) {
  const reading = useDeployReading(operation, environmentId);
  const { running } = reading;
  // An import is its services: a segment each, and settled, how many failed.
  const lines = operation.kind === "import" ? importLines(operation) : null;
  const bar = lines === null ? reading.bar : lineSegments(lines);
  const words = (lines === null ? null : settledOperationWords(operation, lines)) ?? reading.words;
  const failed = lines === null ? reading.failed : lines.some((line) => line.state === "failed");
  const subject = operationSubject(operation);
  const opens = opensOnto({
    control: "operation",
    lines: detailLines(operation, null, observedLinesOf(reading.regions.observed)),
    reasonCut: false,
  });
  const settledMs =
    operation.settledAt === undefined
      ? null
      : Date.parse(operation.settledAt) - Date.parse(operation.anchorAt);
  // Open only while it opens onto something: rows that dropped to none close it.
  const shown = standsOpen(open, opens);
  useShutWhenItStopsOpening(open, opens, onShut);
  return (
    <>
      <Instrument
        bar={bar}
        failed={failed}
        figure={
          running ? (
            <ElapsedSince since={operation.anchorAt} />
          ) : settledMs !== null && Number.isFinite(settledMs) ? (
            formatWorkDuration(settledMs)
          ) : null
        }
        label={`${subject}: ${words}.${opens ? ` ${shown ? "Hide" : "Show"} ${lines === null ? "the pipeline" : "each service"}` : ""}`}
        onToggle={opens ? onToggle : null}
        open={shown}
        subject={subject}
        words={words}
      />
      {shown ? <InstrumentDetail>{detail}</InstrumentDetail> : null}
    </>
  );
}

/** A step's key: its words, and how many times the same words came before it. */
/**
 * A stand-up call's status bar: the half it stands up, a segment per service
 * of its environment, the build that runs — or how many do — and how many are up.
 * No clock: the run's is the now line's (K3).
 */
function StandupInstrument({
  operation,
  environmentId,
  open,
  onToggle,
  onShut,
  detail,
}: {
  readonly operation: ZeropsOperation;
  readonly environmentId: EnvironmentId | null;
  readonly open: boolean;
  readonly onToggle: () => void;
  /** Its control stopped opening: it is shut. */
  readonly onShut: () => void;
  /** What it opens to, under it. */
  readonly detail: ReactNode;
}) {
  // The band draws it only while its turn runs.
  const reading = useStandupReading(operation, environmentId, true);
  const { words, figure, segments, failed } = standupBar(reading);
  const subject = operationSubject(operation);
  // No service read yet: nothing to open to.
  const opens = opensOnto({
    control: "operation",
    lines: detailLines(operation, reading?.rows.length ?? null),
    reasonCut: false,
  });
  const shown = standsOpen(open, opens);
  useShutWhenItStopsOpening(open, opens, onShut);
  return (
    <>
      <Instrument
        bar={segments}
        failed={failed && reading !== null && reading.building === 0}
        figure={figure}
        label={`${subject}: ${words}${figure === null ? "" : `, ${figure}`}.${opens ? ` ${shown ? "Hide" : "Show"} each service` : ""}`}
        onToggle={opens ? onToggle : null}
        open={shown}
        subject={subject}
        words={words}
      />
      {shown ? <InstrumentDetail>{detail}</InstrumentDetail> : null}
    </>
  );
}

/** A status bar arriving: it opens its room, once, when it arrived live. */
function Arriving({ children }: { readonly children: ReactNode }) {
  const arrived = useArrivedLive();
  return (
    // Under reduced motion it fades in: every arrival does.
    <li className={cn("grid", arrived && "animate-room-in motion-reduce:animate-run-fade")}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------

/** How long the room of a bar that left takes to close: a run's fold's. */
const ROOM_CLOSE_MS = 360;

/** The panel's room: in a card, its slice of the card; alone, its own. */
function roomOf(panel: HTMLElement): HTMLElement {
  return panel.closest<HTMLElement>('[data-run-tray="middle"]') ?? panel;
}

/**
 * The room of what runs alongside, in its card: it follows its bars up at
 * once — an arriving bar opens its own (`Arriving`) — and gives back the room
 * of one that leaves, or of one the person closed, easing shut as a run's work
 * folds into its line (the owner, 2026-09-30, of a finished deploy's room
 * kept under a live line: "what's up with the big space … at the bottom").
 * Measured after each draw: the room it stood at is held for the frame it
 * would have jumped, then stepped down to what it holds now (`stepHeight`),
 * carrying the rows of its card the list moves (`carry`); `onRoom` hears the
 * room it holds while it closes, and null once it holds none.
 */
function usePanelRoom({
  carry,
  onRoom,
}: {
  readonly carry?: (() => ReadonlyArray<CarriedRow> | null) | undefined;
  readonly onRoom?: ((room: number | null) => void) | undefined;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // The room it stood at: its height once drawn, as it last settled.
  const stoodRef = useRef(0);
  const closingRef = useRef<{ readonly stop: () => void; readonly to: number } | null>(null);
  // What changed in its room since it last settled. A draw that changed
  // nothing there cannot have shrunk it — what does with no draw of its own
  // is the observer's below — so it reads no layout: most of its draws, while
  // a run streams beside it, changed nothing in it.
  const changesRef = useRef<{ readonly observer: MutationObserver; heard: boolean } | null>(null);
  const settle = () => {
    const panel = panelRef.current;
    if (panel === null) return;
    const room = roomOf(panel);
    const closing = closingRef.current;
    const changes = changesRef.current;
    if (changes !== null) {
      const changed = changes.heard || changes.observer.takeRecords().length > 0;
      changes.heard = false;
      if (!changed && closing === null) return;
    }
    const stood = closing === null ? stoodRef.current : room.getBoundingClientRect().height;
    if (closing !== null) room.style.height = "";
    const holds = room.getBoundingClientRect().height;
    if (closing !== null && Math.abs(holds - closing.to) < 0.5) {
      // Drawn again, closing to where it was already going: it goes on.
      room.style.height = `${stood}px`;
      return;
    }
    closing?.stop();
    closingRef.current = null;
    // It grew, or holds the same — or the person asked for no motion, or its
    // run's answer lands under the card's held head in this frame — the room
    // follows at once.
    if (
      holds >= stood - 0.5 ||
      prefersReducedMotion() ||
      panel.closest("[data-timeline-holds-head]") !== null
    ) {
      stoodRef.current = holds;
      if (closing !== null) onRoom?.(null);
      return;
    }
    const carried = carry?.() ?? null;
    const stop = stepHeight({
      element: room,
      from: stood,
      to: holds,
      duration: ROOM_CLOSE_MS,
      ease: drawerEase,
      carried,
      each: (_eased, height) => onRoom?.(height),
      done: () => {
        room.style.height = "";
        closingRef.current = null;
        stoodRef.current = holds;
        onRoom?.(null);
      },
    });
    closingRef.current = { stop, to: holds };
    onRoom?.(stood);
  };
  useLayoutEffect(settle);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (panel === null) return;
    const room = roomOf(panel);
    // What grows it without a draw of its own — a bar opening its room over
    // 420 ms — moves where it stands.
    const observer = new ResizeObserver(() => {
      if (closingRef.current === null) stoodRef.current = room.getBoundingClientRect().height;
    });
    observer.observe(room);
    const changes =
      typeof MutationObserver === "undefined"
        ? null
        : {
            observer: new MutationObserver(() => {
              if (changes !== null) changes.heard = true;
            }),
            heard: false,
          };
    changes?.observer.observe(room, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    changesRef.current = changes;
    return () => {
      changes?.observer.disconnect();
      changesRef.current = null;
      observer.disconnect();
      closingRef.current?.stop();
      closingRef.current = null;
      room.style.height = "";
    };
  }, []);
  return { panelRef, settle };
}

/** Whether anything in the dock runs alongside the Mate: a bar of its own under the live line. */
export function dockDraws(dock: DockModel | null): boolean {
  return (
    dock !== null &&
    (dock.operations.length > 0 ||
      dock.tasks !== null ||
      dock.helpers !== null ||
      dock.background !== null)
  );
}

/**
 * A status bar for each thing that runs — the deploys, a service in trouble,
 * the task list, the helpers, the background tasks. `onDrawn` hears every
 * draw of its own, so the room of a bar
 * the person closed is given back too.
 */
function Instruments({
  dock,
  incidents,
  environmentId,
  threadRef,
  onOpenAgents,
  onDrawn,
}: {
  readonly dock: DockModel | null;
  readonly incidents: ReadonlyArray<IncidentModel>;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly onOpenAgents: () => void;
  readonly onDrawn?: (() => void) | undefined;
}) {
  const hold = useHoldReading();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  // A bar whose control stopped opening is shut (`useShutWhenItStopsOpening`).
  const shut = (key: string) =>
    setOpen((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  useLayoutEffect(() => onDrawn?.());
  // A service the platform works on this moment says nothing stale of itself.
  const topology = useZeropsTopology(incidents.length === 0 ? null : environmentId);
  // zcp's word on what it holds in place, beside the platform's status.
  const lifecycle = useZeropsMateCopies(incidents.length === 0 ? null : environmentId);
  const standing = incidentsAtRest(
    incidentsStanding(
      incidents,
      new Set(
        (topology?.services ?? [])
          .filter((service) => service.transient)
          .map((service) => service.hostname),
      ),
    ),
    servicesWithStandIns(topology?.services, (hostname) => standInOf(hostname, lifecycle)),
  );
  const operations = dock?.operations ?? [];
  const helpers = dock?.helpers ?? null;
  const tasks = dock?.tasks ?? null;
  const background = dock?.background ?? null;
  if (!dockDraws(dock) && standing.length === 0) return null;
  // One task's row would say the bar's own title and time again.
  const backgroundOpens =
    background !== null && opensOnto({ control: "background-bar", tasks: background.tasks.length });
  const backgroundShown = standsOpen(open.has("background"), backgroundOpens);
  if (open.has("background") && !backgroundOpens) shut("background");
  const toggle = (key: string) => {
    // What the person opened is theirs to read: the conversation stops
    // following its end, so the bar they pressed stays where it is (K12).
    hold(!open.has(key), key);
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  return (
    <ul className="grid empty:hidden" data-working-instruments>
      {operations.map((operation) => {
        const detail = (
          <OperationDetail
            environmentId={environmentId}
            operation={operation}
            threadRef={threadRef}
            turnRuns
          />
        );
        return (
          <Arriving key={operation.key}>
            {operation.kind === "standup" ? (
              <StandupInstrument
                detail={detail}
                environmentId={environmentId}
                onShut={() => shut(operation.key)}
                onToggle={() => toggle(operation.key)}
                open={open.has(operation.key)}
                operation={operation}
              />
            ) : (
              <DeployInstrument
                detail={detail}
                environmentId={environmentId}
                onShut={() => shut(operation.key)}
                onToggle={() => toggle(operation.key)}
                open={open.has(operation.key)}
                operation={operation}
              />
            )}
          </Arriving>
        );
      })}
      {standing.map((incident) => (
        <Arriving key={incident.key}>
          <Instrument
            bar={[{ key: "whole", tone: INCIDENT_BAR[incident.tone] }]}
            failed={incident.tone === "failed"}
            label={`${incident.hostname}: ${incident.phases.join(", ")}`}
            subject={incident.hostname}
            words={incident.phases.join(" · ")}
          />
        </Arriving>
      ))}
      {tasks !== null ? (
        <Arriving>
          <Row
            aria-expanded={open.has("tasks")}
            aria-label={`Tasks, ${tasks.done} of ${tasks.steps.length} done`}
            control={<TrayChevron opens />}
            controlStays
            onClick={() => toggle("tasks")}
            pressable
            render={<button type="button" />}
            size="bar"
            title={
              <>
                Tasks{" "}
                <span className="tabular-nums">
                  {tasks.done}/{tasks.steps.length}
                </span>
              </>
            }
          />
          {open.has("tasks") ? (
            <InstrumentDetail>
              <PlanSteps steps={tasks.steps} />
            </InstrumentDetail>
          ) : null}
        </Arriving>
      ) : null}
      {helpers !== null ? (
        <Arriving>
          <HelpersLine line={helpers} onOpenAgents={onOpenAgents} threadRef={threadRef} />
        </Arriving>
      ) : null}
      {background !== null ? (
        <Arriving>
          <Band
            glyph={
              <TerminalIcon
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground"
              />
            }
            line={backgroundBand(background)}
            onToggle={backgroundOpens ? () => toggle("background") : null}
            open={backgroundShown}
          />
          {backgroundShown ? (
            <InstrumentDetail>
              <ul className="grid gap-px">
                {background.tasks.map((task) => (
                  <DetailRow
                    key={task.id}
                    time={spanOf(task.startedAt, task.endedAt)}
                    title={task.title}
                    tone={TASK_TONE[task.state]}
                  />
                ))}
              </ul>
            </InstrumentDetail>
          ) : null}
        </Arriving>
      ) : null}
    </ul>
  );
}

/**
 * What runs alongside the Mate while it works, under its record, and the
 * browser while it checks pages. Nothing at all when nothing runs.
 */
export function ConversationWorking({
  incidents,
  dock,
  environmentId,
  threadRef,
  onOpenAgents,
  carry,
  onRoom,
}: {
  readonly incidents: ReadonlyArray<IncidentModel>;
  readonly dock: DockModel | null;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly onOpenAgents: () => void;
  /** The rows the list moves as its room closes (`usePanelRoom`); none outside a list. */
  readonly carry?: () => ReadonlyArray<CarriedRow> | null;
  /** The room it holds while it closes, and null once it holds none. */
  readonly onRoom?: (room: number | null) => void;
}) {
  const { panelRef, settle } = usePanelRoom({ carry, onRoom });
  // Drawn once: from here on, what arrives arrives live.
  const shownRef = useRef(false);
  useEffect(() => {
    shownRef.current = true;
  }, []);

  return (
    <PanelShownContext value={shownRef}>
      <div ref={panelRef} className="@container/panel" data-conversation-working>
        <Instruments
          dock={dock}
          environmentId={environmentId}
          incidents={incidents}
          onDrawn={settle}
          onOpenAgents={onOpenAgents}
          threadRef={threadRef}
        />
      </div>
    </PanelShownContext>
  );
}

/**
 * The conversation's tray after a turn, with the same helpers line and
 * one line of the Mate's own jobs.
 */
export function ConversationAfterWork({
  speaker,
  state,
  dock,
  threadRef,
  onOpenAgents,
  stopping = false,
}: {
  readonly speaker: ConversationSpeaker;
  readonly state: "working" | "monitoring" | null;
  /** A person's Stop is ending this work: it says so, never that the work goes on. */
  readonly stopping?: boolean;
  readonly dock: DockModel | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly onOpenAgents: () => void;
}) {
  const helpers = dock?.helpers ?? null;
  const jobs = dock?.afterJobs ?? null;
  // As what runs comes and goes, its height eases (`useEasedRoom`).
  const roomRef = useEasedRoom<HTMLElement>(true);
  // Its entrance plays once: the list puts a row back in the page as it moves it, which would
  // play the fade again each time and leave the card half drawn while its work runs on.
  const [entered, setEntered] = useState(false);
  return (
    <section
      ref={roomRef}
      aria-label={`${speaker.name} at work in the background`}
      className={cn(
        RUN_TRAY_WHOLE,
        "@container/panel text-card-foreground",
        entered ? null : "animate-panel-in motion-reduce:animate-none",
      )}
      data-conversation-after-work=""
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setEntered(true);
      }}
    >
      {state === null ? null : (
        <Row
          control={<TrayChevron opens={false} />}
          controlStays
          size="bar"
          title={
            <span className="text-muted-foreground">
              {stopping ? STOPPING_WORDS : "Still working in the background"}
            </span>
          }
        />
      )}
      {helpers === null ? null : (
        <HelpersLine line={helpers} onOpenAgents={onOpenAgents} threadRef={threadRef} />
      )}
      {jobs === null ? null : (
        <Row
          control={<TrayChevron opens={false} />}
          controlStays
          meta={jobs.startedAt === null ? null : spanOf(jobs.startedAt, null)}
          size="bar"
          title={
            <>
              {jobs.count === null
                ? "Jobs of its own"
                : `${jobs.count} ${jobs.count === 1 ? "job" : "jobs"} of its own`}
              {jobs.title ? ` · ${jobs.title}` : null}
            </>
          }
        />
      )}
    </section>
  );
}
