/**
 * What runs alongside the Mate while it works, under its record: a row for
 * each thing that runs — a deploy on the step of its pipeline it is on in the
 * Zerops GUI's words, a service in trouble, the task list, the helpers, the
 * background tasks — each its mark, its name and its time, the step rows'
 * anatomy. A row says what runs now; the chat says when it started and how it
 * ended. The browser is no drawer here: a check is its row of the chat, from
 * its start. Pipelines and tasks unfold here. The helpers line opens the
 * Helpers page.
 *
 * It is the card's bottom, so it may change shape: a row that arrives opens
 * its room, and one that leaves gives it back, easing shut as a run's work
 * folds into its line. After the turn the helpers and the Mate's own jobs
 * stand at the conversation's bottom until they finish.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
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

import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";

import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import { useChangedSinceShown } from "~/hooks/useChangedSinceShown";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { useOperationCard } from "../zerops/operation/useOperationCard";
import { useStandupReading } from "../../zerops/activity/useStandupReading";
import { Button } from "../ui/button";
import { Row } from "../ui/row";
import { Spinner } from "../ui/spinner";
import { StepGlyph } from "../zerops/primitives";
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
  liveOperationStep,
  observedLinesOf,
  operationMark,
  operationSubject,
  importLines,
  settledOperationWords,
  type RowMark,
} from "./operationBar.logic";
import { opensOnto, standsOpen } from "./opens.logic";
import { TooltipWhole } from "../ui/tooltip";
import {
  helpersLineStates,
  helpersLineTone,
  type DockHelpersLine,
  type DockModel,
} from "./conversationDock.logic";
import { ElapsedSince, type ConversationSpeaker } from "./ConversationRows";
import { DetailRow, spanOf, ToneDot } from "./DetailRow";
import { usePanelDraws } from "./conversationWatch";
import { showHelpers } from "./helperFocus";
import { standupLine } from "./standupBar.logic";
import { OperationDetail } from "./RunOperationBubbles";
import { useHoldReading } from "./runCardContext";
import { PlanSteps } from "./RunPlanSteps";
import { drawerEase, stepHeight } from "./stepHeight";
import { CallRunsNow } from "./StepRunsNow";
import { setupSaysRuns } from "./stepRunsNow.logic";
import { useEasedRoom } from "./runRoom";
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
// The rows
// ---------------------------------------------------------------------------

/** A service in trouble's tone as its row's mark. */
const INCIDENT_MARK: Record<IncidentModel["tone"], RowMark> = {
  attention: "attention",
  ok: "done",
  failed: "failed",
  rest: "waiting",
};

/** A background task's tone as its row's mark. */
const TONE_MARK: Record<ServiceStatusToneId, RowMark> = {
  busy: "running",
  ok: "done",
  failed: "failed",
  attention: "attention",
  off: "stopped",
};

/** A row's mark, as the helpers' and the steps' beside it: the spinner while it runs, else its step's glyph. */
function RowMarkGlyph({ mark }: { readonly mark: RowMark }) {
  return (
    <span aria-hidden="true" className="flex">
      {mark === "running" ? (
        <Spinner role="presentation" size="sm" tone="busy" />
      ) : (
        <StepGlyph state={mark === "attention" ? "waits" : mark} />
      )}
    </span>
  );
}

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
 * One thing that runs, as a row of the tray: its mark, its name, the step it
 * is on in words, and its clock. Given `onToggle`, its chevron opens the
 * detail below it.
 */
