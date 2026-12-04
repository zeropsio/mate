import { workStep, type WorkStepApp } from "@t3tools/client-runtime/zerops/work/workStep";
import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { WORK_CONVERSATION_WORDS } from "@t3tools/client-runtime/zerops";

import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

const noAppFacts: WorkStepApp = {};

export function WorkConversationTitle({
  app = noAppFacts,
  row,
}: {
  readonly app?: WorkStepApp;
  readonly row: AppWorkRow | undefined;
}) {
  const stateWords =
    row === undefined
      ? ""
      : workStep(row, app, { mateName: row.holderName ?? "Its Mate", person: () => undefined })
          .word;
  return (
    <Tooltip disabled={row === undefined}>
      <TooltipTrigger
        render={
          <h2
            className="flex min-w-0 items-baseline gap-1.5 overflow-hidden text-caption"
            data-work-conversation-head
          />
        }
      >
        <span className="truncate font-medium">{row?.title ?? WORK_CONVERSATION_WORDS.new}</span>
        {row?.change == null ? null : (
          <span className="shrink-0 text-muted-foreground tabular-nums">#{row.change.number}</span>
        )}
        {stateWords === "" ? null : (
          <span className="shrink-0 text-muted-foreground">· {stateWords}</span>
        )}
      </TooltipTrigger>
      {row === undefined ? null : <TooltipPopup side="bottom">{row.title}</TooltipPopup>}
    </Tooltip>
  );
}
