import { WORK_GROUP_WORDS } from "@t3tools/client-runtime/zerops";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import type { WorkSelection } from "~/rightPanelStore";

import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { BoardView } from "../projectAutomation/boardView";
import {
  workGroups,
  workRowLine,
  workRowWindow,
  type WorkGroup,
  type WorkRow as WorkEntry,
} from "./work.logic";
import { WorkRow } from "./WorkRow";
import { WorkGroupHead } from "./WorkGroupHead";

const noWorkRows: ReadonlyArray<WorkEntry> = [];

interface WorkListContext {
  readonly faceOf?: BoardView["faceOf"];
  readonly mateOf: BoardChangeMateOf;
  readonly currentWorkKey?: string | undefined;
  readonly onOpen: (work: WorkSelection, row: WorkEntry) => void;
}

export function WorkRows({
  rows,
  faceOf,
  mateOf,
  currentWorkKey,
  onOpen,
}: WorkListContext & { readonly rows: ReadonlyArray<WorkEntry> }) {
  if (rows.length === 0) return null;
  return (
    <ul className="m-0 list-none p-0">
      {rows.map((row) => {
        const { change, task, mateProjectId } = row;
        const mate =
          row.holder === null || mateProjectId === undefined
            ? undefined
            : (faceOf?.(mateProjectId) ?? mateOf(mateProjectId));
        const open =
          change !== null
            ? () => onOpen({ repository: change.repo, number: change.number }, row)
            : task === null
              ? undefined
              : () => onOpen({ taskId: task }, row);
        return (
          <li key={row.key}>
            <WorkRow
              current={currentWorkKey === row.key}
              line={workRowLine(row)}
              mate={
                mate === undefined ? undefined : { shape: mate.shape, tint: mate.tint ?? "slate" }
              }
              number={change === null ? undefined : `#${change.number}`}
              onOpen={open}
              title={row.title}
            />
          </li>
        );
      })}
    </ul>
  );
}

export function WorkGroupSection({
  group,
  action,
  nested = false,
  showAll = false,
  ...context
}: WorkListContext & {
  readonly group: WorkGroup;
  readonly action?: ReactNode;
  readonly nested?: boolean;
  readonly showAll?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const { rows, more } = workRowWindow(group.rows, expanded);
  const head = (
    <WorkGroupHead action={action} count={group.rows.length} group={group} nested={nested} />
  );
  const contents =
    group.holders === undefined ? (
      <>
        <WorkRows {...context} rows={rows} />
        {more > 0 ? (
          <Button
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            size="sm"
            variant="link"
          >
            {expanded
              ? "Show less"
              : showAll
                ? `Show all ${group.rows.length}`
                : `Show ${more} more`}
          </Button>
        ) : null}
      </>
    ) : (
      group.holders.map((holder) => (
        <WorkGroupSection {...context} group={holder} key={holder.key} nested />
      ))
    );
  return group.fold === undefined ? (
    <section>
      {head}
      {contents}
    </section>
  ) : (
    <Collapsible defaultOpen={group.fold === "open"}>
      {head}
      <CollapsiblePanel>{contents}</CollapsiblePanel>
    </Collapsible>
  );
}

export function WorkList({
  rows,
  notStarted = noWorkRows,
  batch,
  ...context
}: WorkListContext & {
  readonly rows: ReadonlyArray<WorkEntry>;
  readonly notStarted?: ReadonlyArray<WorkEntry>;
  readonly batch?:
    | { readonly preferred: "waits" | "checking" | "merging"; readonly action: ReactNode }
    | undefined;
}) {
  const groups = workGroups(rows, notStarted);
  const head =
    batch === undefined
      ? undefined
      : (groups.find(({ key }) => key === batch.preferred) ??
        groups.find(({ key }) => key === "waits") ??
        groups[0]);
  if (groups.length === 0 && batch !== undefined) {
    return (
      <WorkGroupHead
        action={batch.action}
        group={{ key: batch.preferred, label: WORK_GROUP_WORDS[batch.preferred] }}
      />
    );
  }
  return groups.map((group) => (
    <WorkGroupSection
      {...context}
      action={group === head ? batch?.action : undefined}
      group={group}
      key={group.key}
    />
  ));
}
