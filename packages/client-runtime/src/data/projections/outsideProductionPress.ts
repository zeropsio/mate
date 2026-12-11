/**
 * Where the person's last press on an application's outside production stands, read off its
 * operation record: saying it or taking it back while HQ is asked, or refused in plain words. Each
 * press goes under the next attempt's request id, so a reload, another tab or a fixture reads the
 * same press the page sent.
 *
 * @module data/projections/outsideProductionPress
 */
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { operationProgress } from "./operation.ts";

/** Save or No longer true, as pressed: none under way, under way, or refused in plain words. */
export type OutsidePress =
  | { readonly kind: "idle" }
  | { readonly kind: "saving"; readonly lifting: boolean }
  | { readonly kind: "refused"; readonly words: string };

export interface OutsideProductionPress {
  /** The last press's request id; `null` before the first. */
  readonly last: string | null;
  /** The request id the next press is recorded under. */
  readonly next: string;
  readonly press: OutsidePress;
}

/** What a stopped press says where HQ gave no words: its answer was lost, or no longer followed. */
const UNANSWERED = "HQ isn't answering. Check Production here when it returns.";

const requestIdOf = (orgId: string, appId: string, attempt: number) =>
  `outside-production/${encodeURIComponent(orgId)}/${encodeURIComponent(appId)}/${attempt}`;

export const outsideProductionPress: Projection<
  { readonly orgId: string; readonly appId: string },
  OutsideProductionPress
> = {
  name: "outsideProductionPress",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  equals: sameValue,
  derive: (read, { orgId, appId }) => {
    let attempt = 1;
    while (read.operation(requestIdOf(orgId, appId, attempt)) !== undefined) attempt++;
    const next = requestIdOf(orgId, appId, attempt);
    if (attempt === 1) return { last: null, next, press: { kind: "idle" } };
    const last = requestIdOf(orgId, appId, attempt - 1);
    const refused = (words: string): OutsideProductionPress => ({
      last,
      next,
      press: { kind: "refused", words },
    });
    const progress = read.derived(operationProgress, last);
    switch (progress.stage) {
      case "refused":
        return refused(progress.reason);
      case "unsent":
        return refused(progress.reason ?? UNANSWERED);
      case "uncertain":
        return refused(UNANSWERED);
      case "unresolved":
        return refused(progress.reason ?? UNANSWERED);
      case "done":
        return progress.outcome === "succeeded"
          ? { last, next, press: { kind: "idle" } }
          : refused(progress.reason ?? "HQ did not take this change.");
      default: {
        const intent = read.operation(last)?.intent;
        const lifting = intent?.kind === "set-outside-production" && intent.outside === null;
        return { last, next, press: { kind: "saving", lifting } };
      }
    }
  },
};
