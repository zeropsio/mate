import { WORK_CONVERSATION_WORDS } from "@t3tools/client-runtime/zerops";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import type { BoardFace } from "~/zerops/useBoardTasks";

import { MateFace } from "../primitives";
import { ActivityLine } from "./ActivityLine";
import type { WorkRowLineModel } from "./work.logic";

export function WorkRowLine({
  owner,
  words,
  time,
  activity,
  compact = false,
}: WorkRowLineModel & { readonly compact?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {owner === undefined ? null : <span className="truncate">{owner}</span>}
      {words === undefined && activity === undefined ? null : (
        <>
          {owner === undefined ? null : <span aria-hidden="true">·</span>}
          {activity === undefined ? (
            <Text truncate variant="meta">
              {words}
            </Text>
          ) : (
            <ActivityLine activity={activity} />
          )}
        </>
      )}
      {time === undefined ? null : (
        <span className={cn("shrink-0", compact && "max-[820px]:hidden")}>
          {owner === undefined && words === undefined && activity === undefined ? "" : "· "}
          {time}
        </span>
      )}
    </span>
  );
}

export function WorkRow({
  title,
  number,
  mate,
  line,
  current,
  compact = false,
  action,
  onOpen,
}: {
  readonly title: string;
  readonly number: string | undefined;
  readonly mate: Pick<BoardFace, "shape" | "tint"> | undefined;
  readonly line: WorkRowLineModel;
  readonly current?: boolean;
  readonly compact?: boolean;
  readonly action?: ReactNode;
  readonly onOpen?: (() => void) | undefined;
}) {
  const row = {
    lead:
      mate === undefined ? (
        <span
          aria-hidden="true"
          className="size-4 rounded-full border border-dashed border-muted-foreground"
        />
      ) : (
        <MateFace shape={mate.shape} size={compact ? 20 : 24} state="idle" tint={mate.tint} />
      ),
    line: <WorkRowLine {...line} compact={compact} />,
    meta: number,
    title,
  };
  if (!compact || onOpen === undefined) return <Row {...row} data-slot-work="row" />;
  return (
    <div className={cn("border-s-3", current ? "border-s-foreground" : "border-s-transparent")}>
      <Row
        {...row}
        control={
          <>
            {action == null ? null : <span className="relative z-10">{action}</span>}
            <Button
              aria-current={current || undefined}
              aria-label={`Open ${title}${current ? `, ${WORK_CONVERSATION_WORDS.current}` : ""}`}
              className="static after:absolute after:inset-0 pointer-coarse:after:min-h-0 pointer-coarse:after:min-w-0"
              onClick={onOpen}
              size="icon-xs"
              variant="ghost-muted"
            >
              <ChevronRightIcon aria-hidden="true" />
            </Button>
          </>
        }
        controlStays
        data-slot-work="row"
        data-work-conversation-mark={current ? "" : undefined}
        pressable
        size="xs"
      />
    </div>
  );
}
