/**
 * MateAutoUpdatePolicy — the organisation's word on automatic updates (S24), asked of HQ when an
 * automatic update is decided.
 *
 * HQ owns the policy. The Mate keeps no copy: the update drain asks at its decision, over the
 * link that is up (`ZeropsHqLink` installs how to ask its HQ), and with no link or no answer within
 * the link's bound the answer is none, which postpones the update until HQ answers.
 *
 * An unclaimed Mate pool item is the one exception: it belongs to no person's organisation, so no
 * HQ will ever answer for it, and nobody works in it. It updates without HQ's word, so whoever
 * claims it gets the current Mate, not one that restarts to update in their first minute.
 *
 * @module MateAutoUpdatePolicy
 */
import type { HqAutoUpdatePolicy } from "@t3tools/shared/mateAutoUpdatePolicy";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

export class MateAutoUpdatePolicy extends Context.Service<
  MateAutoUpdatePolicy,
  {
    /** HQ's policy asked now on the link that is up; none with no link or no answer. */
    readonly ask: Effect.Effect<Option.Option<HqAutoUpdatePolicy>>;
    /**
     * A link to HQ installs how to ask its HQ; the effect it returns uninstalls it, unless a later
     * link installed its own meanwhile.
     */
    readonly open: (
      ask: Effect.Effect<Option.Option<HqAutoUpdatePolicy>>,
    ) => Effect.Effect<Effect.Effect<void>>;
  }
>()("t3/zerops/MateAutoUpdatePolicy") {}

const NO_LINK: Effect.Effect<Option.Option<HqAutoUpdatePolicy>> = Effect.succeedNone;

export const make = Effect.sync(() => {
  let current = NO_LINK;
  return MateAutoUpdatePolicy.of({
    ask: Effect.suspend(() => current),
    open: (ask) =>
      Effect.sync(() => {
        current = ask;
        return Effect.sync(() => {
          if (current === ask) current = NO_LINK;
        });
      }),
  });
});

/** The one asker of a running server: the HQ link installs it, the update drain asks it. */
export const mateAutoUpdatePolicyLayer = Layer.effect(MateAutoUpdatePolicy, make);

/**
 * Whether an automatic update may go now: at once in an unclaimed Mate pool item (its env store
 * names the pool's organisation, `ZeropsMateKey.pooled`), else only on HQ's word that the
 * organisation allows it.
 */
export const automaticUpdateAllowed = (
  pooled: boolean,
  policy: Option.Option<HqAutoUpdatePolicy>,
): boolean => pooled || (Option.isSome(policy) && policy.value.enabled);
