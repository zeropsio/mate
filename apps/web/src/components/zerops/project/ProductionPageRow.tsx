/**
 * Production's row on the project page while it is not live there, or a Put live runs: one of its
 * places' rows (`PageRow`): Production (Put live beside production's own row), how it stands beside
 * it after its mark, none where it is simply not live yet (under it on a phone), and its slot's press or reason before the
 * row's end, under its words on a phone (`productionRowParts`). Under way, waiting on its maker
 * or stopped, the whole row opens the sheet.
 */
import { PageRow, RowOpens } from "~/components/settingsNext/pageRows";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import type { useProductionSlot } from "~/zerops/putLive";
import { PRODUCTION_SLOT_WORDS as WORDS } from "~/zerops/putLive.logic";

import { productionRowParts, type ProductionRowViewProps } from "../ProductionRow";

/** Production's row, its presses wired: each opens the sheet or the release's review. */
export function ProductionPageRow({
  slot,
  beside,
}: {
  readonly slot: ReturnType<typeof useProductionSlot>;
  /** It stands beside production's own row (`productionRowsOf`): it names the run. */
  readonly beside: boolean;
}) {
  return (
    <ProductionPageRowView
      beside={beside}
      continuing={slot.continuing}
      elsewhere={slot.elsewhere}
      onContinue={slot.onContinue}
      onOpen={slot.onOpen}
      onReview={slot.onReview}
      slot={slot.slot}
    />
  );
}

export function ProductionPageRowView(props: ProductionRowViewProps) {
  const { slot, beside = false, onOpen } = props;
  const { view, opens } = productionRowParts(props, true);
  const phone = useIsMobile();
  const busy = slot.kind === "run" || slot.kind === "removing";
  const words = (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-2",
        busy ? "text-status-busy-text" : "text-muted-foreground",
      )}
    >
      {view.words === WORDS.notLive ? null : view.mark}
      {view.words}
    </span>
  );
  return (
    <div data-zerops-place="production" data-zerops-production-slot={slot.kind}>
      <PageRow
        badges={phone ? undefined : words}
        end={opens ? <RowOpens /> : undefined}
        fix={
          view.end === null ? undefined : (
            <span className="flex min-w-0 items-center gap-2">{view.end}</span>
          )
        }
        line={phone ? words : undefined}
        onPress={opens ? onOpen : undefined}
        title={beside ? WORDS.putLive : "Production"}
      />
    </div>
  );
}
