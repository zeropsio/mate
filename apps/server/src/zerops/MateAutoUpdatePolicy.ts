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

import type { OwnProject } from "./ZeropsProjectFeed.ts";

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
 * Zerops' organisation that holds the Mate pool's unclaimed items: a project in it has no owner yet,
 * and a claim moves it to its owner's organisation (mate-dev facts ZEROPS-271: the pool items HQ
 * refuses as not_a_mate all name it, and the claimed Yan's project named it until its claim).
 */
export const MATE_POOL_ORGANISATION = "2DPFW9LDTre1FaUJDBA9fg";

/**
 * Whether an automatic update may go now: at once in an unclaimed Mate pool item (its own project
 * in {@link MATE_POOL_ORGANISATION}), else only on HQ's word that the organisation allows it.
 */
export const automaticUpdateAllowed = (
  own: Option.Option<OwnProject>,
  policy: Option.Option<HqAutoUpdatePolicy>,
): boolean =>
  (Option.isSome(own) && own.value.clientId === MATE_POOL_ORGANISATION) ||
  (Option.isSome(policy) && policy.value.enabled);
