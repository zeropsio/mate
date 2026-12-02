/**
 * `crew.tree.start` (replay-safe): a builder's tree brought to the Draft its run works in, before
 * any task is sent there, and again as the run goes where builders' pool trees share the Draft.
 *
 * A leased copy's tree takes in the Draft's branch through zcp, then moves to the Draft's head
 * under its landing lock (`CrewIntegration.placeTree`), so no landing runs beside it; the file
 * contents its blobless clone lacks come through zcp too, the one way its git reaches the origin. A dev
 * service's tree is the Mate's own checkout: it is only read. Each copy on the tree then follows
 * it (`CrewWorkspace.followTree`): a task carried over from an earlier run works on the Draft's
 * code, and a copy holding work the Draft lacks refuses the start, named. Its evidence is the tree
 * and its copies, so run again it finds them at the head and moves nothing.
 *
 * @module zerops/crew/engine/effects/treeStart
 */
import * as Effect from "effect/Effect";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { ZeropsCli } from "../../../ZeropsCli.ts";
import { CrewIntegration } from "../../CrewIntegration.ts";
import { CrewWorkspace } from "../../CrewWorkspace.ts";
import { decideDraft, type PlaceDraftAnswer } from "../../crewDraft.ts";
import type { CrewEffectPayload } from "../command.ts";
import { CREW_EFFECT_KINDS, done, payloadOf, settled } from "./shared.ts";

type TreeStartPayload = Extract<CrewEffectPayload, { readonly kind: "crew.tree.start" }>;

export const makeTreeStart = Effect.gen(function* () {
  const integration = yield* CrewIntegration;
  const cli = yield* ZeropsCli;
  const workspace = yield* CrewWorkspace;

  return {
    kind: CREW_EFFECT_KINDS.treeStart,
    run: (row) =>
      settled(
        Effect.gen(function* () {
          const { host, pool, branch, head, landed } = payloadOf<TreeStartPayload>(row);
          const draft = { branch, head };
          const followed = (answer: PlaceDraftAnswer) =>
            answer.kind === "already-there" ||
            answer.kind === "fast-forwarded" ||
            answer.kind === "reset"
              ? Effect.map(workspace.followTree(host), (held) => held ?? answer)
              : Effect.succeed(answer);
          if (!pool) {
            const read = { kind: "classic", branch: yield* integration.treeBranch(host) } as const;
            const answer = decideDraft("place", { draft, landed, read });
            return done((yield* followed(answer)) satisfies PlaceDraftAnswer);
          }
          const fetched = yield* cli.gitFetch({ alias: host, branch });
          if (fetched.outcome === "refused") {
            const read = { kind: "pool", fetched: false, detail: fetched.detail } as const;
            const answer = decideDraft("place", { draft, landed, read });
            return done(answer satisfies PlaceDraftAnswer);
          }
          const answer = yield* integration.placeTree(host, { draft, landed }, (objects) =>
            cli.gitFetchContents({ alias: host, objects }),
          );
          return done((yield* followed(answer)) satisfies PlaceDraftAnswer);
        }),
      ),
  } satisfies EffectHandler;
});
