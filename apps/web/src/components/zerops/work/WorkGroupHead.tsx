import type { ReactNode } from "react";

import { SectionHeader } from "~/components/ui/section";

import { ChangeGlyph } from "../board/ChangeGlyph";
import type { WorkGroup } from "./work.logic";

export function WorkGroupHead({
  group,
  count,
  id,
  action,
  nested = false,
}: {
  readonly group: Pick<WorkGroup, "key" | "label" | "fold">;
  readonly count?: number | undefined;
  readonly id?: string;
  readonly action?: ReactNode;
  readonly nested?: boolean;
}) {
  const folds = group.fold !== undefined;
  return (
    <div
      className={folds ? "relative ps-8 pe-2.5" : "relative ps-13.5 pe-2.5"}
      data-work-group={group.key}
    >
      <SectionHeader
        action={action}
        count={count || undefined}
        folds={folds}
        id={id}
        level={nested ? 3 : 2}
        size="panel"
        title={
          group.key === "waits" ? (
            <span>
              <ChangeGlyph className="absolute start-5 top-1/2 size-3 -translate-y-1/2 text-primary" />
              {group.label}
            </span>
          ) : (
            group.label
          )
        }
      />
    </div>
  );
}
