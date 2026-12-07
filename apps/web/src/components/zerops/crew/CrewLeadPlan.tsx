/**
 * The lead's plan (PRD §4.6, §5.4) — one block, in the lead's row in the
 * Crew tab and above the composer in the lead's chat: the lead's words (in
 * the row; its chat has them already), a piece's row per task — what it is,
 * whose, what it waits for — then what Accept lets the crew do, said before
 * the button, and *Accept* and *Drop the plan*. A line's × leaves that task
 * out. To change the plan, you tell the lead (`CREW_COMPOSER_PLAN_PLACEHOLDER`).
 *
 * Accept's commands for the run the crew is in are `crewPlanStart`'s: a
 * paused run goes on first, and the first run asks its limits in the dialog.
 * A viewer who may not run what a press reaches (D6, `crewPlanLocks`) reads
 * the plan without it.
 */
import { crewRunPhase } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  CREW_PLAN_LINES,
  CREW_PLAN_VERBS,
  crewPlanStartLine,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewAccess } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import type { CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type {
  CrewCommand,
  CrewCommandResult,
  CrewRunOptions,
  CrewSnapshot,
  EnvironmentId,
} from "@t3tools/contracts";
import { XIcon } from "lucide-react";
import { useState } from "react";

import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useZeropsMate } from "~/zerops/useZeropsMates";

import { Failure } from "../../ui/failure";
import { Button } from "../../ui/button";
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
import { CREW_ORIGIN } from "./CrewRows.logic";
import { CrewRunDialog, type CrewRunDialogAsk } from "./CrewRunDialog";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";

/** The plan's presses; each `null` where the viewer may not press it (D6). */
interface CrewPlanPresses {
  readonly start: (() => void) | null;
  readonly change: (() => void) | null;
  readonly drop: (() => void) | null;
  /** A line's ×, where that line's drop is the viewer's. */
  readonly leaveOut: (taskId: string) => (() => void) | null;
}

/**
 * What the plan's presses do, for the crew as it stands: Accept sends
 * `crewPlanStart`'s commands one after another, or opens the run dialog
 * first with the plan's accept to follow; Change opens the dialog on the
 * limits; Drop the plan and a line's × drop what they name.
 */
export function crewPlanPresses(input: {
  readonly snapshot: CrewSnapshot;
  readonly plan: CrewPlanCard;
  readonly send: (command: CrewCommand, origin: string) => Promise<CrewCommandResult | null>;
  readonly openRunDialog: (ask: CrewRunDialogAsk) => void;
  readonly access: Pick<CrewAccess, "command" | "crew">;
}): CrewPlanPresses {
  const { snapshot, plan, send, openRunDialog } = input;
  const taskIds = plan.rows.map((row) => row.taskId);
  const run = snapshot.run;
  const accept = crewPlanCommand("planAccept", taskIds);
  const phase = run === null ? null : crewRunPhase(run);
  const running = phase === "running" || phase === "finishing";
  const locks = crewPlanLocks(run, taskIds, input.access);
  return {
    start:
      locks.start !== null
        ? null
        : () => {
            const start = crewPlanStart(run, taskIds);
            if (start === null) return;
            if (start.kind === "dialog") {
              openRunDialog({ mode: start.dialog, after: start.after });
              return;
            }
            void (async () => {
              for (const command of start.commands) {
                if ((await send(command, CREW_ORIGIN.plan)) === null) return;
              }
            })();
          },
    change:
      running || accept === null || locks.change !== null
        ? null
        : () =>
            openRunDialog({
              mode: phase === "paused" || phase === "limit" ? "resume" : "start",
              after: accept,
            }),
    drop:
      locks.drop !== null
        ? null
        : () => {
            const command = crewPlanCommand("planDiscard", taskIds);
            if (command !== null) void send(command, CREW_ORIGIN.plan);
          },
    leaveOut: (taskId) =>
      locks.leaveOut(taskId) !== null
        ? null
        : () => {
            const command = crewPlanCommand("planDiscard", [taskId]);
            if (command !== null) void send(command, CREW_ORIGIN.plan);
          },
  };
}

/** The plan as it is drawn, in the lead's row and in its chat. */
export function CrewLeadPlanBlock({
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
            <CrewPress disabled={busy} label={CREW_PLAN_VERBS.accept} onPress={presses.start} />
          )}
          {presses.drop === null ? null : (
            <CrewPress
              disabled={busy}
              label={CREW_PLAN_VERBS.drop}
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
  const [runDialog, setRunDialog] = useState<CrewRunDialogAsk | null>(null);
  const cost = useCrewMeter(environmentId, snapshot);
  if (snapshot === null || view === null) return null;
  const plan = crewPlanCard(snapshot, view as CrewView);
  if (plan === null) return null;
  const presses = crewPlanPresses({
    snapshot,
    plan,
    send: commands.send,
    openRunDialog: setRunDialog,
    access,
  });
  return (
    <div data-crew-lead-plan>
      <CrewLeadPlanBlock
        busy={!current || commands.pending || access.reading}
        cost={cost}
        error={commands.errorAt(CREW_ORIGIN.plan)}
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
        mateName={mate.kind === "mate" ? mate.mate.name : "the Mate"}
        onClose={() => setRunDialog(null)}
        onDone={(after) => {
          if (after !== null) void commands.send(after, CREW_ORIGIN.plan);
        }}
        snapshot={snapshot}
      />
    </div>
  );
}
