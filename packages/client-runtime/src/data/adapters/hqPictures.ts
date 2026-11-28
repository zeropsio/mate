import {
  hqReleaseReviewFamily,
  releaseReviewRequest,
  releaseReviewId,
  type ReleaseReviewRequest,
} from "../families/hqReleaseReview.ts";
import type { ReleaseServicePlan } from "@t3tools/shared/hqRelease";
/** HQ attachment reads beside the scope socket, using each demanded scope's stream policy. */
import { changeReadId, changeReadRequest } from "../families/hqChangeRead.ts";
import type { ChangeReadRequest } from "../families/hqChangeRead.ts";
import { hqChangeMetadataFamily } from "../families/hqChangeMetadata.ts";
import { hqChangeCommitsFamily } from "../families/hqChangeCommits.ts";
import { hqChangeVerdictFamily } from "../families/hqChangeVerdict.ts";
import type {
  ChangeMetadataResponse,
  ChangeCommitsResponse,
  ChangeDetailResponse,
  AttachmentLink,
} from "@t3tools/shared/hqChanges";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Random from "effect/Random";

import { hqPictureFamily, pictureId, pictureLink } from "../families/hqPicture.ts";
import { factKey, type ScopeKey } from "../model.ts";
import { streamOf, type Row } from "../reducer.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import type { StreamEvent, StreamFault } from "../streamMachine.ts";

