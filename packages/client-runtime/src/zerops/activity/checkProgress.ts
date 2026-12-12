/**
 * A Draft's stage check as its Mate relays it: zcp checks a Draft that changes how its stage
 * builds part by part (build, deploy, health), writes each part's phase and state into its status
 * file, and the Mate's server relays every change as the progress of the describe-change call
 * that started it (`apps/server/src/zerops/ZeropsCheckRelay.ts`, `payload.zeropsStandUp.check`),
 * live while the check runs and gone when it ends.
 *
 * Pure: the relayed value in, the check out.
 */

export type StageCheckPhase = "build" | "deploy" | "health";

export interface StageCheckPart {
  readonly hostname: string;
  readonly phase: StageCheckPhase;
  readonly state: "pending" | "running" | "passed" | "failed";
  /** When it reached this phase's state; empty when not said. */
  readonly at: string;
}

export interface StageCheck {
  /** The Draft it checks. */
  readonly number: number;
  readonly head: string;
  /** When it began: its clock runs from there. */
  readonly startedAt: string;
  readonly parts: ReadonlyArray<StageCheckPart>;
}

const PHASES: ReadonlyArray<StageCheckPhase> = ["build", "deploy", "health"];
const STATES: ReadonlyArray<StageCheckPart["state"]> = ["pending", "running", "passed", "failed"];

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * A call's relayed progress as a running stage check; `undefined` when it is none (a stand-up's)
 * or names no Draft.
 */
export function readStageCheck(progress: unknown): StageCheck | undefined {
  const check = record(record(progress)?.["check"]);
  const number = check?.["number"];
  if (check === undefined || typeof number !== "number" || check["state"] !== "running") {
    return undefined;
  }
  const parts = Array.isArray(check["parts"]) ? check["parts"] : [];
  return {
    number,
    head: text(check["head"]),
    startedAt: text(check["startedAt"]),
    parts: parts.flatMap((value): StageCheckPart[] => {
      const part = record(value);
      const phase = PHASES.find((candidate) => candidate === part?.["phase"]);
      const state = STATES.find((candidate) => candidate === part?.["state"]);
      const hostname = text(part?.["hostname"]);
      if (phase === undefined || state === undefined || hostname === "") return [];
      return [{ hostname, phase, state, at: text(part?.["at"]) }];
    }),
  };
}
