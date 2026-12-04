import { WORK_CONVERSATION_WORDS } from "@t3tools/client-runtime/zerops";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { BoardFace } from "~/zerops/useBoardTasks";

import { MateFace } from "../primitives";
import { ActivityLine } from "./ActivityLine";
import type { WorkRowLineModel } from "./work.logic";

export function WorkRowLine({
  owner,
  words,
  wordsWrap = false,
  time,
  activity,
  note,
  noteTitle,
}: WorkRowLineModel) {
  const hasWords = owner !== undefined || words !== undefined || activity !== undefined;
  const noteText = note === undefined ? undefined : hasWords ? `· ${note}` : note;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {owner === undefined ? null : <span className="truncate">{owner}</span>}
      {words === undefined && activity === undefined ? null : (
        <>
          {owner === undefined ? null : <span aria-hidden="true">·</span>}
          {activity === undefined ? (
            <Text
              className={wordsWrap ? "wrap-anywhere" : undefined}
              truncate={!wordsWrap}
              variant="meta"
            >
              {words}
            </Text>
          ) : (
            <ActivityLine activity={activity} />
          )}
        </>
      )}
      {noteText === undefined ? null : noteTitle === undefined ? (
        <span className="shrink-0">{noteText}</span>
      ) : (
        <Tooltip>
          <TooltipTrigger render={<span className="shrink-0" />}>{noteText}</TooltipTrigger>
          <TooltipPopup>{noteTitle}</TooltipPopup>
        </Tooltip>
      )}
      {time === undefined ? null : (
        <span className="shrink-0 max-sm:hidden">
          {hasWords || note !== undefined ? "· " : ""}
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
  lead,
  line,
  meta,
  titleWraps,
  option,
  current,
  compact = false,
  onOpen,
}: {
  readonly title: string;
  readonly number?: string | undefined;
  readonly mate?:
    | { readonly tint: BoardFace["tint"]; readonly shape?: BoardFace["shape"] }
    | undefined;
  readonly lead?: ReactNode;
  readonly line?: WorkRowLineModel;
  readonly meta?: ReactNode;
  readonly titleWraps?: boolean;
  readonly option?:
    | { readonly tabIndex: 0 | -1; readonly onFocus: () => void; readonly picked: boolean }
    | undefined;
  readonly current?: boolean;
  readonly compact?: boolean;
  readonly onOpen?: ((from: HTMLElement) => void) | undefined;
}) {
  const hasLine = line !== undefined && Object.values(line).some((value) => value !== undefined);
  const row = {
    lead:
      lead ??
      (mate === undefined ? (
        <span
          aria-hidden="true"
          className="size-4 rounded-full border border-dashed border-muted-foreground"
        />
      ) : (
        <MateFace shape={mate.shape} size={compact ? 20 : 24} state="idle" tint={mate.tint} />
      )),
    line: hasLine ? <WorkRowLine {...line} /> : undefined,
    lineWraps: line?.activity === undefined && line?.wordsWrap === true,
    meta: meta ?? number,
    title,
    titleWraps: titleWraps ?? false,
  };
  if (option !== undefined)
    return (
      <Row
        {...row}
        aria-selected={option.picked}
        data-press=""
        data-slot-work="row"
        onClick={
          onOpen === undefined
            ? undefined
            : (event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                option.onFocus();
                onOpen(event.currentTarget);
              }
        }
        onFocus={option.onFocus}
        picked={option.picked}
        pressable={onOpen !== undefined}
        role="option"
        tabIndex={option.tabIndex}
      />
    );
  if (onOpen === undefined) return <Row {...row} data-slot-work="row" />;
  if (!compact)
    return (
      <Row
        {...row}
        data-slot-work="row"
        pressable
        render={<button onClick={(event) => onOpen(event.currentTarget)} type="button" />}
      />
    );
  return (
    <Row
      {...row}
      aria-current={current || undefined}
      aria-description={current ? WORK_CONVERSATION_WORDS.current : undefined}
      className="min-h-8 gap-3 px-1 pointer-coarse:min-h-11 [&_[data-slot=row-meta]]:max-w-3/4 [&>[data-slot=row-lead]]:w-6"
      control={
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 text-muted-foreground"
          strokeWidth={1.5}
        />
      }
      controlStays
      data-slot-work="row"
      data-work-conversation-mark={current ? "" : undefined}
      picked={current === true}
      pressable
      render={<button onClick={(event) => onOpen(event.currentTarget)} type="button" />}
      size="xs"
    />
  );
}
