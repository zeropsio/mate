/**
 * The Crew tab's column, as the "Mate Crew Tab" board draws it: the goal and
 * how the crew works (`CrewHead`), the composer that gives it something to do
 * (`CrewTellComposer`), a row per crewmate (`CrewRows`), and the work that went
 * into the Mate's code (`CrewInFensCode`). `CrewSectionEmpty` is a Mate with no
 * crew yet: the Mate, three seats waiting, and *Set up a crew*.
 *
 * Presentational: every press is a callback, so the host (`CrewSectionHost`)
 * owns the commands, the views and the dialogs.
 *
 * A viewer who may not run the crew's logins (`crewAccess`, D6) reads the
 * column and is offered nothing that runs or changes it but *Stop*, which is
 * every member's: in the composer's place, why and the one way out, in the
 * composer's own height.
 */
import { useNowMs } from "~/zerops/useNowMs";
import type {
  CrewAccess,
  CrewLock,
  CrewLoginLock,
} from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  CREW_LOCK_ACTION,
  CREW_SET_UP_LINE,
  CREW_SET_UP_WORD,
  CREW_SETUP_CONTINUE_WORD,
  crewDraftKeptLine,
  crewGiveCrewLine,
  crewGiveCrewTitle,
  crewLockWords,
  crewNamingTheMate,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type {
  CrewCommand,
  CrewCommandResult,
  CrewSnapshot,
  CrewTaskPage,
  CrewTaskPageInput,
  EnvironmentId,
  ThreadId,
} from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { mateMarkStateForThreadStatus } from "@t3tools/shared/threadStatus";
import { LockIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import type { CrewDraftLine } from "../../ask/crewAsk.logic";
import type { CrewRunTask } from "~/zerops/crew/useCrewRunTask";
import { EmptyState } from "../../ui/empty";
import { Failure } from "../../ui/failure";
import { MateFace } from "../primitives";
import { CrewHead, type CrewHeadMenuItem } from "./CrewHead";
import {
  crewModeLine,
  crewModePressLock,
  crewWhereLine,
  type CrewModePressKind,
} from "./CrewHead.logic";
import { CrewInFensCode } from "./CrewInFensCode";
import type { CrewmateMenuItemId } from "./CrewmateMenu.logic";
import { CrewPress } from "./CrewParts";
import { crewRunCount } from "../../ask/crewRunCard.logic";
import { CrewRows } from "./CrewRows";
import { CREW_ORIGIN } from "./CrewRows.logic";
import type { CrewMeterRead } from "~/zerops/crew/useCrewMeter";
import { CrewTellComposer, CrewTellLocked } from "./CrewTellComposer";
import { CrewWaiting } from "./CrewWaiting";

export function CrewSectionEmpty({
  mate,
  lock,
  error,
  draft = false,
  onSetUp,
  onSignIn,
}: {
  readonly mate: { readonly name: string; readonly tint: MateTintId; readonly shape?: MateShapeId };
  /** A setup draft is kept: the press continues it, and says so. */
  readonly draft?: boolean;
  readonly error: string | null;
  /** Setting a crew up is not this viewer's: why, and the one way out, in the press's place. */
  readonly lock: CrewLock | null;
  readonly onSetUp: () => void;
  readonly onSignIn: (lock: CrewLoginLock) => void;
}) {
  return (
    // The state hangs 196 px from the panel's top, 48 px in from its sides.
    <div className="px-2 pt-39" data-crew-section="none">
      <EmptyState
        action={
          <>
            {error === null ? null : <Failure cause={error} role="alert" size="line" />}
            {lock === null ? (
              <>
                {draft ? (
                  <p className="text-line leading-4.5 text-muted-foreground" data-crew-draft-kept>
                    {crewDraftKeptLine(mate.name)}
                  </p>
                ) : null}
                <CrewPress
                  label={draft ? CREW_SETUP_CONTINUE_WORD : CREW_SET_UP_WORD}
                  line={draft ? null : CREW_SET_UP_LINE}
                  onPress={onSetUp}
                  size="md"
                />
              </>
            ) : (
              // Not the viewer's to set up: why, as the state's own line, and the one way out as
              // its press — none for a colleague reading along.
              <>
                <p
                  className="max-w-100 text-balance text-line leading-4.5 text-foreground/85"
                  data-crew-locked={lock.ownership}
                >
                  <LockIcon
                    aria-hidden="true"
                    className="me-1.5 inline size-3.5 -translate-y-px text-warning"
                  />
                  {crewLockWords(lock.ownership)}
                </p>
                {lock.ownership === "reads-along" ? null : (
                  <CrewPress
                    variant="secondary"
                    label={CREW_LOCK_ACTION}
                    onPress={() => onSignIn(lock)}
                    size="md"
                  />
                )}
              </>
            )}
          </>
        }
        mark={
          <span className="flex items-center gap-2.5">
            <MateFace shape={mate.shape} size={32} state="idle" tint={mate.tint} />
            <span className="flex items-center gap-1.5" aria-hidden="true">
              <CrewSeat />
              <CrewSeat />
              <CrewSeat />
            </span>
          </span>
        }
        title={crewGiveCrewTitle(mate.name)}
      >
        {crewGiveCrewLine(mate.name)}
      </EmptyState>
    </div>
  );
}

export interface CrewSectionProps {
  readonly environmentId: EnvironmentId;
  readonly snapshot: CrewSnapshot;
  readonly view: CrewView<EnvironmentThreadShell>;
  /** What the crew's run costs: money only where its logins are metered (`useCrewMeter`). */
  readonly cost: CrewMeterRead;
  /** Where the run that is on puts its work, or the next run would (`crewDraftLine`); `null`: main. */
  readonly draft: CrewDraftLine | null;
  /** The Board task the run that is on is for; `null` for none, or with no run on. */
  readonly task: CrewRunTask | null;
  readonly mateName: string;
  /** The Mate's tree, where the composer's `@` finds files; `null` while unread. */
  readonly treeCwd: string | null;
  /** A press of the tab's is on its way, or the crew is not current. */
  readonly busy: boolean;
  /** The last refusal's sentence at `origin` (`CREW_ORIGIN`), naming the Mate. */
  readonly errorAt: (origin: string) => string | null;
  readonly send: (command: CrewCommand, origin: string) => Promise<CrewCommandResult | null>;
  /** The composer's own sends, so its refusal stays under it. */
  readonly tell: {
    readonly send: (command: CrewCommand) => Promise<CrewCommandResult | null>;
    readonly pending: boolean;
    readonly error: string | null;
  };
  readonly onOpenThread: (threadId: ThreadId) => void;
  readonly onReview: (taskId: string, from: HTMLElement) => void;
  /** Hands the Mate a draft, confirmed first: `what` says why. */
  readonly onAsk: (ask: string, what: string) => void;
  readonly onShip: () => void;
  readonly onHeadMenu: (item: CrewHeadMenuItem) => void;
  readonly onModePress: (press: CrewModePressKind) => void;
  readonly onRowMenu: (handle: string, item: CrewmateMenuItemId) => void;
  /** The lead's plan, in its row. */
  readonly renderPlan: (leadWords: string | null) => ReactNode;
  /** What this viewer may run or change on the crew. */
  readonly access: CrewAccess;
  /** The chat an ask for the Mate goes to is not this viewer's to run; `null` where it is. */
  readonly askLock: CrewLock | null;
  /** A closed crew's one way out: the viewer's own sign-in. */
  readonly onSignIn: (lock: CrewLoginLock) => void;
  /** Crewmates the crew home lists that the crew doesn't have (`crewWaitingMembers`). */
  readonly waiting?: ComponentProps<typeof CrewWaiting>;
  /** A page of a crewmate's finished work past the engine's bounded board, for *In Fen's code*'s *Show all*. */
  readonly readTaskPage?: (input: CrewTaskPageInput) => Promise<CrewTaskPage>;
}

export function CrewSection(props: CrewSectionProps) {
  const { snapshot, view, access } = props;
  const run = snapshot.run;
  const { meter, plan } = props.cost;
  // The run's clock moves on the minute only while a crew turn runs.
  const nowMs = useNowMs(run?.state === "running" && run.countingFrom != null);
  const mode = crewModeLine({
    run,
    workingCount: view.workingCount,
    tasks: snapshot.board.tasks,
    pieces: crewRunCount(snapshot.board.tasks, run),
    mateName: props.mateName,
    readying: snapshot.crewmates.some(
      (mate) => mate.lane?.state === "creating" || mate.lane?.state === "setting-up",
    ),
    waitsOnYou: snapshot.attention.length > 0,
    nowMs,
    plan,
    meter,
  });
  const engineError =
    snapshot.lastError === null ? null : crewNamingTheMate(snapshot.lastError, props.mateName);
  const lead = view.lead;
  // The goal, a crewmate added and a run's start each reach the whole crew.
  const changes = access.crew === null;
  // The mode line's press by what it sends: Stop is every member's (D6), the rest the crew's.
  const press =
    mode.press !== null && crewModePressLock(mode.press.kind, run, access) === null
      ? mode.press
      : null;
  return (
    <section className="flex flex-col pb-6" data-crew-section="applied">
      <CrewHead
        crew={snapshot.crew ?? { briefTitle: "", briefExcerpt: "" }}
        task={props.task}
        where={crewWhereLine(props.draft, props.task)}
        error={props.errorAt(CREW_ORIGIN.run) ?? engineError}
        letItWork={run === null || run.state === "finished" || run.state === "stopped"}
        mode={{ ...mode, press }}
        // A crew the viewer may not run asks nothing of them: no amber dot.
        waits={changes && snapshot.attention.length > 0}
        onGoal={changes ? () => props.onHeadMenu("goal") : null}
        onMenu={changes ? props.onHeadMenu : null}
        onModePress={props.onModePress}
      />
      {access.composer === null ? (
        <CrewTellComposer
          crewmates={snapshot.crewmates.filter((mate) => mate.kind !== "lead")}
          environmentId={props.environmentId}
          error={props.tell.error}
          holding={access.reading}
          lead={
            lead === null
              ? null
              : {
                  name: lead.crewmate.displayName,
                  tint: lead.crewmate.tint,
                  face:
                    lead.status === null ? "idle" : mateMarkStateForThreadStatus(lead.status.kind),
                }
          }
          onSend={async (command) => (await props.tell.send(command)) !== null}
          pickable={(handle) => access.crewmate(handle) === null}
          planWaits={snapshot.board.tasks.some((task) => task.state === "proposed")}
          sending={props.tell.pending}
          treeCwd={props.treeCwd}
        />
      ) : (
        <CrewTellLocked
          className="mx-4 mt-4 @max-md:mt-3.5"
          lock={access.composer}
          onSignIn={props.onSignIn}
        />
      )}
      <CrewRows
        access={access}
        askLock={props.askLock}
        busy={props.busy}
        environmentId={props.environmentId}
        errorAt={props.errorAt}
        mateName={props.mateName}
        onAsk={props.onAsk}
        onCommand={props.send}
        onMenu={props.onRowMenu}
        onOpenThread={props.onOpenThread}
        onReview={props.onReview}
        renderPlan={props.renderPlan}
        snapshot={snapshot}
        view={view}
      />
      {props.waiting === undefined ? null : <CrewWaiting {...props.waiting} />}
      <CrewInFensCode
        busy={props.busy}
        crewmates={snapshot.crewmates}
        error={props.errorAt(CREW_ORIGIN.deliver)}
        mateName={props.mateName}
        notShipped={snapshot.landedNotDelivered}
        unread={snapshot.landedUnread ?? 0}
        onReview={props.onReview}
        onShip={props.askLock === null ? props.onShip : null}
        {...(props.readTaskPage === undefined ? {} : { readTaskPage: props.readTaskPage })}
        tasks={snapshot.board.tasks}
      />
    </section>
  );
}

/** A seat waiting for a crewmate: a dashed ring the size of a face. */
function CrewSeat() {
  return (
    <svg className="size-6.5 text-muted-foreground opacity-55" viewBox="0 0 26 26">
      <circle
        cx="13"
        cy="13"
        fill="none"
        r="12.25"
        stroke="currentColor"
        strokeDasharray="4.5 3"
        strokeWidth="1.5"
      />
    </svg>
  );
}
