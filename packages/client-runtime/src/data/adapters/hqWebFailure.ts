import type { ExchangeFailure } from "../../zerops/environments/environmentMachine.ts";
import type { HqApi, WebFailureKind, WebRenderFailure } from "../../zerops/hq/client.ts";

export type { WebFailureKind } from "../../zerops/hq/client.ts";

/** Only failures that leave the Mate unopened are reported; refusals have their own words. */
export function webFailureKindOf(failure: ExchangeFailure): WebFailureKind | null {
  if (failure.class !== "retryable") return null;
  const kind = failure.cause.kind;
  return kind === "descriptor-unreachable" || kind === "identity-failed" ? kind : null;
}

/** Mate opening reports reset when the Mate opens. Render reports last for the page. */
export function webFailureReporter(hqOf: (orgId: string) => Pick<HqApi, "webFailure"> | null) {
  const reported = new Map<string, Set<WebFailureKind>>();
  const reportedRenders = new Set<string>();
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
    renderFailed(
      orgId: string,
      { surface, error, projectId }: Omit<WebRenderFailure, "error"> & { readonly error: unknown },
    ): void {
      send(orgId, () => {
        const message =
          error instanceof Error ? error.message : typeof error === "string" ? error : "";
        const firstLine = message.match(/^[^\r\n]{1,200}/u)?.[0].replaceAll("\0", "\uFFFD");
        const line = firstLine ?? "Unknown render error";
        const key = JSON.stringify([surface, line]);
        if (reportedRenders.has(key)) return null;
        reportedRenders.add(key);
        return { kind: "render-failed", projectId, surface, error: line };
      });
    },
  };
}