function OperationRow({
  subject,
  mark,
  words,
  figure = null,
  failed = false,
  label,
  open = false,
  onToggle = null,
}: {
  readonly subject: string;
  readonly mark: RowMark;
  readonly words: ReactNode;
  readonly figure?: ReactNode;
  readonly failed?: boolean;
  readonly label: string;
  readonly open?: boolean;
  readonly onToggle?: (() => void) | null;
}) {
  // The words give way first; a name past its room then gives way too, whole on hover.
  const title = (
    <span className="flex min-w-0 items-center gap-2">
      <TooltipWhole
        render={<span className="min-w-0 truncate text-start text-foreground" />}
        side="top"
      >
        {subject}
      </TooltipWhole>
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
  const lead = <RowMarkGlyph mark={mark} />;
  if (onToggle === null) {
    return (
      <Row
        aria-label={label}
        control={<TrayChevron opens={false} />}
        controlStays
        lead={lead}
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
      lead={lead}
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
 * its mark says how it stands, then the title of the one in focus, the
 * others in words, and its time. One line in every state, so nothing shifts
 * as work starts and ends; a new title eases in, only once the person watched
 * the old one.
 */
function Band({
  line,
  open = false,
  onToggle = null,
}: {
  readonly line: BandLine;
  readonly open?: boolean;
  readonly onToggle?: (() => void) | null;
}) {
  const changed = useChangedSinceShown(line.title);
  const title = (
    <span className="flex min-w-0 items-center gap-2">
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
  const lead = <RowMarkGlyph mark={TONE_MARK[line.tone]} />;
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
  const count = `${line.count} ${oneOrMany(line.count, "subagent", "subagents")}`;
  const prefix = [count, ...helpersLineStates(line), ...(line.done ? ["done"] : [])].join(" · ");
  const names = line.names.join(", ");
  const label = [prefix, names, line.now ?? ""].filter(Boolean).join(" · ");
  const tone = helpersLineTone(line);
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
        // How they stand, as a mark: who needs a look in its dot, else the spinner while any
        // works, the done check once all finished, and none while their Mate is away.
        line.away ? null : (
          <span aria-hidden="true" className="flex">
            {tone !== null ? (
              <ToneDot tone={tone} />
            ) : line.done ? (
              <StepGlyph state="done" />
            ) : (
              <Spinner role="presentation" size="sm" tone="busy" />
            )}
          </span>
        )
      }
      meta={line.clock === null ? null : spanOf(line.clock.startedAt, line.clock.endedAt)}
      line={line.now ?? undefined}
      onClick={
        opens
          ? () => {
              if (threadRef !== null)
                showHelpers(
                  scopedThreadKey(threadRef),
                  line.helperId === null
                    ? { kind: "list", rowId: line.rowId }
                    : { kind: "helper", id: line.helperId },
                );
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

/** What a row holds, opened under it: it eases into its room, once. */
function InstrumentDetail({ children }: { readonly children: ReactNode }) {
  return (
    <div className="grid animate-room-open motion-reduce:animate-none" data-working-detail>
      <div className="min-h-0 overflow-hidden">
        <div className="ps-8.5 pe-1.5 pt-1 pb-3">{children}</div>
      </div>
    </div>
  );
}

/**
 * Where a deploy stands: the step it is on, by its name in the Zerops GUI's
 * words, and that step's mark; settled, its own word and how it ended.
 */
function useDeployReading(operation: ZeropsOperation, environmentId: EnvironmentId | null) {
  const regions = useOperationCard(operation, environmentId);
  const pipeline = regions.observed?.pipeline;
  const running = operation.phase === "running";
  // A service of a batch has one step, named by the service: its state is
  // the words, never its name a second time. A git push is its status word
  // throughout ("Pushing", "Pushed"): it has no build to watch.
  const step = running && !isGitPushOnly(operation) ? liveOperationStep(operation, pipeline) : null;
  const words = step === null || step === operation.subject ? operation.statusWord : step;
  return {
    regions,
    words,
    mark: operationMark(operation, pipeline),
    running,
    failed: operation.phase === "failed",
  };
}

/**
 * A row whose control stopped opening — its rows dropped to none — is shut,
 * not left open behind it: when it opens again it starts closed, never
 * springing open by itself.
 */
function useShutWhenItStopsOpening(open: boolean, opens: boolean, onShut: () => void) {
  useLayoutEffect(() => {
    if (open && !opens) onShut();
  });
}

/**
 * A deploy's row: the step it is on, its service, how long. A new Mate setting itself up is the
 * setup's own line: Setting up, then its steps in a row (looked at, created, finished), each with
 * its mark, the one under way in the foreground ink. The tray keeps it while the setup runs, so
 * its steps never scroll away with the notes.
 */
function DeployInstrument({
  operation,
  saysRuns,
  environmentId,
  open,
  onToggle,
  onShut,
  detail,
}: {
  readonly operation: ZeropsOperation;
  /** What the platform runs for it stands under its row (`setupSaysRuns`). */
  readonly saysRuns: boolean;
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
  // An import is its services: settled, how many failed.
  const lines = operation.kind === "import" ? importLines(operation) : null;
  const words = (lines === null ? null : settledOperationWords(operation, lines)) ?? reading.words;
  const failed = lines === null ? reading.failed : lines.some((line) => line.state === "failed");
  const steps = operation.kind === "bootstrap" ? operation.steps : [];
  const at = steps.find((step) => step.state === "running" || step.state === "failed");
  const subject = steps.length === 0 ? operationSubject(operation) : SETTING_UP;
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
      <OperationRow
        failed={failed}
        figure={
          running ? (
            <ElapsedSince since={operation.anchorAt} />
          ) : settledMs !== null && Number.isFinite(settledMs) ? (
            formatWorkDuration(settledMs)
          ) : null
        }
        label={`${subject}: ${at?.label ?? words}.${opens ? ` ${shown ? "Hide" : "Show"} ${lines === null ? "the pipeline" : "each service"}` : ""}`}
        mark={reading.mark}
        onToggle={opens ? onToggle : null}
        open={shown}
        subject={subject}
        words={
          steps.length === 0 ? (
            words
          ) : (
            // On a phone, the step under way alone, whole: three cut to a letter each said nothing.
            <span className="flex min-w-0 items-center gap-4" data-setup-steps="">
              {steps.map((step) => (
                <span
                  className={cn(
                    "flex min-w-0 items-center gap-1.5",
                    step === at ? "text-foreground" : "text-muted-foreground",
                    at !== undefined && step !== at && "max-sm:hidden",
                  )}
                  key={step.id}
                >
                  <StepGlyph state={SETUP_STEP_GLYPH[step.state]} />
                  <span className="truncate">{step.label}</span>
                </span>
              ))}
            </span>
          )
        }
      />
      {running && saysRuns ? (
        <div className="ps-8.5 pe-1.5">
          <CallRunsNow environmentId={environmentId} since={operation.anchorAt} />
        </div>
      ) : null}
      {shown ? <InstrumentDetail>{detail}</InstrumentDetail> : null}
    </>
  );
}

/**
 * A stand-up call's row: the half it stands up, the build that runs — or how
 * many do — and how many are up. No clock: the run's is the now line's (K3).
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
  const { words, figure, mark, failed } = standupLine(reading);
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
      <OperationRow
        failed={failed && reading !== null && reading.building === 0}
        figure={figure}
        label={`${subject}: ${words}${figure === null ? "" : `, ${figure}`}.${opens ? ` ${shown ? "Hide" : "Show"} each service` : ""}`}
        mark={mark}
        onToggle={opens ? onToggle : null}
        open={shown}
        subject={subject}
        words={words}
      />
      {shown ? <InstrumentDetail>{detail}</InstrumentDetail> : null}
    </>
  );
}

/** A new Mate's setup, as its row names it. */
const SETTING_UP = "Setting up";

/** A setup step's mark, as every step list draws it (`StepGlyph`). */
const SETUP_STEP_GLYPH = {
  queued: "waiting",
  running: "running",
  done: "done",
  failed: "failed",
  skipped: "stopped",
} as const;

/** A row arriving: it opens its room, once, when it arrived live. */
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

/** How long the room of a row that left takes to close: a run's fold's. */
const ROOM_CLOSE_MS = 360;

/** The panel's room: in a card, its slice of the card; alone, its own. */
function roomOf(panel: HTMLElement): HTMLElement {
  return panel.closest<HTMLElement>('[data-run-tray="middle"]') ?? panel;
}

/**
 * The room of what runs alongside, in its card: it follows its rows up at
 * once — an arriving row opens its own (`Arriving`) — and gives back the room
 * of one that leaves, or of one the person closed, easing shut as a run's work
 * folds into its line (the owner, 2026-09-30, of a finished deploy's room
 * kept under a live line: "what's up with the big space … at the bottom").
 * Measured after each draw: the room it stood at is held for the frame it
 * would have jumped, then stepped down to what it holds now (`stepHeight`).
 * Its card is one row of the list: following the end, the list measures each
 * step in the frame it takes it and the view, clamped at the shorter end,
 * comes down with it, so the card's edge stands still.
 */
function usePanelRoom() {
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
      return;
    }
    const stop = stepHeight({
      element: room,
      from: stood,
      to: holds,
      duration: ROOM_CLOSE_MS,
      ease: drawerEase,
      done: () => {
        room.style.height = "";
        closingRef.current = null;
        stoodRef.current = holds;
      },
    });
    closingRef.current = { stop, to: holds };
  };
  useLayoutEffect(settle);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (panel === null) return;
    const room = roomOf(panel);
    // What grows it without a draw of its own — a row opening its room over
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

/** Whether anything in the dock runs alongside the Mate: a row of its own under the live line. */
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
 * A row for each thing that runs — the deploys, a service in trouble,
 * the task list, the helpers, the background tasks. `onDrawn` hears every
 * draw of its own, so the room of a row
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
  // A row whose control stopped opening is shut (`useShutWhenItStopsOpening`).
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
  // One task's row would say the row's own title and time again.
  const backgroundOpens =
    background !== null && opensOnto({ control: "background-bar", tasks: background.tasks.length });
  const backgroundShown = standsOpen(open.has("background"), backgroundOpens);
  if (open.has("background") && !backgroundOpens) shut("background");
  const toggle = (key: string) => {
    // What the person opened is theirs to read: the conversation stops
    // following its end, so the row they pressed stays where it is (K12).
    hold(!open.has(key), key);
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  return (
    // Its rows' grounds reach past the card's text edges, their marks and words on them (`bar`).
    <ul className="-mx-1.5 grid empty:hidden" data-working-instruments>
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
                saysRuns={setupSaysRuns(operations)}
              />
            )}
          </Arriving>
        );
      })}
      {standing.map((incident) => (
        <Arriving key={incident.key}>
          <OperationRow
            failed={incident.tone === "failed"}
            label={`${incident.hostname}: ${incident.phases.join(", ")}`}
            mark={INCIDENT_MARK[incident.tone]}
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
          <JobsBand
            jobs={background}
            onToggle={backgroundOpens ? () => toggle("background") : null}
            open={backgroundShown}
          />
        </Arriving>
      ) : null}
    </ul>
  );
}

/** The background tasks' band, and their rows when it is open. */
function JobsBand({
  jobs,
  onToggle,
  open,
}: {
  readonly jobs: NonNullable<NonNullable<Parameters<typeof dockDraws>[0]>["background"]>;
  readonly onToggle: (() => void) | null;
  readonly open: boolean;
}) {
  return (
    <>
      <Band line={backgroundBand(jobs)} onToggle={onToggle} open={open} />
      {open ? (
        <InstrumentDetail>
          <ul className="grid gap-px">
            {jobs.tasks.map((task) => (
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
    </>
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
}: {
  readonly incidents: ReadonlyArray<IncidentModel>;
  readonly dock: DockModel | null;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly onOpenAgents: () => void;
}) {
  const { panelRef, settle } = usePanelRoom();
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
 * The conversation's tray after a turn: the helpers still at work, on the same line as while it
 * ran, and the jobs of a helper that already ended (`afterWorkDraws`). The Mate's own jobs stand on the run that sent them, and the Mate's face in the app bar and
 * the menu, with the composer's Stop, say it still works: the tray says neither again.
 */
export function ConversationAfterWork({
  speaker,
  dock,
  threadRef,
  onOpenAgents,
}: {
  readonly speaker: ConversationSpeaker;
  readonly dock: DockModel | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly onOpenAgents: () => void;
}) {
  const helpers = dock?.helpers ?? null;
  // A helper that ended leaves its jobs running: they are its work still, and stand here too.
  const jobs = dock?.background ?? null;
  return helpers === null && jobs === null ? null : (
    <HelpersTray speaker={speaker}>
      {helpers === null ? null : (
        <HelpersLine line={helpers} onOpenAgents={onOpenAgents} threadRef={threadRef} />
      )}
      {jobs === null ? null : <JobsBand jobs={jobs} onToggle={null} open={false} />}
    </HelpersTray>
  );
}

function HelpersTray({
  speaker,
  children,
}: {
  readonly speaker: ConversationSpeaker;
  readonly children: ReactNode;
}) {
  // As what runs comes and goes, its height eases (`useEasedRoom`).
  const roomRef = useEasedRoom<HTMLElement>(true);
  // Its entrance plays once: the list puts a row back in the page as it moves it, which would
  // play the fade again each time and leave the card half drawn while its work runs on.
  const [entered, setEntered] = useState(false);
  return (
    <section
      ref={roomRef}
      aria-label={`${speaker.name}'s subagents at work`}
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
      {/* Its line's ground reaches past the tray's text edges, its mark and words on them. */}
      <div className="-mx-1.5">{children}</div>
    </section>
  );
}
