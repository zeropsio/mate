import { Dot } from "~/components/ui/dot";
import { Row } from "~/components/ui/row";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { BoardFace } from "~/zerops/useBoardTasks";

import { MateFace } from "../primitives";
import type { WorkRowLineModel } from "./work.logic";

export function WorkRowLine({ owner, words, time, tone }: WorkRowLineModel) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {owner === undefined ? null : <span className="truncate">{owner}</span>}
      {words === undefined ? null : (
        <>
          {owner === undefined ? null : <span aria-hidden="true">·</span>}
          {tone === "busy" ? <Spinner aria-hidden="true" size="xs" tone="busy" /> : null}
          {tone === "failed" ? <Dot tone="danger" /> : null}
          <Text truncate variant={tone === "failed" ? "error" : "meta"}>
            {words}
          </Text>
        </>
      )}
      {time === undefined ? null : (
        <span className="shrink-0">
          {owner === undefined && words === undefined ? "" : "· "}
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
  onOpen,
}: {
  readonly title: string;
  readonly number: string | undefined;
  readonly mate: Pick<BoardFace, "shape" | "tint"> | undefined;
  readonly line: WorkRowLineModel;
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
    line: <WorkRowLine {...line} />,
    meta: number,
    title,
  };
  if (onOpen === undefined) return <Row {...row} data-slot-work="row" />;
  return (
    <Row
      {...row}
      data-slot-work="row"
      pressable
      render={<button onClick={onOpen} type="button" />}
    />
  );
}
