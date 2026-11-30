/**
 * ZeropsMateChanges — this Mate's own changes as HQ's current link state has them: what the crew
 * reads to know which Drafts are open, their branches, heads and titles.
 *
 * HQ owns them and sends them in each `state` frame. The link writes them here (`heard`) and takes
 * them back as it ends (`null`): the crew cannot read the link itself, which reads the crew. Nothing
 * stale answers, so a reader while the Mate is not linked gets `null`.
 *
 * @module ZeropsMateChanges
 */
import type { MateChange } from "@t3tools/shared/hqChanges";
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";

export class ZeropsMateChanges extends Context.Service<
  ZeropsMateChanges,
  {
    /** The Mate's changes in the link state as it stands; `null` while the Mate is not linked. */
    readonly current: Effect.Effect<ReadonlyArray<MateChange> | null>;
    /** The link's write: each state's changes, `null` as the link ends. */
    readonly heard: (changes: ReadonlyArray<MateChange> | null) => Effect.Effect<void>;
  }
>()("t3/zerops/ZeropsMateChanges") {}

export const make = Effect.map(Ref.make<ReadonlyArray<MateChange> | null>(null), (changes) =>
  ZeropsMateChanges.of({
    current: Ref.get(changes),
    heard: (next) => Ref.set(changes, next),
  }),
);

/** The one instance of a running server: the HQ link writes it, the crew reads it. */
export const layer = Layer.effect(ZeropsMateChanges, make);
