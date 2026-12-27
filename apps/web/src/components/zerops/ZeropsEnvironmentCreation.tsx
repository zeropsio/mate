/**
 * A stage's or a production's setup as HQ runs it: its application's `environment` operation, or
 * the `deploy_key` operation that finishes an attached one, as
 * navigation shows it on every device (`hqOperationOf`) — how far it got, where it stopped and in
 * whose words, and while it waits for its maker, their Continue, or an Owner's or an Admin's
 * End where HQ offers it, its maker being unable to continue it. Nothing of it runs in this
 * tab: a closed tab changes nothing, and another device shows the same card.
 */
import {
  operationFailureDetails,
  operationFailureWords,
  type HqOperationStanding,
} from "@t3tools/client-runtime/data";
import type { ReactNode } from "react";

import { Button } from "../ui/button";
import { Progress } from "../ui/progress";
import { ZeropsOperationEnd } from "./ZeropsOperationEnd";
import type { OperationPresses } from "~/zerops/useOperationPresses";
import { ZeropsUnplacedProject } from "./ZeropsUnplacedProject";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";

/** The steps an `environment` operation goes through, as a person names them. */
const STEPS = [
  "Creating the project",
  "Giving people access",
  "Setting up its deploy key",
  "Adding its services",
] as const;

/** Each phase HQ records (`mate-hq` _Environments are operations_), by the step it is on. */
const PHASE_STEP: Readonly<Record<string, number>> = {
  accepted: 0,
  project_requested: 0,
  project_created: 0,
  project_ready: 1,
  grants_requested: 1,
  key_requested: 2,
  key_kept: 2,
  retire_requested: 2,
  services_requested: 3,
};

/**
 * The step an operation at `phase` is on, by its words; the first for a phase this build does not
 * know, so a newer HQ never takes the card away.
 */
export function environmentSetupStep(phase: string): string {
  return STEPS[PHASE_STEP[phase] ?? 0]!;
}

/** A deploy key's setup: its one step. */
const KEY_STEPS = ["Setting up its deploy key"] as const;

/** A first import as measured end to end (about two minutes): what the row promises. */
const ENVIRONMENT_CREATION_ESTIMATE_MS = 2 * 60_000;

export function ZeropsEnvironmentCreation({
  name,
  kind,
  standing,
  phase,
  startedAtMs,
  nowMs,
  waitingFor,
  onContinue,
  onEnd,
  waiting,
  onStartAgain,
  onDismiss,
}: {
  /** What is being set up, e.g. "Fernwood CRM - production", or its application where unknown. */
  readonly name: string;
  /** The operation's kind: `environment`, or `deploy_key` for a key alone. */
  readonly kind: string;
  /** How HQ's `environment` operation on the application stands (`hqOperationOf`). */
  readonly standing: Exclude<HqOperationStanding, { readonly kind: "none" }>;
  /** The phase HQ recorded last. */
  readonly phase: string;
  /** When HQ accepted it, wall ms. */
  readonly startedAtMs: number | null;
  /** The clock, so the running step's duration ticks; the caller owns the timer. */
  readonly nowMs: number;
  /** Whom a stopped setup waits for, by name (`waiting`). */
  readonly waitingFor?: ReactNode;
  /** Gives HQ the person's fresh sign-in: their own setup only. */
  readonly onContinue?: (() => void) | undefined;
  /** Ends it at HQ; given only where HQ offers its end (`endOperationIntent`). */
  readonly onEnd?: (() => void) | undefined;
  /** That Continue and End as they stand (`useOperationPresses`): working words and hold. */
  readonly waiting?: Pick<OperationPresses, "continue" | "end"> | undefined;
  /** Opens the form again, for a setup that failed. */
  readonly onStartAgain?: (() => void) | undefined;
  readonly onDismiss: () => void;
}) {
  const keyOnly = kind === "deploy_key";
  const at = keyOnly ? 0 : (PHASE_STEP[phase] ?? 0);
  return (
    <Card
      data-zerops-creation-outcome={standing.kind}
      data-zerops-surface="environment-creation"
      render={<section />}
      size="md"
    >
      <h2 className="text-body font-semibold text-foreground">
        {standing.kind === "failed"
          ? `${name} didn’t come up`
          : standing.kind === "waiting"
            ? `Setting up ${name} stopped`
            : `Setting up ${name}`}
      </h2>
      <Progress
        at={at}
        endedAtMs={null}
        estimateMs={ENVIRONMENT_CREATION_ESTIMATE_MS}
        label={`Setting up ${name}`}
        nowMs={nowMs}
        startedAtMs={startedAtMs}
        steps={keyOnly ? KEY_STEPS : STEPS}
        view={
          standing.kind === "failed"
            ? {
                state: "failed",
                cause: operationFailureWords(standing.failure, "environment"),
                details: operationFailureDetails(standing.failure),
              }
            : standing.kind === "waiting"
              ? { state: "waiting" }
              : undefined
        }
      />
      {standing.kind === "failed" && standing.unplacedProjectId !== undefined ? (
        <ZeropsUnplacedProject projectId={standing.unplacedProjectId} />
      ) : null}
      {standing.kind === "waiting" ? (
        <Text render={<p />} variant="note">
          {standing.yours ? standing.line : waitingFor}
        </Text>
      ) : null}
      <div className="flex justify-end gap-2">
        {standing.kind === "waiting" && onContinue !== undefined ? (
          <Button
            aria-busy={waiting?.continue?.busy === true || undefined}
            disabled={waiting?.continue?.held === true}
            onClick={onContinue}
            size="sm"
          >
            {waiting?.continue?.word ?? standing.press}
          </Button>
        ) : null}
        {onEnd === undefined ? null : (
          <ZeropsOperationEnd
            busy={waiting?.end?.busy}
            disabled={waiting?.end?.held}
            kind={kind}
            name={name}
            onEnd={onEnd}
          />
        )}
        {standing.kind === "failed" && onStartAgain !== undefined ? (
          <Button onClick={onStartAgain} size="sm">
            Start again
          </Button>
        ) : null}
        {standing.kind === "failed" ? (
          <Button onClick={onDismiss} size="sm" variant="secondary">
            Dismiss
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
