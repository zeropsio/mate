/**
 * `crew.tree.start` (replay-safe): a builder's tree brought to the Draft its run works in, before
 * any task is sent there.
 *
 * A leased copy's tree takes in the Draft's branch through zcp, then moves to the Draft's head
 * under its landing lock (`CrewIntegration.placeTree`), so no landing runs beside it. A dev
 * service's tree is the Mate's own checkout: it is only read. Its evidence is the tree itself, so
 * run again it finds its tree at the head and moves nothing; every refusal left it as it was.
 *
 * @module zerops/crew/engine/effects/treeStart
 */
import * as Effect from "effect/Effect";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { ZeropsCli } from "../../../ZeropsCli.ts";
import { CrewIntegration } from "../../CrewIntegration.ts";
import { decideDraft, type PlaceDraftAnswer } from "../../crewDraft.ts";
import type { CrewEffectPayload } from "../command.ts";
import { CREW_EFFECT_KINDS, done, payloadOf, settled } from "./shared.ts";

type TreeStartPayload = Extract<CrewEffectPayload, { readonly kind: "crew.tree.start" }>;

export const makeTreeStart = Effect.gen(function* () {
  const integration = yield* CrewIntegration;
  const cli = yield* ZeropsCli;

  return {
    kind: CREW_EFFECT_KINDS.treeStart,
    run: (row) =>
      settled(
        Effect.gen(function* () {
          const { host, pool, branch, head, landed } = payloadOf<TreeStartPayload>(row);
          const draft = { branch, head };
          if (!pool) {
            const read = { kind: "classic", branch: yield* integration.treeBranch(host) } as const;
            const answer = decideDraft("place", { draft, landed, read });
            return done(answer satisfies PlaceDraftAnswer);
          }
          const fetched = yield* cli.gitFetch({ alias: host, branch });
          if (fetched.outcome === "refused") {
            const read = { kind: "pool", fetched: false, detail: fetched.detail } as const;
            const answer = decideDraft("place", { draft, landed, read });
            return done(answer satisfies PlaceDraftAnswer);
          }
          const answer = yield* integration.placeTree(host, { draft, landed });
          return done(answer satisfies PlaceDraftAnswer);
        }),
      ),
  } satisfies EffectHandler;
});
