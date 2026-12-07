/**
 * MateAutoUpdatePolicy — the organisation's word on automatic updates (S24), asked of HQ when an
 * automatic update is decided.
 *
 * HQ owns the policy. The Mate keeps no copy: the update drain asks at its decision, over the
 * link that is up (`ZeropsHqLink` installs how to ask its HQ), and with no link or no answer within
 * the link's bound the answer is none, which postpones the update until HQ answers.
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
