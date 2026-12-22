import type { ExchangeFailure } from "../../zerops/environments/environmentMachine.ts";
import type { BrowserError, HqApi, WebFailureKind } from "../../zerops/hq/client.ts";

export type { BrowserError, WebFailureKind } from "../../zerops/hq/client.ts";

/** Only failures that leave the Mate unopened are reported; refusals have their own words. */
export function webFailureKindOf(failure: ExchangeFailure): WebFailureKind | null {
  if (failure.class !== "retryable") return null;
  const kind = failure.cause.kind;
  return kind === "descriptor-unreachable" || kind === "identity-failed" ? kind : null;
}

/** Mate opening reports reset when the Mate opens; the page bounds what it tells of its errors. */
export function webFailureReporter(hqOf: (orgId: string) => Pick<HqApi, "webFailure"> | null) {
  const reported = new Map<string, Set<WebFailureKind>>();
  const keyOf = (mate: { readonly orgId: string; readonly projectId: string }) =>
    JSON.stringify([mate.orgId, mate.projectId]);

  const send = (orgId: string, prepare: () => Parameters<HqApi["webFailure"]>[0] | null): void => {
    try {
      const hq = hqOf(orgId);
      if (hq === null) return;
      const report = prepare();
      if (report !== null) void hq.webFailure(report).catch(() => {});
    } catch {
      // Reporting is evidence only and cannot affect the page.
    }
  };

  return {
    failed(
      mate: { readonly orgId: string; readonly projectId: string },
      kind: WebFailureKind,
    ): void {
      send(mate.orgId, () => {
        const key = keyOf(mate);
        const kinds = reported.get(key) ?? new Set<WebFailureKind>();
        if (kinds.has(kind)) return null;
        kinds.add(kind);
        reported.set(key, kinds);
        return { projectId: mate.projectId, kind };
      });
    },
    opened(mate: { readonly orgId: string; readonly projectId: string }): void {
      reported.delete(keyOf(mate));
    },
    browserError(orgId: string, error: BrowserError): void {
      send(orgId, () => ({ kind: "browser-error", ...error }));
    },
  };
}
