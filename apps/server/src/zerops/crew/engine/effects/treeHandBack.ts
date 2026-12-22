/**
 * `crew.tree.handBack` (replay-safe): a head of a builder's tree put on its run's Draft's branch
 * through zcp: a finishing run's verified head, or a landing in a Draft pool trees share. Git takes
 * a fast-forward alone; no flag asks for more. The pushed head is its receipt: pushed again it
 * changes nothing.
 *
 * A Draft that moved meanwhile is followed once: the tree fetches the Draft's branch and takes in
 * its new head over the run's landings there (`CrewIntegration.catchUpTree`), and the head it then
 * stands at, which holds the one asked for, goes to the Draft; a merge that did not get there is
 * undone, so a later try finds the tree holding only its landings. A tree that could not take the
 * new head in answers the Draft moved, with why (`FollowRefusal`). Run again, the first push is
 * refused as moved, the tree already holds the new head, and the second push changes nothing.
 *
 * @module zerops/crew/engine/effects/treeHandBack
 */
import * as Effect from "effect/Effect";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { ZeropsCli } from "../../../ZeropsCli.ts";
import { CrewIntegration } from "../../CrewIntegration.ts";
import { decideDraft, type FollowRefusal, type TreeHandBackAnswer } from "../../crewDraft.ts";
import type { CrewEffectPayload } from "../command.ts";
import { CREW_EFFECT_KINDS, payloadOf, settled, treeAnswered } from "./shared.ts";

type TreeHandBackPayload = Extract<CrewEffectPayload, { readonly kind: "crew.tree.handBack" }>;

export const makeTreeHandBack = Effect.gen(function* () {
  const cli = yield* ZeropsCli;
  const integration = yield* CrewIntegration;

  return {
    kind: CREW_EFFECT_KINDS.treeHandBack,
    run: (row) =>
      settled(
        Effect.gen(function* () {
          const { host, branch, head, follow } = payloadOf<TreeHandBackPayload>(row);
          const push = (commit: string) =>
            Effect.map(cli.gitPush({ alias: host, commit, branch }), (pushed) =>
              decideDraft(
                "hand-back",
                pushed.outcome === "refused"
                  ? { kind: "refused", detail: pushed.detail }
                  : { kind: pushed.outcome },
              ),
            );
          const handed = yield* push(head);
          if (handed.kind !== "draft-moved" || follow === undefined) {
            return treeAnswered(handed satisfies TreeHandBackAnswer);
          }
          const unfollowed = (follow: FollowRefusal) =>
            treeAnswered({ kind: "draft-moved", follow } satisfies TreeHandBackAnswer);
          const fetched = yield* cli.gitFetch({ alias: host, branch });
          if (fetched.outcome === "refused") {
            return unfollowed({ kind: "fetch-refused", detail: fetched.detail });
          }
          const caught = yield* integration.catchUpTree(
            host,
            { branch, landed: follow.landed },
            (objects) => cli.gitFetchContents({ alias: host, objects }),
          );
          if (caught.kind !== "caught-up") return unfollowed(caught);
          const again = yield* push(caught.head);
          if (again.kind === "pushed") {
            return treeAnswered({
              kind: "followed",
              head: caught.head,
            } satisfies TreeHandBackAnswer);
          }
          // Its merge reached no Draft: the tree holds only its landings again, for a later try.
          if (caught.from !== caught.head) yield* integration.undoCatchUp(host, caught);
          return treeAnswered(again satisfies TreeHandBackAnswer);
        }),
      ),
  } satisfies EffectHandler;
});
