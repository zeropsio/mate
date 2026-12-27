/**
 * Whether a copy the crew couldn't read reads again. Nothing tells the Mate that a mount came back
 * or that git opens a repository again, so while a crewmate's row says its copy can't be read
 * (`copyUnreadRowId`) the Mate looks, once a minute, and only looks: the crew hears of a copy that
 * reads, or can't be read for another reason than its row says (`CopyReads`), and sweeps it then.
 * A copy still unread for the same reason writes nothing down.
 *
 * @module crew/engine/copyLook
 */
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";

import type { CrewInput } from "./command.ts";
import type { CrewInputUnrecorded } from "./CrewObserver.ts";
import {
  copyUnreadRowId,
  copyUnreadWords,
  unreadCopies,
  type CopyUnreadCause,
  type CrewState,
} from "./state.ts";

const LOOK_EVERY = Duration.minutes(1);
/** A copy that reads while its sweep fails all the same is asked again ever more slowly, up to this. */
const MOST_BETWEEN_ASKS = Duration.toMillis(Duration.minutes(30));

export interface CopyLookInputs {
  readonly crewState: Effect.Effect<CrewState>;
  /** What stands of a crewmate's copy on `host` now, `unknown` where nothing answered; it never writes. */
  readonly look: (
    host: string,
    handle: string,
  ) => Effect.Effect<"reads" | "unknown" | Exclude<CopyUnreadCause, "failed">>;
  readonly tell: (input: CrewInput, commandId: string) => Effect.Effect<void, CrewInputUnrecorded>;
}

/** Looks in the caller's scope for as long as it stands. */
export const lookAtUnreadCopies = (
  inputs: CopyLookInputs,
): Effect.Effect<void, never, Scope.Scope> => {
  const asked = new Map<string, { readonly wait: number; readonly from: number }>();
  const look = Effect.gen(function* () {
    const unread = unreadCopies(yield* inputs.crewState);
    const now = yield* Clock.currentTimeMillis;
    const due = unread.filter(({ handle }) => (asked.get(handle)?.from ?? 0) <= now);
    for (const { host, handle } of due) {
      const found = yield* inputs.look(host, handle);
      if (found === "unknown") continue;
      const said = (yield* inputs.crewState).attention.find(
        (row) => row.id === copyUnreadRowId(handle),
      );
      if (found !== "reads" && said?.text === copyUnreadWords(host, found)) continue;
      const wait = Math.min((asked.get(handle)?.wait ?? 30_000) * 2, MOST_BETWEEN_ASKS);
      asked.set(handle, { wait, from: now + wait });
      yield* inputs.tell({ _tag: "CopyReads", handle }, `copy-reads:${handle}:${now}`);
    }
    // One whose row went reads: should it be unread again, it is asked at once.
    const rows = new Set((yield* inputs.crewState).attention.map((row) => row.id));
    for (const handle of asked.keys()) {
      if (!rows.has(copyUnreadRowId(handle))) asked.delete(handle);
    }
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.logWarning("crew: an unread copy could not be looked at", cause),
    ),
  );
  return Effect.sleep(LOOK_EVERY).pipe(
    Effect.andThen(look),
    Effect.forever,
    Effect.forkScoped,
    Effect.asVoid,
  );
};
