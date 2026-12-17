import type { AppAddress, PreviewSleep } from "@t3tools/client-runtime/data/projections/place";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { usePreviewWake } from "./usePreviewWake";

/**
 * An asleep preview or Draft its Mate wakes, where its page would load (the Browser, a Draft's
 * pane): opening it wakes it, and its page loads once its run says it runs (`usePreviewWake`). A
 * refusal, or a wake that has not woken it in its time, is said with Try again. Waking… counts how
 * long the wake has taken, as zcp's starting page goes on counting.
 */
export function PreviewWake({
  address,
  appId,
}: {
  readonly address: AppAddress & { readonly sleep: PreviewSleep };
  readonly appId: string | undefined;
}) {
  const { view, again } = usePreviewWake(appId, address);
  if (view.kind === "open") return null;
  const waking = view.kind === "wake" || view.kind === "waking";
  return (
    <EmptyState
      action={
        waking ? undefined : (
          <Button onClick={again} size="sm" variant="secondary">
            Try again
          </Button>
        )
      }
      data-mate-browser-state={view.kind}
      role="status"
      size="page"
      title={waking ? "Waking…" : "Asleep"}
    >
      {view.kind === "waking" ? (
        <>
          <span className="block">{address.tab} was asleep. It opens here once it runs.</span>
          {view.elapsed === undefined ? null : (
            <span className="block tabular-nums" data-mate-wake-elapsed="">
              {view.elapsed}
            </span>
          )}
        </>
      ) : waking ? (
        `${address.tab} was asleep. It opens here once it runs.`
      ) : view.kind === "refused" ? (
        view.reason
      ) : (
        `${address.tab} hasn't woken yet.`
      )}
    </EmptyState>
  );
}
