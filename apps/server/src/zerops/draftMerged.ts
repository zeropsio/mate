/**
 * A merged Draft wakes the conversation that handed it over once main's previews run it, so a
 * promise made at the handover ("once it's merged, I'll check every page") is kept without the
 * person asking.
 *
 * HQ's `change-ended` delivery arms one durable wake per merged Draft (`draft-merged`, keyed by
 * its application and number) in the Mate conversation whose finished handover call last named the
 * change (`isDraftHandoverCall`: open-change, describe-change; no setup change wakes anyone,
 * whoever merges it), for the principal of that call's run,
 * due at {@link MAIN_PREVIEW_BOUND_MS}. A crew's conversations are passed by: a crew lead
 * describes the Draft in a thread of its own that ends with its crew, so the Mate conversation's
 * own handover wins. Each read of zcp's runs that lists them moves the wake to now, with its word,
 * once every main's preview of its repositories runs it or failed building it. The engine owns the
 * wake. While a service needs permission, a separate note wakes the conversation once and the merge
 * wake waits without a deadline; once the person allowed it, the wake has its bound again.
 *
 * @module draftMerged
 */
import { HELD_FOR_SEND } from "../engine/domain/state.ts";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";
import { shownCallInput, isDraftHandoverCall } from "@t3tools/shared/changeHandover";
import { changeOfZcpAnswer, type HqRun } from "@t3tools/shared/hqChanges";
import type { HqMateState } from "@t3tools/shared/mateLink";

import {
  DRAFT_MERGED_WAKE,
  type ConversationId,
  type Principal,
  type RunDraft,
} from "@t3tools/contracts";

import {
  MAIN_PREVIEW_BOUND_MS,
  boundNote,
  followedMergesOf,
  mainHeadsOf,
  mainNameOf,
  mainPreviewVerdict,
  mergedDraftOf,
  settledNote,
  type MergedDraft,
} from "./draftMerged.logic.ts";

const KIND = DRAFT_MERGED_WAKE;

/** The pauses between asks of HQ's state for a merge heard while HQ does not answer it. */
const STATE_RETRY_PAUSES = [
  Duration.seconds(10),
  Duration.seconds(30),
  Duration.seconds(90),
] as const;

/** An engine refusal or store failure, as its tagged error names it. */
interface EngineFailure {
  readonly _tag: string;
}

/**
 * The engine as a merged Draft's wake reaches it (`MateEngine`'s `wake`, `wakesOf`, `wakeHeld`,
 * `finishedCalls`, `conversation`).
 */
interface DraftMergedEngine {
  readonly wake: (request: {
    readonly conversationId: ConversationId;
    readonly kind: typeof KIND;
    readonly key: string;
    readonly principal: Principal;
    readonly text: string;
    readonly dueAt: number;
    /** The merged Draft: the run the wake starts works on it (`WakeArmed.about`). */
    readonly about: RunDraft;
    readonly rearm?: true;
  }) => Effect.Effect<unknown, EngineFailure>;
  readonly wakesOf: (kind: typeof KIND) => Effect.Effect<
    ReadonlyArray<{
      readonly conversationId: ConversationId;
      readonly key: string;
      readonly principal: Principal;
      /** {@link HELD_FOR_SEND} while main waits for the person's permission. */
      readonly dueAt: number;
    }>,
    EngineFailure
  >;
  readonly wakeHeld: (kind: typeof KIND, key: string) => Effect.Effect<boolean, EngineFailure>;
  readonly finishedCalls: (naming: string) => Effect.Effect<
    ReadonlyArray<{
      readonly conversationId: ConversationId;
      readonly principal: Principal | null;
      readonly toolName: string;
      readonly shows: unknown;
      readonly resultText: string;
    }>,
    EngineFailure
  >;
  readonly conversation: (id: ConversationId) => Effect.Effect<
    | {
        readonly archived: boolean;
        readonly agent: { readonly profile: { readonly kind: string } } | null;
      }
    | undefined,
    EngineFailure
  >;
}

export interface DraftMergedOptions {
  readonly engine: DraftMergedEngine;
  /** HQ's state of the Mate as it answers now; `null` while HQ is silent. */
  readonly state: Effect.Effect<HqMateState | null>;
  /**
   * The branch each repository of application `appId` has for `main`, by name, as HQ answers now;
   * empty while HQ is silent, so a note says "main".
   */
  readonly mainBranches: (appId: string) => Effect.Effect<ReadonlyMap<string, string>>;
  /** What runs for the Mate's application, as zcp's status file says now; none while unread. */
  readonly runs: Effect.Effect<ReadonlyArray<HqRun> | undefined>;
}

