import { Failure } from "~/components/ui/failure";

import { Card } from "../../ui/card";
import { MateFace } from "../primitives";
import { ChangeList, ChangeRow } from "../system/ChangeRow";
import { changeRowLine } from "../system/ChangeRow.logic";
import { ProjectLine } from "../system/ProjectLine";
import type { OpenLineChange } from "../system/ProjectLineParts";
import type { ProjectLineView } from "../system/projectLine.logic";
import { lineChangeKey } from "../system/projectLine.logic";
import type { BoardChangeMateOf, BoardChangeOverview, BoardChangeRow } from "./boardChanges.logic";

export interface BoardChangesView {
  readonly sections: BoardChangeOverview;
  readonly line: ProjectLineView;
  readonly failure?: string | undefined;
  readonly mateOf: BoardChangeMateOf;
  readonly onOpenChange: OpenLineChange;
}

export function BoardChangeStrip({ changes }: { readonly changes: BoardChangesView }) {
  return (
    <Card>
      <ProjectLine
        held={changes.sections.track === undefined && changes.failure === undefined}
        onOpenChange={changes.onOpenChange}
        view={changes.line}
      />
      {changes.failure === undefined ? null : (
        <div className="px-4.5 pb-3">
          <Failure cause={changes.failure} role="alert" size="line" />
        </div>
      )}
    </Card>
  );
}

export function BoardChangeRows({
  changes,
  rows,
}: {
  readonly changes: BoardChangesView;
  readonly rows: ReadonlyArray<BoardChangeRow>;
}) {
  return (
    <ChangeList look="flush" page>
      {rows.map(({ pull, words, press }) => {
        const mate = changes.mateOf(pull.mateProjectId);
        return (
          <ChangeRow
            at={pull.updatedAt}
            face={
              mate === undefined ? undefined : (
                <MateFace shape={mate.shape} size={20} state="idle" tint={mate.tint ?? "slate"} />
              )
            }
            key={lineChangeKey(pull)}
            line={words === undefined ? mate?.name : changeRowLine(mate?.name, words)}
            onOpen={(from) => changes.onOpenChange(pull, from)}
            open
            pull={pull}
            reviewAction={press}
          />
        );
      })}
    </ChangeList>
  );
}
