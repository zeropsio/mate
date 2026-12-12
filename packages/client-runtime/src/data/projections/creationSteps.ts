/**
 * Where a creation's steps stand — its application in HQ, its first Mate's birth there — read off
 * the operations each step was recorded under. A projection cannot list operations, so a creation
 * names each step's request id from its own id (`creationStepId`): `c1:app`, `c1:birth`, and a
 * step the person tried again `c1:birth#2`, the newest attempt the one read. What a step made —
 * the application, the birth — is its owner's answer; a step stopped says why in its owner's
 * words.
 *
 * @module data/projections/creationSteps
 */
import { operationResult, type OperationRecord } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { operationEnd, operationStop } from "./operationEnd.ts";

export type CreationStep = "app" | "birth";

export type CreationStepRead =
  | { readonly state: "not-sent"; readonly attempt: 0 }
  | { readonly state: "running" | "done"; readonly attempt: number }
  | {
      readonly state: "stopped";
      readonly attempt: number;
      /** Its owner's words; `null` where only the step can say it lost sight of it. */
      readonly reason: string | null;
      /** It may have landed: tried again, it could be made twice. */
      readonly uncertain: boolean;
      /** HQ's own code for a refusal, where it named one. */
      readonly code?: string;
    };

export interface CreationRead {
  readonly steps: Readonly<Record<CreationStep, CreationStepRead>>;
  /** The application HQ made for it, once HQ answered. */
  readonly appId: string | null;
  /** Its first Mate's birth intent HQ recorded, once HQ answered. */
  readonly birthId: string | null;
}

/** The request id a creation's step is recorded under: its first attempt, then `#2`, `#3`… */
export function creationStepId(creationId: string, step: CreationStep, attempt: number): string {
  return attempt <= FIRST_ATTEMPT ? `${creationId}:${step}` : `${creationId}:${step}#${attempt}`;
}

/** The newest attempt recorded of a step, and its record: none where none was. */
function newestAttempt(
  read: ProjectionReads,
  creationId: string,
  step: CreationStep,
): { readonly attempt: number; readonly record: OperationRecord } | null {
  let newest: { readonly attempt: number; readonly record: OperationRecord } | null = null;
  for (let attempt = 1; ; attempt += 1) {
    const record = read.operation(creationStepId(creationId, step, attempt));
    if (record === undefined) return newest;
    newest = { attempt, record };
  }
}

const STEPS: ReadonlyArray<CreationStep> = ["app", "birth"];
const FIRST_ATTEMPT = 1;

export const creationSteps: Projection<
  { readonly orgId: string; readonly creationId: string },
  CreationRead
> = {
  name: "creationSteps",
  keyOf: ({ orgId, creationId }) => `${orgId}/${creationId}`,
  equals: sameValue,
  derive: (read, { orgId, creationId }) => {
    const records = {} as Record<CreationStep, OperationRecord | undefined>;
    const steps = {} as Record<CreationStep, CreationStepRead>;
    for (const step of STEPS) {
      const newest = newestAttempt(read, creationId, step);
      if (newest === null) {
        steps[step] = { state: "not-sent", attempt: 0 };
        continue;
      }
      const { attempt, record } = newest;
      records[step] = record;
      const end = read.derived(operationEnd, { requestId: record.requestId, orgId });
      const stop = end === null ? undefined : operationStop(end, record);
      steps[step] =
        stop === undefined
          ? { state: "running", attempt }
          : stop === null
            ? { state: "done", attempt }
            : { state: "stopped", attempt, ...stop };
    }
    const created = operationResult(records.birth, "create-birth");
    return {
      steps,
      appId: created?.appId ?? null,
      birthId: created?.birthId ?? null,
    };
  },
};

/** Each creation a tab holds, read as `creationSteps` reads one, in the order given. */
export const creationsSteps: Projection<
  ReadonlyArray<{ readonly orgId: string; readonly creationId: string }>,
  ReadonlyArray<CreationRead>
> = {
  name: "creationsSteps",
  keyOf: (creations) =>
    creations.map(({ orgId, creationId }) => `${orgId}/${creationId}`).join(","),
  equals: sameValue,
  derive: (read, creations) => creations.map((creation) => read.derived(creationSteps, creation)),
};