export interface DraftMerged {
  /** HQ delivered change `number` merged; whether the delivery is done with (false: told again). */
  readonly merged: (number: number) => Effect.Effect<boolean>;
  /** zcp's runs may have moved: each armed Draft's wake whose main's previews settled is moved to now. */
  readonly runsChanged: Effect.Effect<void>;
}

/** A merged Draft's wake key: its application and number, as change numbers are per application. */
const keyOf = (appId: string, number: number) => `${appId}/${String(number)}`;

const draftOfKey = (
  key: string,
): { readonly appId: string; readonly number: number } | undefined => {
  const cut = key.lastIndexOf("/");
  const number = Number(key.slice(cut + 1));
  return cut <= 0 || !Number.isSafeInteger(number)
    ? undefined
    : { appId: key.slice(0, cut), number };
};

/** Whether a finished call's answer names change `number` of application `appId`. */
const namesChange = (resultText: string, appId: string, number: number): boolean => {
  let answer: unknown;
  try {
    answer = JSON.parse(resultText);
  } catch {
    return false;
  }
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return false;
  const change = changeOfZcpAnswer(answer as Readonly<Record<string, unknown>>);
  return change?.appId === appId && change.number === number;
};

/** What the observer knows while the merge still awaits a result. */
interface KnownDraft {
  readonly draft: MergedDraft;
  readonly heads: ReadonlyMap<string, string | null>;
  readonly answered: Set<string>;
}

