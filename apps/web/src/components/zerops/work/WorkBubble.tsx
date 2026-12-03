import type { AppWorkRead } from "@t3tools/client-runtime/data";
import { PHASE_WORDS, WORK_COUNT_WORDS } from "@t3tools/client-runtime/zerops";
import { Fragment, useLayoutEffect, useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { WorkSelection, WorkTab } from "~/rightPanelStore";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { ActivityLine } from "./ActivityLine";
import { workPhaseHead } from "./phaseLook";
import { WorkPhaseMark } from "./WorkTabs";
import { workForTabPress, workView, type WorkPhase } from "./work.logic";

type BubbleWork = {
  readonly phases: Readonly<Record<WorkTab, Omit<WorkPhase, "items">>>;
  readonly reading?: boolean;
};

const tabs = Object.keys(PHASE_WORDS) as WorkTab[];

interface WorkBubbleViewProps {
  readonly app: string;
  readonly work: BubbleWork;
  readonly onOpen: (tab: WorkTab) => void;
}

/** The app's work phases and their doors into the Work sidebar. */
export function WorkBubble({
  app,
  read,
  mateProjectId,
  onOpen,
}: Pick<WorkBubbleViewProps, "app"> & {
  readonly read: AppWorkRead;
  readonly mateProjectId: string | undefined;
  readonly onOpen: (tab: WorkTab, work?: WorkSelection) => void;
}) {
  const work = { ...workView(read, mateProjectId), reading: read.answer === undefined };
  return (
    <WorkBubbleView
      app={app}
      onOpen={(tab) => onOpen(tab, workForTabPress(tab, work.phases[tab]))}
      work={work}
    />
  );
}

export function WorkBubbleView({ app, work, onOpen }: WorkBubbleViewProps) {
  const room = useRef<HTMLDivElement>(null);
  const full = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);

  useLayoutEffect(() => {
    const available = room.current;
    const expanded = full.current;
    if (available === null || expanded === null) return;
    const measure = () =>
      setCompact(expanded.getBoundingClientRect().width > available.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(available);
    observer.observe(expanded);
    return () => observer.disconnect();
  }, []);

  const title = app;
  return (
    <div
      ref={room}
      className="grid min-w-min flex-1 grid-cols-[minmax(min-content,1fr)]"
      data-work-bubble=""
    >
      {/* Keep the full width measurable when folded, including changes to counts and fonts. */}
      <div
        aria-hidden="true"
        className="invisible col-start-1 row-start-1 h-0 w-0 overflow-clip"
        inert
      >
        <div ref={full} className="w-max">
          <BubbleStrip compact={false} title={title} work={work} />
        </div>
      </div>
      {/* Reserve the compact controls even when a long title competes for the same space. */}
      <div
        aria-hidden="true"
        className="invisible col-start-1 row-start-1 h-0 w-max overflow-clip"
        inert
      >
        <BubbleStrip compact title={title} work={work} />
      </div>
      <div className="col-start-1 row-start-1 w-0 min-w-full">
        <BubbleStrip compact={compact} onOpen={onOpen} title={title} work={work} />
      </div>
    </div>
  );
}

function BubbleStrip({
  compact,
  onOpen,
  title,
  work,
}: {
  readonly compact: boolean;
  readonly onOpen?: WorkBubbleViewProps["onOpen"];
  readonly title: string;
  readonly work: BubbleWork;
}) {
  return (
    <Toolbar aria-label={title} role="group">
      {tabs.map((tab, index) => {
        const { activity } = work.phases[tab];
        const { mark, count, waits } = workPhaseHead(
          tab,
          work.phases[tab],
          work.reading === true,
          false,
        );
        const phase = PHASE_WORDS[tab];
        const showCount = count !== null;
        const waitLine = waits === 0 ? undefined : WORK_COUNT_WORDS.waits(waits, count ?? 0);
        const summary = [showCount ? `${phase} ${count}` : phase, waitLine]
          .filter(Boolean)
          .join(" · ");
        const press = (
          <Button
            aria-label={activity === undefined ? summary : `${summary} · ${activity.words}`}
            className={compact ? "h-fit min-h-8" : undefined}
            onClick={onOpen === undefined ? undefined : () => onOpen(tab)}
            render={onOpen === undefined ? <span /> : undefined}
            size={compact ? "2xs" : "xs"}
            variant="ghost"
          >
            <span
              className={
                compact ? "grid grid-rows-[0.75rem_1rem] justify-items-center gap-0.5" : "contents"
              }
            >
              <span className="flex items-center gap-0.5">
                <WorkPhaseMark mark={mark} tab={tab} />
                {compact && waitLine !== undefined ? (
                  <ChangeGlyph className="size-2.5 text-primary" />
                ) : null}
              </span>
              {!compact && (mark === "empty" ? <Text variant="remark">{phase}</Text> : phase)}
              {showCount ? <Badge count>{count}</Badge> : null}
              {!compact && waitLine !== undefined ? (
                <span className="text-info-foreground">· {waitLine}</span>
              ) : null}
            </span>
          </Button>
        );
        return (
          <Fragment key={tab}>
            {!compact && index > 0 && (
              <Separator aria-hidden="true" className="h-4" orientation="vertical" />
            )}
            {onOpen === undefined ? (
              press
            ) : (
              <Tooltip>
                <TooltipTrigger render={press} />
                <TooltipPopup side="bottom">
                  {title}
                  {compact ? <span className="block">{summary}</span> : null}
                  {activity === undefined ? null : (
                    <span className="block">
                      <ActivityLine activity={activity} mark={false} />
                    </span>
                  )}
                </TooltipPopup>
              </Tooltip>
            )}
          </Fragment>
        );
      })}
    </Toolbar>
  );
}
