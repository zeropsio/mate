import type { EngineCardWait } from "@t3tools/client-runtime/data";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import type { WorkStep } from "~/zerops/runSteps/steps";
import type { ChatMessage } from "../../types";

/** What a run whose turns are over still waits on, where its engine says: helpers, commands. */
export type AfterWait = EngineCardWait;

/**
 * What an engine run does before it starts: HQ admits it for whoever sent it (`admitted`, the run's
 * `run.prepare`), then it opens the agent's session and hands it the message (`sending`).
 */
export type EngineStart = "admission" | "session";

/** What the Mate's hands are on right now, beside its face while it works. */
export type TurnHeaderActivity =
  /**
   * The thought it is thinking, as far as it got — keyed as the record will
   * key it once it ends, so its bubble stays the same bubble — or none yet
   * between two steps.
   */
  | {
      readonly kind: "thinking";
      readonly key: string | null;
      readonly messages: ReadonlyArray<ChatMessage>;
    }
  /**
   * It writes: its words as they come, the working row's until the run ends
   * (D4) — keyed as the record will key the note they become.
   */
  | {
      readonly kind: "writing";
      readonly note?: { readonly key: string; readonly message: ChatMessage };
    }
  /**
   * Its turns are over and the helpers it launched work on: the run waits on them (run 11) — on
   * what an engine card says it waits on, its helpers or the commands it sent to the background.
   */
  | { readonly kind: "after"; readonly on?: AfterWait }
  /** Its run is not started yet: what its engine does first (`EngineStart`). */
  | { readonly kind: "starting"; readonly on: EngineStart }
  /** The Mate is out of reach (a restart, a lost link): what its notice says, never live work. */
  | { readonly kind: "away"; readonly words: string }
  /** A usage limit cut the run and it waits for the reset: its last line (`key`) holds its slot. */
  | { readonly kind: "paused"; readonly key: string | null }
  /**
   * It asked the person something — a question, an approval — and waits; a
   * question it asked in its own words is the record's item `key` too.
   */
  | {
      readonly kind: "waiting";
      readonly on: "answer" | "approval";
      readonly key?: string;
      /** An approval: what it asks to run — the controls are the composer's. */
      readonly asked?: ReadonlyArray<LiveCall>;
    }
  /**
   * The calls it is making, the newest as the step or the platform operation
   * it is, and any others of its batch, oldest first.
   */
  | {
      readonly kind: "step";
      readonly step: WorkStep;
      readonly others?: ReadonlyArray<LiveCall>;
    }
  | {
      readonly kind: "operation";
      readonly operation: ZeropsOperation;
      readonly others?: ReadonlyArray<LiveCall>;
    };

/** One call the Mate waits on: a step of its own, or a platform operation. */
export type LiveCall =
  | { readonly kind: "step"; readonly step: WorkStep }
  | { readonly kind: "operation"; readonly operation: ZeropsOperation };

/** The calls a running activity carries, oldest first; none for one that is no call. */
export function liveCallsOf(now: TurnHeaderActivity | null): ReadonlyArray<LiveCall> {
  if (now === null) return [];
  if (now.kind === "step") return [...(now.others ?? []), { kind: "step", step: now.step }];
  if (now.kind === "operation") {
    return [...(now.others ?? []), { kind: "operation", operation: now.operation }];
  }
  return [];
}