export const makeDraftMerged = (options: DraftMergedOptions) =>
  Effect.gen(function* () {
    const { engine } = options;
    const one = yield* Semaphore.make(1);
    // After a restart the reader rebuilds each armed wake's Draft from HQ.
    const known = new Map<string, KnownDraft | "settled">();

    /** HQ's state, asked again after each pause while it does not answer; `null` after the last. */
    const stateAnswered = Effect.gen(function* () {
      for (const pause of STATE_RETRY_PAUSES) {
        const state = yield* options.state;
        if (state !== null) return state;
        yield* Effect.sleep(pause);
      }
      return yield* options.state;
    });

    /** The Mate conversation that handed change `number` over and its call's principal; none for no wake. */
    const handover = (appId: string, number: number) =>
      Effect.gen(function* () {
        const naming = `/changes/${encodeURIComponent(appId)}/${String(number)}`;
        for (const call of yield* engine.finishedCalls(naming)) {
          if (call.principal === null) continue;
          if (!isDraftHandoverCall(call.toolName, shownCallInput(call.shows))) continue;
          if (!namesChange(call.resultText, appId, number)) continue;
          const view = yield* engine.conversation(call.conversationId);
          // A crew's thread ends with its crew: the Mate conversation's own handover wins.
          if (view === undefined || view.agent?.profile.kind === "crewmate") continue;
          // Archived since it handed the Draft over: nobody waits there.
          if (view.archived) return undefined;
          return { conversationId: call.conversationId, principal: call.principal };
        }
        return undefined;
      });

    // Once the permission note fires, wakesOf no longer lists it. The merge wake still waits for the build.
    const ask = (wake: Parameters<DraftMergedEngine["wake"]>[0]) =>
      Effect.gen(function* () {
        const key = `${wake.key}/asks`;
        if (!(yield* engine.wakeHeld(KIND, key))) {
          const { rearm: _rearm, ...notice } = wake;
          yield* engine.wake({ ...notice, key });
        }
        yield* engine.wake({ ...wake, dueAt: HELD_FOR_SEND });
      });

    const arm = (state: HqMateState, number: number) =>
      one.withPermits(1)(
        Effect.gen(function* () {
          if (state.appId === null) return;
          const key = keyOf(state.appId, number);
          // One wake per merge: a delivery told again finds the wake its first telling armed.
          if (yield* engine.wakeHeld(KIND, key)) return;
          const merged = mergedDraftOf(state.changes, number);
          if (merged === undefined) return;
          const handing = yield* handover(state.appId, number);
          if (handing === undefined) return;
          const draft = {
            ...followedMergesOf(merged, state.repos),
            main: mainNameOf(merged, yield* options.mainBranches(state.appId)),
          };
          const heads = mainHeadsOf(state.repos);
          const verdict = mainPreviewVerdict(draft, heads, yield* options.runs);
          const note = settledNote(draft, verdict);
          const now = yield* Clock.currentTimeMillis;
          const wake = {
            conversationId: handing.conversationId,
            kind: KIND,
            key,
            principal: handing.principal,
            text: note ?? boundNote(draft),
            dueAt: note === undefined ? now + MAIN_PREVIEW_BOUND_MS : now,
            about: { appId: state.appId, number },
          } as const;
          const asking = verdict.kind === "asks";
          if (asking) yield* ask(wake);
          else yield* engine.wake(wake);
          known.set(
            key,
            note === undefined || asking ? { draft, heads, answered: new Set() } : "settled",
          );
        }),
      );

    const merged: DraftMerged["merged"] = (number) =>
      Effect.gen(function* () {
        // Asked outside the lane, so a silent HQ holds up no runs read.
        const state = yield* stateAnswered;
        if (state === null) return false;
        yield* arm(state, number);
        return true;
      }).pipe(
        Effect.catch((error) =>
          Effect.logWarning("A merged Draft's wake was not armed; HQ tells it again", {
            number,
            error,
          }).pipe(Effect.as(false)),
        ),
      );

    const runsChanged: DraftMerged["runsChanged"] = one
      .withPermits(1)(
        Effect.gen(function* () {
          const runs = yield* options.runs;
          // Unread runs settle nothing: the wake keeps its bound.
          if (runs === undefined) return;
          const armed = yield* engine.wakesOf(KIND);
          // A wake that fired at its bound is no longer the reader's.
          for (const key of known.keys()) {
            if (!armed.some((wake) => wake.key === key)) known.delete(key);
          }
          if (armed.length === 0) return;
          let state: HqMateState | null | undefined;
          const fromHq = (appId: string, number: number, kept: KnownDraft | undefined) =>
            Effect.gen(function* () {
              if (state === undefined) state = yield* options.state;
              if (state === null || state.appId !== appId) return "not-known" as const;
              const draft = mergedDraftOf(state.changes, number);
              // HQ lists a Mate's newest settled changes: a merge past them stays as it was known.
              if (draft === undefined)
                return kept === undefined
                  ? ("unlisted" as const)
                  : { ...kept, heads: mainHeadsOf(state.repos) };
              // Read once for a Draft: what the armed wake knew is kept.
              const name =
                kept?.draft.main ?? mainNameOf(draft, yield* options.mainBranches(appId));
              return {
                draft: { ...followedMergesOf(draft, state.repos), main: name },
                heads: mainHeadsOf(state.repos),
                answered: kept?.answered ?? new Set<string>(),
              };
            });
          for (const wake of armed) {
            const of = draftOfKey(wake.key);
            if (of === undefined) continue;
            const kept = known.get(wake.key);
            if (kept === "settled") continue;
            // A held repository's stage may have moved since (an Update, a stage delivery that
            // changes its target): its wake reads HQ again rather than what it armed with.
            let entry =
              kept !== undefined && kept.draft.held === undefined
                ? kept
                : yield* fromHq(of.appId, of.number, kept);
            if (entry === "not-known") continue;
            const now = yield* Clock.currentTimeMillis;
            const held = wake.dueAt === HELD_FOR_SEND;
            // `rearm`: a wake that fired at its bound meanwhile is never armed a second time.
            const about = {
              conversationId: wake.conversationId,
              kind: KIND,
              key: wake.key,
              principal: wake.principal,
              about: of,
              rearm: true,
            } as const;
            // The person answered: main has the bound again to build.
            const bounded = (draft: MergedDraft) =>
              engine
                .wake({ ...about, text: boundNote(draft), dueAt: now + MAIN_PREVIEW_BOUND_MS })
                .pipe(Effect.ignore);
            if (entry === "unlisted") {
              // Ten newer changes hide it from HQ's state after a restart: only its number is left.
              if (held && !runs.some((run) => run.slot === "main" && run.awaits?.length))
                yield* bounded({ number: of.number, merges: new Map() });
              continue;
            }
            let verdict = mainPreviewVerdict(entry.draft, entry.heads, runs);
            const seen = entry.answered;
            if (verdict.kind === "waiting" && verdict.unnamed.some((commit) => !seen.has(commit))) {
              const fresh = yield* fromHq(of.appId, of.number, entry);
              if (fresh === "not-known" || fresh === "unlisted") continue;
              for (const commit of verdict.unnamed) seen.add(commit);
              entry = fresh;
              verdict = mainPreviewVerdict(entry.draft, entry.heads, runs);
            }
            known.set(wake.key, entry);
            const note = settledNote(entry.draft, verdict);
            if (note === undefined) {
              if (held) yield* bounded(entry.draft);
              continue;
            }
            const request = { ...about, text: note, dueAt: now };
            if (verdict.kind === "asks") {
              if (!held) yield* ask(request).pipe(Effect.ignore);
              continue;
            }
            const rearmed = yield* engine.wake(request).pipe(Effect.isSuccess);
            if (rearmed) known.set(wake.key, "settled");
          }
        }),
      )
      .pipe(
        Effect.catch((error) =>
          Effect.logWarning(
            "Merged Drafts' main's previews were not read; the next change reads them",
            { error },
          ),
        ),
      );

    return { merged, runsChanged } satisfies DraftMerged;
  });
