/** Surface bindings hold demand and read projections; they own neither transport nor remote values. */
import { AsyncResult, Atom } from "effect/reactivity";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { AtomRegistry } from "effect/reactivity";
import type { AccountStore } from "./store.ts";
import { mateFeed, type MateFeedReading } from "./projections/mateFeeds.ts";
import { crewFrameMark, isNewerCrewFrame, type makeMateFeeds } from "./adapters/mateFeeds.ts";
import type { MateFeedFamily, MateFeedKey, MateFeedValues } from "./families/mateFeeds.ts";
import type { FailureReason, StaleReason } from "../zerops/knowledge/index.ts";
interface MateFeedReads {
  readonly data: AccountStore["data"];
  readonly hold: ReturnType<typeof makeMateFeeds>["hold"];
  readonly onClose: ReturnType<typeof makeMateFeeds>["onClose"];
  readonly retry: ReturnType<typeof makeMateFeeds>["retry"];
}
export const mateFeedReadsAtom = Atom.make<MateFeedReads | null>(null).pipe(Atom.keepAlive);
export function mateFeedAtom<F extends MateFeedFamily>(key: MateFeedKey<F>) {
  const demand = Atom.make((get) => {
    const host = get(mateFeedReadsAtom);
    if (host !== null) get.onObserved(() => host.hold(key));
    return host;
  });
  return Atom.make((get): MateFeedReading<MateFeedValues[F]> => {
    const host = get(demand);
    if (host === null) return { state: "unread", waitingFor: "mate-session" };
    return get(host.data.project(mateFeed(key.family), key));
  });
}
/** The Mate's shown crew's feed (`{}`): its crew at work, else its first that stands. */
const shownCrewFeed = Atom.family((environmentId: string) =>
  mateFeedAtom({ family: "mateCrew", environmentId, input: {} }),
);
const ownCrewFeed = Atom.family((environmentId: string) =>
  Atom.family((crewId: string) =>
    mateFeedAtom({ family: "mateCrew", environmentId, input: { crewId } }),
  ),
);

/**
 * A crew's feed, `""` the Mate's shown crew, with one subscription per crew on the wire. A reader
 * of a named crew reads the shown feed while that feed's frames are of its crew, and its crew's
 * own feed only while the shown feed shows another; until the shown feed answers it waits on it.
 * When the shown feed moves to another crew, the reader keeps its crew's last frame until its own
 * feed answers: what its own feed said before the shown one took over is older, and never read again.
 */
export const crewFeedAtom = Atom.family((environmentId: string) =>
  Atom.family((crewId: string) =>
    crewId === ""
      ? shownCrewFeed(environmentId)
      : Atom.make((get): MateFeedReading<MateFeedValues["mateCrew"]> => {
          const shown = get(shownCrewFeed(environmentId));
          if (shown.state !== "known" || shown.value.crewId === crewId) return shown;
          const own = get(ownCrewFeed(environmentId)(crewId));
          const before = Option.getOrUndefined(
            get.self<MateFeedReading<MateFeedValues["mateCrew"]>>(),
          );
          if (before?.state !== "known" || before.value.crewId !== crewId) return own;
          return own.state !== "known" || isNewerCrewFrame(crewFrameMark(own.value), before.value)
            ? before
            : own;
        }),
  ),
);

