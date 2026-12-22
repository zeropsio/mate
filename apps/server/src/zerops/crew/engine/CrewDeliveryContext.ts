/**
 * What a crew delivery needs from outside the crew's own state to become an engine command: a
 * rotation's seed (the crewmate's state packet, from its memory and its copy), the agent a login
 * runs (its driver, model and options), a pool writer's copy, the Mate's own copies of a branch, a
 * Draft by its number in the Mate's application, and a seam's words. The wiring provides it; the `crew.deliver`, `crew.copy.acquire` and
 * `crew.draft.copy` handlers read it.
 *
 * @module crew/engine/CrewDeliveryContext
 */
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type { ConversationAgent, RecordedCrewSeam, RunDraft } from "@t3tools/contracts";
import type { CrewEffectValues } from "./command.ts";

interface CrewAgentAsk {
  /** The crewmate's login (a provider instance id). */
  readonly instanceId: string;
  readonly model: string | null;
  readonly effort: string | null;
  readonly profile: { readonly kind: "crewmate"; readonly id: string; readonly name: string };
}

export interface CrewDeliveryContextShape {
  /**
   * The packet a crewmate's new session starts from (its state packet: memory, open task, its
   * copy's ground truth); `null` when it has none.
   */
  readonly seed: (input: {
    readonly crew: string;
    readonly handle: string;
    readonly taskId: string | null;
  }) => Effect.Effect<string | null>;
  /** The agent a crewmate's login runs; none when no live agent serves the login. */
  readonly agentOf: (ask: CrewAgentAsk) => Effect.Effect<ConversationAgent | undefined>;
  /**
   * A pool writer's own copy: its lease, its mount seen, and its service's crew ports and tree as
   * Apply reads a dev service's; a refusal in its own words.
   */
  readonly acquireCopy: (input: {
    readonly crew: string;
    readonly handle: string;
    readonly pool: string;
  }) => Effect.Effect<CrewEffectValues["crew.copy.acquire"]>;
  /**
   * The Mate's own copies of a branch: the aliases of the leases its conversations are bound to on
   * it, a Draft's address among them; none when the Mate holds none.
   */
  readonly mateCopies: (branch: string) => Effect.Effect<ReadonlyArray<string>>;
  /**
   * The Mate's open Draft of that number, named with the application HQ holds the Mate in, as HQ's
   * state answers now (`openDraftOf`); none while HQ is silent, or where it lists no such open
   * change of the Mate's.
   */
  readonly draftOf: (number: number) => Effect.Effect<RunDraft | undefined>;
  /** The words a seam's line reads in the crewmate's chat; `null` leaves them to the reader. */
  readonly seamWords: (seam: RecordedCrewSeam) => string | null;
}

export class CrewDeliveryContext extends Context.Service<
  CrewDeliveryContext,
  CrewDeliveryContextShape
>()("t3/zerops/crew/engine/CrewDeliveryContext") {}
