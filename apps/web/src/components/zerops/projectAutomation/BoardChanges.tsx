import type { MateTintId } from "@t3tools/shared/brand";
import type { ReactNode } from "react";

import { Failure } from "~/components/ui/failure";
import { SectionHeader } from "~/components/ui/section";
import { useProjectMateActivity } from "~/zerops/useZeropsAgentActivity";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";

import { Card } from "../../ui/card";
import { MateOwnerMark } from "../MateOwnerMark";
import { MateFace } from "../primitives";
import { OWNER_ON_CARD } from "../projects/OverviewCardMate";
import { ownerMark } from "../SidebarMateRow.logic";
import { ChangeAge, ChangeList, ChangeRow } from "../system/ChangeRow";
import { changeRowLine } from "../system/ChangeRow.logic";
import { MateCard, MateCards } from "../system/MateCard";
import { ProjectLine } from "../system/ProjectLine";
import type { OpenLineChange } from "../system/ProjectLineParts";
import type { ProjectLineView } from "../system/projectLine.logic";
import { lineChangeKey } from "../system/projectLine.logic";
import type { BoardChangeOverview } from "./boardChanges.logic";

type BoardMate = {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId | undefined;
  readonly shape?: React.ComponentProps<typeof MateFace>["shape"];
  readonly owner?: string | undefined;
  readonly canOpen: boolean;
};

export interface BoardChangesView {
  readonly sections: BoardChangeOverview<BoardMate>;
  readonly line: ProjectLineView;
  readonly failure?: string | undefined;
  readonly person: (userId: string) => string | undefined;
  readonly onOpenChange: OpenLineChange;
  readonly onOpenMate: (projectId: string) => void;
}

export function BoardChangeStrip({ changes }: { readonly changes: BoardChangesView }) {
  return (
    <Card>
      <ProjectLine
        draftLegend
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

export function BoardChangeLane({
  changes,
  lane,
}: {
  readonly changes: BoardChangesView;
  readonly lane: "waiting" | "inReview";
}) {
  const { count, rows } = changes.sections[lane];
  if (count === 0) return null;
  const title = lane === "waiting" ? "Waiting on you" : "Not on main yet";
  const id = `board-changes-${lane}`;
  const mateNames = new Map(
    changes.sections.mates?.rows.map(({ mate }) => [mate.projectId, mate.name]),
  );
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1" data-board-changes={lane}>
      <SectionHeader count={count} id={id} size="panel" title={title} />
      <Card>
        <ChangeList label={title} look="flush" page>
          {rows.map(({ pull, words, press }) => (
            <ChangeRow
              at={pull.updatedAt}
              key={lineChangeKey(pull)}
              line={
                words === undefined
                  ? mateNames.get(pull.mateProjectId)
                  : changeRowLine(mateNames.get(pull.mateProjectId), words)
              }
              onOpen={(from) => changes.onOpenChange(pull, from)}
              open
              pull={pull}
              reviewAction={press}
            />
          ))}
        </ChangeList>
      </Card>
    </section>
  );
}

export function BoardMates({ changes }: { readonly changes: BoardChangesView }) {
  const mates = changes.sections.mates;
  if (mates === undefined || mates.count === 0) return null;
  const { count, rows } = mates;
  return (
    <section aria-labelledby="board-mates" className="flex min-w-0 flex-col gap-1">
      <SectionHeader count={count} id="board-mates" size="panel" title="Mates" />
      <MateCards>
        {rows.map((row) => (
          <BoardMateCard changes={changes} key={row.mate.projectId} row={row} />
        ))}
      </MateCards>
    </section>
  );
}

function BoardMateCard({
  changes,
  row: { mate, quiet, standing },
}: {
  readonly changes: BoardChangesView;
  readonly row: NonNullable<BoardChangesView["sections"]["mates"]>["rows"][number];
}) {
  const activity = useProjectMateActivity(mate.projectId);
  const facts = useHqProjectPerson(mate.projectId);
  const named = mate.owner === undefined ? undefined : changes.person(mate.owner);
  const owner = facts?.mine === true ? undefined : (facts?.owner?.name ?? named);
  const badge: ReactNode =
    owner === undefined ? null : (
      <MateOwnerMark
        className={OWNER_ON_CARD}
        seat={{
          kind: "person",
          mark: ownerMark({
            name: owner,
            initials: owner,
            avatarUrl: facts?.owner?.avatarUrl ?? null,
          }),
        }}
      />
    );
  return (
    <MateCard
      face={
        <>
          <MateFace
            shape={mate.shape}
            size={64}
            state={activity?.face ?? "sleep"}
            tint={mate.tint ?? "slate"}
          />
          {badge}
        </>
      }
      name={mate.name}
      onOpen={mate.canOpen ? () => changes.onOpenMate(mate.projectId) : undefined}
      person={changes.person}
      reading={{ text: quiet ? undefined : activity?.subject, tone: "muted", lift: undefined }}
      standing={standing}
      time={<ChangeAge at={activity?.at} />}
    />
  );
}
