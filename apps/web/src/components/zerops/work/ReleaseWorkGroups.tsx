import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { SectionHeader } from "~/components/ui/section";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { releaseWorkGroups, releaseWorkWindow, type ReleaseWork } from "./releaseWork.logic";

export function ReleaseWorkGroups<Row extends ReleaseWork>({
  rows,
  renderRows,
}: {
  readonly rows: ReadonlyArray<Row>;
  readonly renderRows: (rows: ReadonlyArray<Row>) => ReactNode;
}) {
  const reader = useZeropsSessionOptional()?.user?.id;
  const groups = releaseWorkGroups(rows, reader);
  if (groups.length === 0) return <ReleaseWorkList renderRows={renderRows} rows={rows} />;
  return (
    <div className="grid gap-1">
      {groups.map((group) => (
        <Collapsible defaultOpen={group.open} key={group.key}>
          <SectionHeader
            count={group.rows.length}
            folds
            level={3}
            size="panel"
            title={group.label}
          />
          <CollapsiblePanel>
            <ReleaseWorkList renderRows={renderRows} rows={group.rows} />
          </CollapsiblePanel>
        </Collapsible>
      ))}
    </div>
  );
}

function ReleaseWorkList<Row>({
  rows,
  renderRows,
}: {
  readonly rows: ReadonlyArray<Row>;
  readonly renderRows: (rows: ReadonlyArray<Row>) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const list = releaseWorkWindow(rows, expanded);
  return (
    <>
      {renderRows(list.rows)}
      {list.hidden === 0 ? null : (
        <Button
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          size="xs"
          variant="ghost-muted"
        >
          {expanded ? "Show fewer" : `Show all ${rows.length}`}
        </Button>
      )}
    </>
  );
}