export const makeHqPictureReads = (options: {
  readonly orgId: string;
  readonly store: AccountStore;
  readonly read: (link: AttachmentLink) => Effect.Effect<Blob, StreamFault>;
  readonly releaseReview?: (
    request: ReleaseReviewRequest,
  ) => Effect.Effect<ReleaseServicePlan, StreamFault>;
  readonly metadata?: (
    request: ChangeReadRequest,
  ) => Effect.Effect<ChangeMetadataResponse, StreamFault>;
  readonly commits?: (
    request: ChangeReadRequest,
  ) => Effect.Effect<ChangeCommitsResponse, StreamFault>;
  readonly verdict?: (
    request: ChangeReadRequest,
  ) => Effect.Effect<ChangeDetailResponse, StreamFault>;
  readonly signal: (scope: ScopeKey, event: StreamEvent) => Effect.Effect<unknown>;
  readonly wake: () => void;
  readonly refresh?: Set<ScopeKey>;
}) =>
  Effect.sync(() => {
    const { store, signal } = options;
    const active = new Map<
      ScopeKey,
      { readonly generation: number; readonly fiber: Fiber.Fiber<void> }
    >();
    const observe = Effect.fnUntraced(function* (scopes: ReadonlyArray<ScopeKey>) {
      const wanted = new Set(
        scopes.filter((scope) =>
          [
            hqPictureFamily.scope.suffix,
            hqReleaseReviewFamily.scope.suffix,
            hqChangeMetadataFamily.scope.suffix,
            hqChangeCommitsFamily.scope.suffix,
            hqChangeVerdictFamily.scope.suffix,
          ].includes(scope.split(":")[2]!),
        ),
      );
      for (const [scope, entry] of active) {
        const stream = streamOf(store.state(), scope);
        // A read whose attempt is over — let go, moved on, or past its deadline with its request
        // still unanswered — gives way, so the stream's retry reads anew.
        if (
          wanted.has(scope) &&
          stream.generation === entry.generation &&
          stream.phase === "baselining"
        )
          continue;
        active.delete(scope);
        yield* Fiber.interrupt(entry.fiber);
      }
      const now = yield* Clock.currentTimeMillis;
      let wakeAt = Number.POSITIVE_INFINITY;
      for (const scope of wanted) {
        const stream = streamOf(store.state(), scope);
        if (stream.phase === "refused" || stream.phase === "live" || active.has(scope)) continue;
        if (stream.next.kind === "retry" && stream.next.at > now) {
          wakeAt = Math.min(wakeAt, stream.next.at);
          continue;
        }
        const owner = scope.split(":").slice(3).join(":");
        const suffix = scope.split(":")[2];
        const spec =
          suffix === hqReleaseReviewFamily.scope.suffix
            ? hqReleaseReviewFamily
            : suffix === hqChangeMetadataFamily.scope.suffix
              ? hqChangeMetadataFamily
              : suffix === hqChangeCommitsFamily.scope.suffix
                ? hqChangeCommitsFamily
                : suffix === hqChangeVerdictFamily.scope.suffix
                  ? hqChangeVerdictFamily
                  : hqPictureFamily;
        const isReview = spec === hqReleaseReviewFamily;
        const isChange =
          spec === hqChangeMetadataFamily ||
          spec === hqChangeCommitsFamily ||
          spec === hqChangeVerdictFamily;
        const family = spec.family;
        const link = isReview
          ? releaseReviewRequest(owner)
          : isChange
            ? changeReadRequest(owner)
            : pictureLink(owner);
        if (link === null) {
          yield* signal(scope, {
            kind: "fault",
            jitter: 0,
            fault: {
              outcome: "definitive-refusal",
              message: "Invalid HQ detail identity.",
            },
          });
          continue;
        }
        yield* signal(scope, { kind: "attempt" });
        yield* signal(scope, { kind: "handshake" });
        const generation = streamOf(store.state(), scope).generation;
        const id = isReview
          ? releaseReviewId(options.orgId, owner)
          : isChange
            ? changeReadId(options.orgId, owner)
            : pictureId({ orgId: options.orgId, link: link as AttachmentLink });
        if (
          !options.refresh?.has(scope) &&
          readsOfState(store.state()).fact(family, id).kind === "known"
        ) {
          yield* signal(scope, { kind: "baseline-committed" });
          continue;
        }
        store.dispatch({ kind: "baseline-begin", scope, generation });
        const readChange =
          spec === hqChangeMetadataFamily
            ? options.metadata
            : spec === hqChangeVerdictFamily
              ? options.verdict
              : options.commits;
        const request: Effect.Effect<
          | Blob
          | ChangeMetadataResponse
          | ChangeCommitsResponse
          | ChangeDetailResponse
          | ReleaseServicePlan,
          StreamFault
        > = isReview
          ? (options.releaseReview?.(link as ReleaseReviewRequest) ??
            Effect.fail({
              outcome: "definitive-refusal",
              message: "HQ cannot review production operations yet.",
            }))
          : isChange
            ? (readChange?.(link as ChangeReadRequest) ??
              Effect.fail({
                outcome: "definitive-refusal",
                message: "HQ cannot read this change.",
              }))
            : options.read(link as AttachmentLink);
        const read = request.pipe(
          Effect.flatMap((blob) =>
            Effect.gen(function* () {
              const current = streamOf(store.state(), scope);
              if (
                current.generation !== generation ||
                !current.demanded ||
                current.phase !== "baselining"
              )
                return;
              if (spec.sampled!.decode(blob) === null)
                return yield* Effect.fail<StreamFault>({
                  outcome: "definitive-refusal",
                  message: isReview
                    ? "HQ returned an invalid release plan."
                    : isChange
                      ? "HQ returned an invalid change."
                      : "HQ returned no picture bytes.",
                });
              store.dispatch({
                kind: "baseline-commit",
                scope,
                generation,
                via: "hq-stream",
                members: [id],
                rows: [
                  {
                    family,
                    id,
                    value: blob,
                    revision: {
                      kind: "hq",
                      incarnation:
                        isReview || spec === hqChangeMetadataFamily
                          ? `${id}/${generation}`
                          : isChange
                            ? [
                                id,
                                (
                                  blob as
                                    | ChangeMetadataResponse
                                    | ChangeCommitsResponse
                                    | ChangeDetailResponse
                                ).change.updatedAt,
                                (
                                  blob as
                                    | ChangeMetadataResponse
                                    | ChangeCommitsResponse
                                    | ChangeDetailResponse
                                ).change.head,
                                "mainHead" in blob ? blob.mainHead : null,
                              ].join("/")
                            : id,
                      revision: 0,
                    },
                  } as Row,
                ],
              });
              options.refresh?.delete(scope);
              yield* signal(scope, { kind: "baseline-committed" });
            }),
          ),
          Effect.catch((fault) =>
            Effect.gen(function* () {
              const current = streamOf(store.state(), scope);
              if (
                current.generation !== generation ||
                !current.demanded ||
                current.phase !== "baselining"
              )
                return;
              const missingChange =
                isChange &&
                (fault.code === "change_not_found" ||
                  fault.code === "app_not_found" ||
                  fault.code === "not_found");
              if (
                (fault.outcome === "authoritative-denial" || missingChange) &&
                store.state().facts.has(factKey(family, id))
              )
                store.dispatch({ kind: "access", family, id, access: "denied" });
              yield* signal(scope, {
                kind: "fault",
                fault: missingChange ? { ...fault, code: "not_found" } : fault,
                jitter: yield* Random.next,
              });
            }),
          ),
          Effect.ensuring(
            Effect.sync(() => {
              if (active.get(scope)?.generation === generation) active.delete(scope);
              options.wake();
            }),
          ),
        );
        const fiber = yield* Effect.forkScoped(read, { startImmediately: false });
        active.set(scope, { generation, fiber });
      }
      return wakeAt;
    });
    return observe;
  });
