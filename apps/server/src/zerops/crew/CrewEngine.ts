import type { SubscribeUpdateChanges } from "../../update/subscribeChanges.ts";
/**
 * CrewEngine — what the crew RPCs reach: the feed of snapshots, the crew
 * home's files, and every press as one command.
 *
 * `crewLayer` provides it in one of two forms, chosen when the layer is built
 * (ARCHITECTURE §1 gates 1–2): outside a Zerops project, or with
 * `T3CODE_ZEROPS_CREW` off, the inert form below answers `status: "off"` once
 * and refuses everything as `unavailable`; otherwise the live engine
 * (`crewLayer.ts`) runs it.
 *
 * A command, and a write to the crew home, carries its caller as a
 * `TurnPrincipal`: the person's session, so a turn the command starts inside
 * the call is admitted as them (PRD §5.2a), and a press that runs or changes
 * the crew is refused at its entry for anybody who may not run the logins it
 * reaches (`crewAccess.ts`).
 *
 * @module CrewEngine
 */
import {
  CrewCommandError,
  type CrewCommandInput,
  type CrewCommandResult,
  type CrewFiles,
  type CrewFilesPut,
  type CrewFilesSaved,
  type CrewSnapshot,
  type CrewTaskHold,
  type CrewTaskPage,
  type CrewTaskPageInput,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { UpdateIdleFacts } from "../../update/MateUpdateDrain.ts";
import type { TurnPrincipal } from "../ZeropsTurnAdmission.ts";
import { CREW_OFF_SNAPSHOT } from "./crewSnapshot.ts";
import type { CrewTakenGive } from "./engine/crewTakenGive.ts";

/** How one of the Mate's crews holds a Board task, and the take number its run was begun with. */
export interface CrewTaskHeld {
  readonly hold: CrewTaskHold;
  readonly take?: number;
}

export interface CrewEngineService {
  readonly booted: Effect.Effect<void>;
  readonly drain: Effect.Effect<void>;
  readonly nextLoginReconciliation: Effect.Effect<void>;
  /**
   * A crew's current snapshot at once, then one per change, coalesced; with no crew named, the
   * crew at work, else the first that stands (`shownCrewOf`), following the work as it moves.
   */
  readonly snapshot: (crewId?: string) => Stream.Stream<CrewSnapshot>;
  readonly inventory?: {
    /** Every crew's snapshot now. */
    readonly snapshot: Effect.Effect<ReadonlyArray<CrewSnapshot>>;
    /** Physical copy effects have settled, or the copy's holder has changed. */
    readonly changes: Stream.Stream<"refresh" | "writers">;
  };
  /** The Board tasks the Mate's crews hold now and how (`heldBoardTasks`), read from their records. */
  readonly heldTasks?: Effect.Effect<ReadonlyMap<string, CrewTaskHeld>>;
  /**
   * HQ stopped the Board task or put it back: each of the Mate's crews that holds it lets go
   * (`boardTaskStopped`). Whether every crew recorded it.
   */
  readonly letGoOfTask?: (task: string) => Effect.Effect<boolean>;
  /** A person's Take onto a crew, from HQ's taken frame: the crew starts on it (`crewTakenGive`). */
  readonly giveTakenTask?: CrewTakenGive;
  readonly updateFacts?: Effect.Effect<UpdateIdleFacts>;
  readonly updateChanges?: Stream.Stream<void>;
  readonly subscribeUpdateChanges?: SubscribeUpdateChanges;
  readonly readFiles: (crewId: string) => Effect.Effect<CrewFiles, CrewCommandError>;
  /** Writes a crew's files, or makes a new crew under a fresh id (`nextCrewId`): its id either way. */
  readonly writeFiles: (
    files: CrewFilesPut,
    principal: TurnPrincipal,
  ) => Effect.Effect<CrewFilesSaved, CrewCommandError>;
  readonly command: (
    command: CrewCommandInput,
    principal: TurnPrincipal,
  ) => Effect.Effect<CrewCommandResult, CrewCommandError>;
  /** A crewmate's finished work past the board, a page at a time: the engine's crew bounds its board. */
  readonly taskPage: (input: CrewTaskPageInput) => Effect.Effect<CrewTaskPage, CrewCommandError>;
}

export class CrewEngine extends Context.Service<CrewEngine, CrewEngineService>()(
  "t3/zerops/crew/CrewEngine",
) {}

const unavailable = Effect.fail(new CrewCommandError({ reason: "unavailable", detail: null }));

/** Crew mode is off here: one snapshot saying so, and every request refused. */
export const inertCrewEngine: CrewEngineService = {
  booted: Effect.void,
  drain: Effect.void,
  nextLoginReconciliation: Effect.never,
  snapshot: () => Stream.make(CREW_OFF_SNAPSHOT),
  updateFacts: Effect.succeed({ idle: true, blockers: [] }),
  updateChanges: Stream.empty,
  subscribeUpdateChanges: Effect.succeed({ changes: Stream.empty }),
  readFiles: () => unavailable,
  writeFiles: () => unavailable,
  command: () => unavailable,
  taskPage: () => unavailable,
};
