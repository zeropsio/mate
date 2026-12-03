import { displayChangeTitle, PHASE_WORDS } from "@t3tools/client-runtime/zerops";
import { ChevronLeft } from "lucide-react";

import { Button } from "~/components/ui/button";
import { PageHeader } from "~/components/ui/page-header";
import type { WorkReference, WorkTab } from "~/rightPanelStore";

import { taskHolderWords } from "../board/taskLife.logic";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { WorkRow } from "./work.logic";

export function WorkDetail({
  tab,
  work,
  row,
  mateOf,
  onBack,
}: {
  readonly tab: WorkTab;
  readonly work: WorkReference;
  readonly row: Extract<WorkRow, { kind: "change" }> | undefined;
  readonly mateOf: BoardChangeMateOf;
  readonly onBack: () => void;
}) {
  const mate = row === undefined ? undefined : mateOf(row.change.pull.mateProjectId);
  const whose =
    (row?.task == null ? null : taskHolderWords(row.task, mate?.name ?? null)) ??
    mate?.name ??
    row?.change.who;
  return (
    <PageHeader
      placeholder={row === undefined}
      size="panel"
      title={
        row === undefined
          ? `${work.repository} #${work.number}`
          : displayChangeTitle(row.change.pull)
      }
      summary={row === undefined ? undefined : row.change.numberLabel}
      line={whose}
      trail={
        <Button className="self-start" onClick={onBack} size="sm" variant="ghost">
          <ChevronLeft aria-hidden="true" />
          {PHASE_WORDS[tab]}
        </Button>
      }
    />
  );
}
