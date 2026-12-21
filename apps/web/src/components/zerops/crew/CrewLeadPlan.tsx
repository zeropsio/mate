/**
 * The lead's plan (PRD §4.6, §5.4) — one block, in the lead's row in the
 * Crew tab and above the composer in the lead's chat: the lead's words (in
 * the row; its chat has them already), a piece's row per task — what it is,
 * whose, what it waits for — then what Accept lets the crew do, said before
 * the button, and *Accept* and *Drop the plan*. A line's × leaves that task
 * out. To change the plan, you tell the lead.
 *
 * Accept's commands for the run the crew is in are `crewPlanStart`'s: a
 * paused run goes on first, and the first run asks how it works in the dialog.
 * Its presses are the crew's one act (`useCrewAct`), as the task's card's are:
 * Accept says Accepting… until the crew's record shows the plan taken. A
 * viewer who may not run what a press reaches (D6, `crewPlanLocks`) reads the
 * plan without it.
 */
import { crewRunPhase } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  CREW_PLAN_LINES,
  CREW_PLAN_VERBS,
  crewPlanStartLine,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewAccess } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import type { CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type { CrewRunOptions, CrewSnapshot, EnvironmentId } from "@t3tools/contracts";
import { XIcon } from "lucide-react";
import { useState } from "react";

import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { type CrewAct, crewCommandKey, type CrewPressing, useCrewAct } from "~/zerops/crew/crewAct";
import { useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useZeropsMate } from "~/zerops/useZeropsMates";

import { Failure } from "../../ui/failure";
import { Button } from "../../ui/button";
import { Spinner } from "../../ui/spinner";
import { Card } from "../../ui/card";
import { MateFace } from "../primitives";
import {
  crewPlanCard,
  crewPlanCommand,
  crewPlanLocks,
  crewPlanStart,
  type CrewPlanCard,
} from "./CrewLeadPlan.logic";
import { useCrewMeter, type CrewMeterRead } from "~/zerops/crew/useCrewMeter";

import { CrewPress, CrewTextButton, CrewTip } from "./CrewParts";
import { CrewRunDialog, type CrewRunDialogAsk } from "./CrewRunDialog";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";

/** A press under way: its working word, past a second with the wait cue. */
type CrewPlanWorking = Pick<CrewPressing, "word" | "cue">;

/** The plan's presses; each `null` where the viewer may not press it (D6). */
interface CrewPlanPresses {
  readonly start: (() => void) | null;
  /** Accept under way (`useCrewAct`); `null` while it is not. */
  readonly starting: CrewPlanWorking | null;
  /** Drop the plan under way. */
  readonly dropping: CrewPlanWorking | null;
  readonly change: (() => void) | null;
  readonly drop: (() => void) | null;
  /** A line's ×, where that line's drop is the viewer's. */
  readonly leaveOut: (taskId: string) => (() => void) | null;
}

/**
 * What the plan's presses do, for the crew as it stands: Accept presses
 * `crewPlanStart`'s commands, its accept last, or opens the run dialog first
 * with the plan's accept to follow; Change opens the dialog on how a new run
 * works; Drop the plan and a line's × drop what they name.
 */
function crewPlanPresses(input: {
  readonly snapshot: CrewSnapshot;
  readonly plan: CrewPlanCard;
  /** The crew's one press (`useCrewAct`) and the press under way. */
  readonly act: Pick<CrewAct, "press" | "pressing">;
  readonly openRunDialog: (ask: CrewRunDialogAsk) => void;
  readonly access: Pick<CrewAccess, "command" | "crew">;
}): CrewPlanPresses {
  const { snapshot, plan, openRunDialog } = input;
  const { press, pressing } = input.act;
  const taskIds = plan.rows.map((row) => row.taskId);
  const run = snapshot.run;
  const accept = crewPlanCommand("planAccept", taskIds);
  const phase = run === null ? null : crewRunPhase(run);
  const running = phase === "running" || phase === "finishing";
  const locks = crewPlanLocks(run, taskIds, input.access);
  const discard = crewPlanCommand("planDiscard", taskIds);
  const workingOf = (command: typeof accept): CrewPlanWorking | null =>
    pressing === null || command === null || pressing.key !== crewCommandKey(command)
      ? null
      : pressing;
  return {
    starting: workingOf(accept),
    dropping: workingOf(discard),
    start:
      locks.start !== null
        ? null
        : () => {
            const start = crewPlanStart(run, taskIds);
            if (start === null) return;
            if (start.kind === "dialog") {
              const after = start.after;
              // The run dialog's start and the plan's Accept, pressed as one job of the Mate's.
              openRunDialog({ after: null, press: (begun) => press(after, [begun]) });
              return;
            }
            const before = start.commands.slice(0, -1);
            const last = start.commands.at(-1);
            if (last !== undefined) press(last, before);
          },
    // How a run works is chosen as it starts: a run on, paused or not, is not started again.
    change:
      running || phase === "paused" || phase === "limit" || accept === null || locks.change !== null
        ? null
        : () => openRunDialog({ after: null, press: (begun) => press(accept, [begun]) }),
    drop:
      locks.drop !== null
        ? null
        : () => {
            if (discard !== null) press(discard);
          },
    leaveOut: (taskId) =>
      locks.leaveOut(taskId) !== null
        ? null
        : () => {
            const command = crewPlanCommand("planDiscard", [taskId]);
            if (command !== null) press(command);
          },
  };
}

/** The plan as it is drawn, in the lead's row and in its chat. */
function CrewLeadPlanBlock({
  plan,
  words,
  limits,
  cost,
  presses,
  busy,
  error,
}: {
  readonly plan: CrewPlanCard;
  /** Whether the run costs money or a plan's usage, and that plan (`useCrewMeter`). */
  readonly cost: CrewMeterRead;
  /** The lead's own words about it; `null` in its chat, which has them already. */
  readonly words: string | null;
  /** The limits Accept lets the crew work within: the run's, or the last run's; `null` before a first. */
  readonly limits: CrewRunOptions | null;
  readonly presses: CrewPlanPresses;
  readonly busy: boolean;
  readonly error: string | null;
}) {
  // A press under way says its working word, past a second with the wait cue.
  const working = (under: CrewPlanWorking | null, label: string) =>
    under === null ? (
      label
    ) : (
      <>
        {under.cue ? <Spinner size="xs" /> : null}
        {under.word}
      </>
    );
  return (
    <div className="flex flex-col" data-crew-plan>
      {words === null ? null : <p className="text-line leading-4.5 text-foreground">{words}</p>}
      {/* The lead's plan: a piece's row per task, as the crew's plan names pieces everywhere —
          its crewmate's face, what it is, whose, and what it waits for — in a quiet tray, over
          the row's whole-row press. */}
      <Card className="relative z-1 mt-2.5" variant="well">
        <div className="px-1.5 py-1">
          <List className="flex flex-col">
            {plan.rows.map((row) => (
              <div className="group/tray-row" key={row.taskId}>
                <Row
                  control={
                    <LeaveOut
                      busy={busy}
                      onPress={presses.leaveOut(row.taskId)}
                      title={row.title}
                    />
                  }
                  lead={
                    row.owner.tint === null ? undefined : (
                      <MateFace size={16} state="idle" tint={row.owner.tint} />
                    )
                  }
                  line={row.after ?? undefined}
                  // At a phone's width the face says whose, and the piece keeps the room.
                  meta={<span className="@max-md:hidden">{row.owner.name}</span>}
                  size="xs"
                  title={row.title}
                />
              </div>
            ))}
          </List>
        </div>
      </Card>
      {/* What Accept lets the crew do is said before it, and only where it is offered. */}
      {presses.start === null ? null : (
        <p className="mt-2.5 text-line leading-4.5 text-muted-foreground">
          {crewPlanStartLine(limits, cost.meter, cost.plan)}
          {presses.change === null ? null : (
            <>
              {" "}
              <CrewTextButton
                label={CREW_PLAN_VERBS.change}
                line={CREW_PLAN_LINES.change}
                onPress={presses.change}
              />
            </>
          )}
        </p>
      )}
      {presses.start === null && presses.drop === null ? null : (
        <div className="mt-2.5 flex items-center gap-1">
          {presses.start === null ? null : (
            <CrewPress
              disabled={busy}
              label={working(presses.starting, CREW_PLAN_VERBS.accept)}
              onPress={presses.start}
            />
          )}
          {presses.drop === null ? null : (
            <CrewPress
              disabled={busy}
              label={working(presses.dropping, CREW_PLAN_VERBS.drop)}
              line={CREW_PLAN_LINES.drop}
              onPress={presses.drop}
              variant={presses.start === null ? "primary" : "secondary"}
            />
          )}
        </div>
      )}
      {error === null ? null : (
        <Failure className="mt-1.5" cause={error} role="alert" size="line" />
      )}
    </div>
  );
}

/** A line's ×; nothing where the viewer may not drop the line. */
function LeaveOut({
  title,
  busy,
  onPress,
}: {
  readonly title: string;
  readonly busy: boolean;
  readonly onPress: (() => void) | null;
}) {
  if (onPress === null) return null;
  return (
    // Shown under the pointer and for the keyboard once it reaches the line.
    <span className="flex opacity-0 transition-opacity duration-150 ease-out-strong group-hover/tray-row:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
      <CrewTip tip={CREW_PLAN_VERBS.leaveOut}>
        <Button
          aria-label={`${CREW_PLAN_VERBS.leaveOut}: ${title}`}
          disabled={busy}
          onClick={onPress}
          size="icon-2xs"
          variant="ghost-muted"
        >
          <XIcon aria-hidden="true" />
        </Button>
      </CrewTip>
    </span>
  );
}

/**
 * The lead's plan in its chat, above its composer; nothing while the lead proposes nothing. Of the
 * crew that conversation is of (`crewId`): a Mate's crews each have a lead and a plan of their own.
 */
export function CrewLeadPlan({
  environmentId,
  crewId,
}: {
  readonly environmentId: EnvironmentId;
  readonly crewId: string;
}) {
  const { snapshot, view, current } = useCrew(environmentId, crewId);
  const access = useCrewAccess(environmentId, snapshot);
  const commands = useCrewCommand(environmentId, undefined, crewId);
  const mate = useZeropsMate(environmentId);
  const mateName = mate.kind === "mate" ? mate.mate.name : "the Mate";
  // The crew's one press, every surface of the crew drawing it: the task's card does too.
  const crewAct = useCrewAct(`${environmentId}:${snapshot?.crewId ?? crewId}`, snapshot, commands);
  const [runDialog, setRunDialog] = useState<CrewRunDialogAsk | null>(null);
  const cost = useCrewMeter(environmentId, snapshot);
  if (snapshot === null || view === null) return null;
  const plan = crewPlanCard(snapshot, view as CrewView);
  if (plan === null) return null;
  const presses = crewPlanPresses({
    snapshot,
    plan,
    act: crewAct,
    openRunDialog: setRunDialog,
    access,
  });
  return (
    <div data-crew-lead-plan>
      <CrewLeadPlanBlock
        busy={!current || crewAct.pressing !== null || access.reading}
        cost={cost}
        error={crewAct.refused}
        limits={snapshot.run?.options ?? null}
        plan={plan}
        presses={presses}
        words={null}
      />
      <CrewRunDialog
        ask={runDialog}
        current={current}
        environmentId={environmentId}
        hasLead={view.lead != null}
        mateName={mateName}
        onClose={() => setRunDialog(null)}
        snapshot={snapshot}
      />
    </div>
  );
}
