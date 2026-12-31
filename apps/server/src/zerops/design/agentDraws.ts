/**
 * What this Mate's own agents drew in the project's designs, told as each pass over them finds it:
 * for a run to say which screens it drew. A person's hand edits and what another Mate saved are not
 * here (`designDisk` tells them apart). A service of its own, since the engine reads it and the
 * designs read the engine.
 */
import type { DrewHow } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";

export interface AgentDraw {
  /** The design's folder name: `coffee-subscription`. */
  readonly design: string;
  /** In the folder: `home.html`, `parts/button.html`. */
  readonly file: string;
  /** What became of the file since the pass before. */
  readonly how: DrewHow;
  /**
   * When the file was last written or was taken away, in epoch ms. It is told up to some twenty seconds later, and
   * again after a restart that left it unsaved.
   */
  readonly at: number;
  /**
   * The conversation whose copy it was written in: its owner, by the copy's folder. Absent for a
   * write found in the design's own folder, whose owner only the runs' calls can say (`whoDrew`).
   */
  readonly conversation?: string | undefined;
}

export class AgentDraws extends Context.Service<
  AgentDraws,
  {
    readonly offer: (draws: ReadonlyArray<AgentDraw>) => Effect.Effect<void>;
    readonly changes: Stream.Stream<AgentDraw>;
  }
>()("t3/zerops/design/agentDraws") {}

export const layer = Layer.effect(
  AgentDraws,
  Effect.map(PubSub.unbounded<AgentDraw>(), (draws) =>
    AgentDraws.of({
      offer: (some) => Effect.asVoid(PubSub.publishAll(draws, some)),
      changes: Stream.fromPubSub(draws),
    }),
  ),
);
