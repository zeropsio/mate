import { PHASE_WORDS } from "@t3tools/client-runtime/zerops";
import { LoaderCircleIcon, UsersRoundIcon } from "lucide-react";
import { Fragment, useLayoutEffect, useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { WorkSelection, WorkTab } from "~/rightPanelStore";

import { PLACE_COLOR, showsWorkPhaseCount } from "./phaseLook";
import { useRightPanelStore } from "~/rightPanelStore";
import { useAppWork } from "~/zerops/useAppWork";
import { workForTabPress, workView, type WorkPhase } from "./work.logic";

type BubbleWork = {
  readonly mine: boolean;
  readonly phases: Readonly<Record<WorkTab, Omit<WorkPhase, "items">>>;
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
  onOpen,
}: Pick<WorkBubbleViewProps, "app"> & {
  readonly groupId: string;
  readonly onOpen: (tab: WorkTab, work?: WorkSelection) => void;
}) {
  const mine = useRightPanelStore((state) => state.workByGroupId[groupId]?.mine ?? false);
  const work = workView(useAppWork(groupId), mine);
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

  const title = `${app} · ${work.mine ? "my work" : "everyone's work"}`;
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
      {work.mine && (
        <>
          <span className="flex shrink-0 items-center gap-1 px-2 text-muted-foreground">
            <UsersRoundIcon aria-hidden="true" className="size-3" />
            {compact || <Text variant="label">Mine</Text>}
          </span>
          <Separator aria-hidden="true" className="h-4" orientation="vertical" />
        </>
      )}
      {tabs.map((tab, index) => {
        const { count, waits, runs, failed } = work.phases[tab];
        const checking = tab === "preview" && runs === "Checking" && failed === undefined;
        const phase = checking ? "Checking" : PHASE_WORDS[tab];
        const showCount = showsWorkPhaseCount(tab) && count > 0;
        const empty = count === 0 && runs === undefined && failed === undefined;
        const waitLine =
          waits === 0
            ? undefined
            : count === 1
              ? "waits for you"
              : `${waits} ${waits === 1 ? "waits" : "wait"} for you`;
        const status = checking ? undefined : (runs ?? failed);
        const summary = [showCount ? `${phase} ${count}` : phase, waitLine, status]
          .filter(Boolean)
          .join(" · ");
        const press = (
          <Button
            aria-label={summary}
            onClick={onOpen === undefined ? undefined : () => onOpen(tab)}
            render={onOpen === undefined ? <span /> : undefined}
            size="xs"
            variant="ghost"
          >
            {failed !== undefined ? (
              <Dot tone="danger" />
            ) : runs !== undefined ? (
              <LoaderCircleIcon aria-hidden="true" style={{ color: PLACE_COLOR[tab] }} />
            ) : empty ? (
              <Dot hollow />
            ) : (
              <Dot style={{ color: PLACE_COLOR[tab] }} tone="current" />
            )}
            {!compact && (empty ? <Text variant="remark">{phase}</Text> : phase)}
            {showCount ? <Badge count>{count}</Badge> : null}
            {waitLine !== undefined &&
              (compact ? (
                <svg aria-hidden="true" className="text-info-foreground" viewBox="0 0 16 16">
                  <circle
                    cx="8"
                    cy="8"
                    fill="none"
                    r="6.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <path d="M8 1.5a6.5 6.5 0 0 0 0 13Z" fill="currentColor" />
                </svg>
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
                  {(compact || status !== undefined) && <span className="block">{summary}</span>}
                </TooltipPopup>
              </Tooltip>
            )}
          </Fragment>
        );
      })}
    </Toolbar>
  );
}
