/**
 * `crew.tree.handBack` (replay-safe): a finishing run's verified head put on its Draft's branch
 * through zcp. Git takes a fast-forward alone; no flag asks for more. The pushed head is its
 * receipt: pushed again it changes nothing.
 *
 * @module zerops/crew/engine/effects/treeHandBack
 */
import * as Effect from "effect/Effect";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { ZeropsCli } from "../../../ZeropsCli.ts";
import { decideDraft, type HandBackAnswer } from "../../crewDraft.ts";
import type { CrewEffectPayload } from "../command.ts";
import { CREW_EFFECT_KINDS, done, payloadOf } from "./shared.ts";

type TreeHandBackPayload = Extract<CrewEffectPayload, { readonly kind: "crew.tree.handBack" }>;

export const makeTreeHandBack = Effect.gen(function* () {
  const cli = yield* ZeropsCli;

  return {
    kind: CREW_EFFECT_KINDS.treeHandBack,
    run: (row) => {
      const { host, branch, head } = payloadOf<TreeHandBackPayload>(row);
      return Effect.map(cli.gitPush({ alias: host, commit: head, branch }), (pushed) =>
        done(
          decideDraft(
            "hand-back",
            pushed.outcome === "refused"
              ? { kind: "refused", detail: pushed.detail }
              : { kind: pushed.outcome },
          ) satisfies HandBackAnswer,
        ),
      );
    },
  } satisfies EffectHandler;
});
