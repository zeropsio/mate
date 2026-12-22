/**
 * `crew.tree.start` (replay-safe): a builder's tree brought to the Draft its run works in, before
 * any task is sent there, and again as the run goes where builders' pool trees share the Draft; or,
 * for a run on main, brought to main's head as its fetch brings it.
 *
 * A leased copy's tree takes in the Draft's branch through zcp, then moves to the Draft's head
 * under its landing lock (`CrewIntegration.placeTree`), so no landing runs beside it; the file
 * contents its blobless clone lacks come through zcp too, the one way its git reaches the origin. A dev
 * service's tree is the Mate's own checkout: one on another branch holding nothing main lacks (main
 * itself, or the Mate's working branch once its Draft merged) is switched to the run's branch, the
 * only switch the crew makes (`CrewIntegration.treeBranch`): in a Draft, onto the Draft's branch as
 * a fetch of every branch of the origin through zcp brings it, and nothing more moves; on main, to
 * main, and its checked-out main moves to the origin's main (`CrewIntegration.mainTree`).
 * On main either tree fetches every branch of the origin through zcp first, so the last run's
 * work, shipped to its branch of its own, is not built on again, and work no branch holds refuses
 * the start. Each copy on a tree that moved then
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
import { CREW_EFFECT_KINDS, payloadOf, settled, treeAnswered } from "./shared.ts";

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
          const refused = (detail: string) =>
            decideDraft("place", {
              draft: { branch, head: asked ?? "" },
              landed,
              read: { kind: "pool", fetched: false, detail },
            });
          if (!pool) {
            const draft = { branch, head: asked ?? "" };
            // In a Draft, the origin's branch first: its remote-tracking ref is what the switch
            // takes, written whatever branches the checkout's own remote names.
            if (asked !== null) {
              const fetched = yield* cli.gitFetchBranches({ alias: host });
              if (fetched.outcome === "refused") return treeAnswered(refused(fetched.detail));
            }
            // A checkout on another branch holding nothing main lacks goes to the run's branch first.
            const read = {
              kind: "classic",
              branch: yield* integration.treeBranch(
                host,
                asked === null ? { kind: "main" } : { kind: "draft", branch },
              ),
            } as const;
            const answer = decideDraft("place", { draft, landed, read });
            // In a Draft, or a dev service still off main: nothing more moves.
            if (asked !== null || answer.kind !== "already-there") {
              return treeAnswered((yield* followed(answer)) satisfies PlaceDraftAnswer);
            }
          }
          // A tree on main is judged against every branch of the origin: the last run's work went
          // to its branch of its own by a relayed push, which left it no remote-tracking ref.
          const fetched =
            asked === null
              ? yield* cli.gitFetchBranches({ alias: host })
              : yield* cli.gitFetch({ alias: host, branch });
          if (fetched.outcome === "refused") return treeAnswered(refused(fetched.detail));
          // Main's head is the one this fetch brought.
          const head = asked ?? (yield* integration.originHead(host, branch));
          if (head === null) return treeAnswered(refused(`${branch} came back with no commit.`));
          const fetchContents = (objects: ReadonlyArray<string>) =>
            cli.gitFetchContents({ alias: host, objects });
          if (!pool) {
            const answer = yield* integration.mainTree(host, head, fetchContents);
            // A checkout already at main's head moved nothing its copies would follow: each task's
            // dispatch starts its copy there.
            return treeAnswered(
              (answer.kind === "already-there"
                ? answer
                : yield* followed(answer)) satisfies PlaceDraftAnswer,
            );
          }
          const draft = { branch, head };
          const answer = yield* integration.placeTree(host, { draft, landed }, fetchContents);
          return treeAnswered((yield* followed(answer)) satisfies PlaceDraftAnswer);
        }),
      ),
  } satisfies EffectHandler;
});
