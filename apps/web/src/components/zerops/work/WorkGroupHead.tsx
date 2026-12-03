import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { SectionHeader } from "~/components/ui/section";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { ActivityLine } from "./ActivityLine";
import type { workBatchBar, WorkBatchControl } from "./workBatch.logic";
import type { WorkBarIntent } from "./workBar.logic";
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

export function WorkBatchPress({
  offer,
  onPress,
}: {
  readonly offer: NonNullable<ReturnType<typeof workBatchBar>>;
  readonly onPress: (intent: WorkBarIntent<WorkBatchControl>) => void;
}) {
  const [press] = offer.presses;
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      {offer.activity !== undefined ? (
        <span className="min-w-0" role="status">
          <ActivityLine activity={offer.activity} />
        </span>
      ) : offer.state === "" ? null : (
        <Text
          role="status"
          title={offer.reason}
          variant={offer.tone === "failed" ? "error" : "meta"}
        >
          {offer.state}
        </Text>
      )}
      {press === undefined ? null : (
        <Button
          disabled={offer.blocked}
          onClick={() => onPress({ kind: "press", action: press.action })}
          size="xs"
          variant={press.action === "stop" ? "secondary" : "primary"}
        >
          {press.label}
        </Button>
      )}
    </div>
  );
}
