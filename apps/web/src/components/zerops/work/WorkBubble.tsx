import { PHASE_WORDS, WORK_COUNT_WORDS } from "@t3tools/client-runtime/zerops";
import { Fragment, useLayoutEffect, useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { WorkSelection, WorkTab } from "~/rightPanelStore";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { ActivityLine, ActivityMark } from "./ActivityLine";
import { PLACE_COLOR, showsWorkPhaseCount } from "./phaseLook";
import { useAppWork } from "~/zerops/useAppWork";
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
  groupId,
  mateProjectId,
  onOpen,
}: Pick<WorkBubbleViewProps, "app"> & {
  readonly groupId: string;
  readonly mateProjectId: string | undefined;
  readonly onOpen: (tab: WorkTab, work?: WorkSelection) => void;
}) {
  const read = useAppWork(groupId);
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
    <div ref={room} className="grid w-fit min-w-0 max-w-full grid-cols-1" data-work-bubble="">
      {/* Keep the full width measurable when folded, including changes to counts and fonts. */}
      <div aria-hidden="true" className="invisible col-start-1 row-start-1 h-0 overflow-clip" inert>
        <div ref={full} className="w-max">
          <BubbleStrip compact={false} title={title} work={work} />
        </div>
      </div>
      <div className="col-start-1 row-start-1 min-w-0 overflow-x-auto">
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
        const { count, waits, activity } = work.phases[tab];
        const phase = PHASE_WORDS[tab];
        const showCount = !work.reading && showsWorkPhaseCount(tab) && count > 0;
        const empty = count === 0 && activity === undefined;
        const waitLine = waits === 0 ? undefined : WORK_COUNT_WORDS.waits(waits, count);
        const summary = [showCount ? `${phase} ${count}` : phase, waitLine]
          .filter(Boolean)
          .join(" · ");
        const press = (
          <Button
            aria-label={activity === undefined ? summary : `${summary} · ${activity.words}`}
            onClick={onOpen === undefined ? undefined : () => onOpen(tab)}
            render={onOpen === undefined ? <span /> : undefined}
            size="xs"
            variant="ghost"
          >
            {work.reading ? null : activity !== undefined ? (
              <ActivityMark tone={activity.tone} />
            ) : empty ? (
              <Dot hollow />
            ) : (
              <Dot style={{ color: PLACE_COLOR[tab] }} tone="current" />
            )}
            {(!compact || work.reading) &&
              (empty && !work.reading ? <Text variant="remark">{phase}</Text> : phase)}
            {showCount ? <Badge count>{count}</Badge> : null}
            {waitLine !== undefined &&
              (compact ? (
                <ChangeGlyph className="size-3 text-primary" />
              ) : (
                <span className="text-info-foreground">· {waitLine}</span>
              ))}
          </Button>
        );
        return (
          <Fragment key={tab}>
            {index > 0 && <Separator aria-hidden="true" className="h-4" orientation="vertical" />}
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
