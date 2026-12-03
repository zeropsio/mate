import { WORK_CONVERSATION_WORDS } from "@t3tools/client-runtime/zerops";

import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import type { BoardFace } from "~/zerops/useBoardTasks";

import { MateFace } from "../primitives";
import { ActivityLine } from "./ActivityLine";
import type { WorkRowLineModel } from "./work.logic";

export function WorkRowLine({
  owner,
  words,
  time,
  activity,
  current,
}: WorkRowLineModel & { readonly current?: boolean }) {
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
        <span className="shrink-0">
          {owner === undefined && words === undefined && activity === undefined ? "" : "· "}
          {time}
        </span>
      )}
      {current !== true ? null : (
        <span className="shrink-0 text-primary" data-work-conversation-mark>
          {owner === undefined &&
          words === undefined &&
          activity === undefined &&
          time === undefined
            ? ""
            : "· "}
          {WORK_CONVERSATION_WORDS.current}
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
  onOpen,
}: {
  readonly title: string;
  readonly number: string | undefined;
  readonly mate: Pick<BoardFace, "shape" | "tint"> | undefined;
  readonly line: WorkRowLineModel;
  readonly current?: boolean;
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
        <MateFace shape={mate.shape} size={24} state="idle" tint={mate.tint} />
      ),
    line: <WorkRowLine {...line} current={current ?? false} />,
    meta: number,
    title,
  };
  if (onOpen === undefined) return <Row {...row} data-slot-work="row" />;
  return (
    <Row
      {...row}
      aria-current={current || undefined}
      data-slot-work="row"
      pressable
      render={<button onClick={onOpen} type="button" />}
    />
  );
}
