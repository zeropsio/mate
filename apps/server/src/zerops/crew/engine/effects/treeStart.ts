/**
 * `crew.tree.start` (replay-safe): a builder's tree brought to the Draft its run works in, before
 * any task is sent there, and again as the run goes where builders' pool trees share the Draft; or,
 * for a run on main, brought to main's head as its fetch brings it.
 *
 * A leased copy's tree takes in the Draft's branch through zcp, then moves to the Draft's head
 * under its landing lock (`CrewIntegration.placeTree`), so no landing runs beside it; the file
 * contents its blobless clone lacks come through zcp too, the one way its git reaches the origin. A dev
 * service's tree is the Mate's own checkout, never switched: for a run in a Draft it is only read;
 * for a run on main its checked-out main fetches every branch of the origin through zcp and moves to
 * the origin's main
 * (`CrewIntegration.mainTree`), so the last run's work, shipped to its branch of its own, is not
 * built on again, and work no branch holds refuses the start. Each copy on a tree that moved then
 * follows it (`CrewWorkspace.followTree`): a task carried over from an earlier run works on the
 * Draft's code, and a copy holding work the Draft lacks refuses the start, named. Its evidence is
 * the tree and its copies, so run again it finds them at the head and moves nothing.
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
          const { host, pool, branch, head: asked, landed } = payloadOf<TreeStartPayload>(row);
          const followed = (answer: PlaceDraftAnswer) =>
            answer.kind === "already-there" ||
            answer.kind === "fast-forwarded" ||
            answer.kind === "reset"
              ? Effect.map(workspace.followTree(host), (held) => held ?? answer)
              : Effect.succeed(answer);
          if (!pool) {
            const draft = { branch, head: asked ?? "" };
            const read = { kind: "classic", branch: yield* integration.treeBranch(host) } as const;
            const answer = decideDraft("place", { draft, landed, read });
            // In a Draft, or a dev service off main: read only.
            if (asked !== null || answer.kind !== "already-there") {
              return done((yield* followed(answer)) satisfies PlaceDraftAnswer);
            }
          }
          // A dev service's main is judged against every branch of the origin: the last run's work
          // went to a branch of its own by a relayed push, which left it no remote-tracking ref.
          const fetched = pool
            ? yield* cli.gitFetch({ alias: host, branch })
            : yield* cli.gitFetchBranches({ alias: host });
          const refused = (detail: string) =>
            decideDraft("place", {
              draft: { branch, head: asked ?? "" },
              landed,
              read: { kind: "pool", fetched: false, detail },
            });
          if (fetched.outcome === "refused") return done(refused(fetched.detail));
          // Main's head is the one this fetch brought.
          const head =
            asked ??
            (pool
              ? yield* integration.fetchedHead(host)
              : yield* integration.originHead(host, branch));
          if (head === null) return done(refused(`${branch} came back with no commit.`));
          const fetchContents = (objects: ReadonlyArray<string>) =>
            cli.gitFetchContents({ alias: host, objects });
          if (!pool) {
            const answer = yield* integration.mainTree(host, head, fetchContents);
            // A checkout already at main's head moved nothing its copies would follow: each task's
            // dispatch starts its copy there.
            return done(
              (answer.kind === "already-there"
                ? answer
                : yield* followed(answer)) satisfies PlaceDraftAnswer,
            );
          }
          const draft = { branch, head };
          const answer = yield* integration.placeTree(host, { draft, landed }, fetchContents);
          return done((yield* followed(answer)) satisfies PlaceDraftAnswer);
        }),
      ),
  } satisfies EffectHandler;
});
