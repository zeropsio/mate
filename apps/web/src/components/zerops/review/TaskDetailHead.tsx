import { ArrowUpRightIcon, CheckIcon, GitBranchIcon } from "lucide-react";
import type { ProcessPress } from "@t3tools/client-runtime/zerops/work/processSteps";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { useHourClock } from "../../../hooks/useHourClock";

import { versionTime } from "./ZeropsChangeReview.logic";

import {
  TASK_DETAIL_WORDS,
  type TaskDetailHead as Head,
  type TaskRung,
} from "./taskDetailHead.logic";

/**
 * A task's detail under its title: its Preview as a card (a picture of it, its address, who built
 * it and when, Open), its way as a column of steps with a pill where it stands, and the presses
 * the person has now in one row, Discard first and the step's own press last.
 */
export function TaskDetailHead({
  head,
  preview,
  disabled,
  onPress,
  onDiscard,
  onAskForChange,
}: {
  readonly head: Head;
  readonly preview:
    | {
        /** Where it opens; none while no part of it runs. */
        readonly address: { readonly host: string; readonly url: string } | undefined;
        readonly picture: string | undefined;
        readonly by: string;
        /** When the version it runs was accepted, and the reader's now. */
        readonly at: string | undefined;
        readonly now: number;
      }
    | undefined;
  readonly disabled: boolean;
  readonly onPress: (press: ProcessPress) => void;
  readonly onDiscard: (() => void) | undefined;
  /** Opens the note to its Mate, where its steps offer no ask of their own. */
  readonly onAskForChange: (() => void) | undefined;
}) {
  const asks = head.presses.some(({ press }) => press.act === "ask-to-change");
  return (
    <div className="grid min-w-0 gap-4" data-task-detail-head="">
      {preview === undefined ? null : (
        <PreviewCard
          {...preview}
          onOpen={head.openSite === undefined ? undefined : () => onPress(head.openSite!)}
        />
      )}
      <ol className="grid min-w-0" aria-label="Where it stands">
        {head.rungs.map((rung, index) => (
          <Rung
            key={rung.key}
            last={index === head.rungs.length - 1}
            pill={
              rung.state === "current" || (rung.state === "done" && index === head.rungs.length - 1)
                ? head.pill
                : undefined
            }
            rung={rung}
          />
        ))}
      </ol>
      {head.presses.length === 0 &&
      onDiscard === undefined &&
      onAskForChange === undefined ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {onDiscard === undefined ? null : (
            <Button disabled={disabled} onClick={onDiscard} variant="secondary">
              {TASK_DETAIL_WORDS.discard}
            </Button>
          )}
          {asks || onAskForChange === undefined ? null : (
            <Button disabled={disabled} onClick={onAskForChange} variant="secondary">
              {TASK_DETAIL_WORDS.askForChange}
            </Button>
          )}
          {head.presses.map(({ press, label, primary }) => (
            <Button
              className={primary ? "min-w-0 flex-1" : undefined}
              disabled={disabled || press.disabled === true}
              key={press.act}
              onClick={() => onPress(press)}
              title={press.tip}
              variant={primary ? "primary" : press.look === "danger" ? "destructive" : "secondary"}
            >
              {press.act === "merge" ? (
                <>
                  {TASK_DETAIL_WORDS.mergeTo}
                  <span className="inline-flex items-center gap-1 rounded-mark bg-primary-foreground/15 px-1.5 py-0.5 font-mono text-caption">
                    <GitBranchIcon aria-hidden="true" className="size-3" />
                    main
                  </span>
                </>
              ) : (
                label
              )}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function PreviewCard({
  address,
  picture,
  by,
  at,
  now,
  onOpen,
}: {
  readonly address: { readonly host: string; readonly url: string } | undefined;
  readonly picture: string | undefined;
  readonly by: string;
  readonly at: string | undefined;
  readonly now: number;
  readonly onOpen: (() => void) | undefined;
}) {
  const clock = useHourClock();
  const when = at === undefined ? undefined : versionTime(at, now, clock);
  return (
    <div className="grid min-w-0 overflow-hidden rounded-card border border-rule bg-card p-1.5 shadow-xs">
      {picture === undefined ? null : (
        <div className="relative h-36 overflow-hidden rounded-control bg-muted">
          <img alt="" className="size-full object-cover object-top" src={picture} />
          <span className="absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-card to-transparent" />
        </div>
      )}
      <div className="flex min-w-0 items-center gap-3 px-2 pt-2 pb-1.5">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <Text className="truncate" render={<span />} variant="heading">
            {address?.host ?? TASK_DETAIL_WORDS.noPreview}
          </Text>
          <Text className="truncate" render={<span />} variant="meta">
            {address === undefined
              ? TASK_DETAIL_WORDS.noPreviewWhy
              : when === undefined
                ? by
                : `${by} · ${when}`}
          </Text>
        </div>
        {address === undefined ? null : onOpen === undefined ? (
          <Button
            render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
            size="sm"
            variant="ghost"
          >
            {TASK_DETAIL_WORDS.open}
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        ) : (
          <Button onClick={onOpen} size="sm" variant="ghost">
            {TASK_DETAIL_WORDS.open}
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}

function Rung({
  rung,
  pill,
  last,
}: {
  readonly rung: TaskRung;
  readonly pill: Head["pill"];
  readonly last: boolean;
}) {
  const lit = rung.state !== "todo";
  return (
    <li
      aria-current={rung.state === "current" ? "step" : undefined}
      className="relative flex min-h-9 min-w-0 items-center gap-3"
    >
      {last ? null : (
        <span aria-hidden="true" className="absolute start-2.75 top-1/2 h-9 w-px bg-rule" />
      )}
      <span
        aria-hidden="true"
        className={cn(
          "relative z-1 flex size-6 shrink-0 items-center justify-center rounded-mark",
          rung.state === "done" && "bg-status-ok-surface text-status-ok-text",
          rung.state === "current" &&
            (pill?.tone === "danger"
              ? "bg-status-failed-surface text-status-failed-text"
              : pill?.tone === "info"
                ? "bg-status-busy-surface text-status-busy-text"
                : "bg-status-attention-surface text-status-attention-text"),
          rung.state === "todo" && "bg-background",
        )}
      >
        {lit ? (
          <CheckIcon className="size-3.5" />
        ) : (
          <span className="size-2.5 rounded-full border border-rule-strong" />
        )}
      </span>
      <Text
        className={cn("min-w-0 flex-1 truncate", !lit && "text-muted-foreground")}
        render={<span />}
        variant="description"
      >
        {rung.name}
      </Text>
      {pill === undefined ? null : (
        <Badge className="max-w-60" tone={pill.tone}>
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
          <span className="truncate">{pill.words}</span>
        </Badge>
      )}
    </li>
  );
}
