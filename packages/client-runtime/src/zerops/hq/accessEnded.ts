/**
 * The client's one verdict on whether HQ ended the person's access, read by the HQ client and every
 * adapter and surface instead of comparing HQ's codes: the HQ session ended, or this scope is
 * denied to them, or neither. A code counts only on an answer HQ refused: one that passed through
 * an outage proves nothing about access.
 *
 * @module zerops/hq/accessEnded
 */
import type { HqScopeFailure } from "@t3tools/shared/hqStream";

import type { HqError } from "./client.ts";
import type { StreamOutcome } from "../outcomeClass.ts";

/** `session-ended`: HQ no longer takes the session. `scope-denied`: the person may not read this. */
type AccessEnded = "session-ended" | "scope-denied";

/** What HQ answered, as each path holds it: a call's error, a scope's frame, a stream's fault. */
type HqAnswer =
  | (Pick<HqError, "kind" | "code"> & { readonly status?: number | undefined })
  | Pick<HqScopeFailure, "disposition" | "code">
  | { readonly outcome: StreamOutcome; readonly code?: string };

/** What a person is told where HQ refuses them an application: whose it is is HQ's to keep, what to do is theirs. */
export const APP_DENIED_WORDS =
  "Your Zerops account has no access to this project. An Owner or Admin of its organization can give you access.";

/** What a person is told once HQ has refused the session the client just renewed. */
export const SESSION_REFUSED_WORDS =
  "The renewed session was refused. Try again, or sign in to Zerops again.";

const refused = (answer: HqAnswer): boolean =>
  "kind" in answer
    ? answer.kind === "refused"
    : "disposition" in answer
      ? answer.disposition === "refused"
      : answer.outcome !== "transient";

/**
 * HQ's verdict in `answer`; `null` when it says nothing about the person's access. On an
 * application's own scope (`"app"`) HQ refuses an application the person may not read as though
 * it were absent, so `app_not_found` there denies the scope.
 */
export function accessEnded(answer: HqAnswer, scope?: "app" | "mateEntries"): AccessEnded | null {
  if (!refused(answer)) return null;
  switch (answer.code) {
    case "session_required":
      return "session-ended";
    case "forbidden":
    case "chief_owner_required":
      return "scope-denied";
    case "mate_not_found":
    case "not_owner":
      return scope === "mateEntries" &&
        "status" in answer &&
        answer.status === (answer.code === "mate_not_found" ? 404 : 403)
        ? "scope-denied"
        : null;
    case "app_not_found":
      return scope === "app" ? "scope-denied" : null;
    default:
      return null;
  }
}
