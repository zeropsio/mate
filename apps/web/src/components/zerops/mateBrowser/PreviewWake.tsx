import type { AppAddress, PreviewSleep } from "@t3tools/client-runtime/data/projections/place";

import { MoonIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { EmptyMedia, EmptyState } from "~/components/ui/empty";
import { Spinner } from "~/components/ui/spinner";
import { usePreviewWake } from "./usePreviewWake";

/**
 * An asleep preview or Draft its Mate wakes, where its page would load (the Browser, a Draft's
 * pane): opening it wakes it, and its page loads once its run says it runs (`usePreviewWake`). A
 * refusal, or a wake that has not woken it in its time, is said with Try again. Waking… counts how
 * long the wake has taken, as zcp's starting page goes on counting. Its mark is the busy spinner
 * the conversation's running rows wear while it wakes, and a quiet moon once it rests asleep.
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
      mark={
        <EmptyMedia className="mb-0" variant="icon">
          {waking ? (
            <Spinner aria-hidden="true" role="presentation" tone="busy" />
          ) : (
            <MoonIcon aria-hidden="true" className="text-muted-foreground" />
          )}
        </EmptyMedia>
      }
      role="status"
      size="page"
      title={waking ? "Waking…" : "Asleep"}
    >
      {view.kind === "waking" ? (
        <>
          <span className="block">{address.tab} was asleep. It opens here once it runs.</span>
          {view.elapsed === undefined ? null : (
            <span className="mt-1 block text-caption tabular-nums" data-mate-wake-elapsed="">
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