export function mateFeedAsyncAtom<F extends MateFeedFamily>(key: MateFeedKey<F>) {
  const source = mateFeedAtom(key);
  // Refresh invalidates this registry-owned node; ordinary reads and account changes do not retry.
  const retry = Atom.make((get) => {
    if (Option.isSome(get.self())) get.once(mateFeedReadsAtom)?.retry(key);
  });
  return Atom.readable(
    (
      get,
    ): AsyncResult.AsyncResult<MateFeedValues[F], unknown> & {
      readonly read: MateFeedReading<MateFeedValues[F]>;
    } => {
      get(retry);
      const read = get(source);
      let result: AsyncResult.AsyncResult<MateFeedValues[F], MateFeedReadFailed>;
      switch (read.state) {
        case "known": {
          const freshness = read.freshness;
          if (freshness.kind === "stale" && freshness.reason.kind === "revalidation-failed") {
            const failure = mateFeedFailure(freshness.reason);
            result = AsyncResult.fail(failure, {
              previousSuccess: Option.some(AsyncResult.success(read.value)),
            });
          } else {
            result = AsyncResult.success(read.value, {
              waiting: freshness.kind !== "live" && freshness.kind !== "settled",
            });
          }
          break;
        }
        case "failed":
          result = AsyncResult.fail(mateFeedFailure(read.failure));
          break;
        default:
          result = AsyncResult.initial(true);
      }
      return Object.assign(result, { read });
    },
    (refresh) => refresh(retry),
  );
}

/** A feed read that failed; `cut`: no answer came (the Mate or the connection went, or time ran out). */
export class MateFeedReadFailed extends Schema.TaggedError<MateFeedReadFailed>()(
  "MateFeedReadFailed",
  { message: Schema.String, cut: Schema.Boolean },
) {}
function mateFeedFailure(failure: FailureReason | StaleReason): MateFeedReadFailed {
  if (failure.kind === "revalidation-failed") failure = failure.failure;
  if (
    failure.kind === "source-recovering" ||
    failure.kind === "invalidated" ||
    failure.kind === "superseded"
  )
    return new MateFeedReadFailed({
      message: "A current Mate answer is not available.",
      cut: true,
    });
  return new MateFeedReadFailed({
    message:
      failure.kind === "refused"
        ? failure.words
        : failure.kind === "transport" || failure.kind === "malformed"
          ? failure.detail
          : "The Mate could not report this detail.",
    cut: failure.kind === "transport" || failure.kind === "offline" || failure.kind === "timeout",
  });
}
/**
 * A person's press reading the Mate through the same demanded family: the person's again, so it
 * asks the Mate again over a refusal the feed keeps (`retry`), and answers with what that asking
 * got, never with what the feed held while it asked.
 */
export function readMateFeed<F extends MateFeedFamily>(
  registry: AtomRegistry.AtomRegistry,
  key: MateFeedKey<F>,
) {
  return Effect.scoped(
    Effect.gen(function* () {
      const host = registry.get(mateFeedReadsAtom);
      if (host === null)
        return yield* Effect.fail(
          new MateFeedReadFailed({ message: "The account is not ready.", cut: false }),
        );
      const release = host.hold(key);
      yield* Effect.addFinalizer(() => Effect.sync(release));
      host.retry(key);
      let unlisten = () => {};
      let unlistenClose = () => {};
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          unlisten();
          unlistenClose();
        }),
      );
      return yield* Effect.callback<MateFeedValues[F], MateFeedReadFailed>((resume) => {
        unlistenClose = host.onClose(() =>
          resume(
            Effect.fail(
              new MateFeedReadFailed({ message: "This account has closed.", cut: false }),
            ),
          ),
        );
        const atom = host.data.project(mateFeed(key.family), key);
        unlisten = registry.subscribe(
          atom,
          (read) => {
            const phase = read.evidence?.stream.phase;
            // Its own asking is under way: a refusal or value held from before is no answer.
            if (phase === "connecting" || phase === "baselining") return;
            // A feed read once answers settled; a realtime feed's current value is live.
            if (
              read.state === "known" &&
              (read.freshness.kind === "settled" || read.freshness.kind === "live")
            )
              resume(Effect.succeed(read.value));
            else if (read.state === "failed") resume(Effect.fail(mateFeedFailure(read.failure)));
            else if (read.state === "known" && read.freshness.kind === "stale")
              resume(Effect.fail(mateFeedFailure(read.freshness.reason)));
          },
          { immediate: true },
        );
        return Effect.sync(() => {
          unlisten();
          unlistenClose();
        });
      });
    }),
  );
}
