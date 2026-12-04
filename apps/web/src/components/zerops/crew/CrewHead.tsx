/**
 * The Crew tab's head: the crew's goal — its title, its first lines on hover,
 * a click away from its view — the tab's ··· (*Change the goal*, *Add a
 * crewmate*, and, while no run is on, *Let it work on its own…* and *Remove the crew*), and the mode line
 * with its one press (`CrewHead.logic.ts`). No labels: the goal heads the
 * tab, and the line says how the crew works right now.
 *
 * The mode line's height is its own: its words change in place, fading in,
 * and nothing under it moves. It leads with the amber dot while anything of
 * the crew waits on the viewer, as the conversation's line does; under it, in
 * every state, the crew's limits (`crewModeLine`). Over it, in every state
 * too, one line says where the crew builds and, while its run is for one, the
 * Board task — which opens the Board at that task (`crewWhereLine`): the head
 * never grows or shrinks.
 *
 * For a viewer who may not change the crew, the goal's title only reads — its
 * first lines on hover still — and neither the ··· nor the mode line's press
 * is there.
 */
import {
  CREW_MENU,
  CREW_MENU_LABEL,
  CREW_MENU_LINES,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewSummary } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";

import { cn } from "~/lib/utils";

import type { CrewRunTask } from "~/zerops/crew/useCrewRunTask";
import { Dot } from "../../ui/dot";
import { Failure } from "../../ui/failure";
import { Button, InlineButton } from "../../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { CrewDots, CrewTextButton, CrewTip, useArrived } from "./CrewParts";
import {
  crewGoalTitle,
  type CrewModeLine,
  type CrewModePressKind,
  type CrewWhereLine,
} from "./CrewHead.logic";
import { Text } from "~/components/ui/text";

export type CrewHeadMenuItem = "goal" | "addCrewmate" | "letItWork" | "removeCrew";

export function CrewHead({
  crew,
  where,
  task,
  mode,
  waits,
  letItWork,
  error,
  onGoal,
  onMenu,
  onModePress,
}: {
  readonly crew: Pick<CrewSummary, "briefTitle" | "briefExcerpt">;
  /** The Draft the run that is on works in; `null` for work of its own, or with no run on. */
  /** Where the crew builds, and the Board task its run is for (`crewWhereLine`). */
  readonly where: CrewWhereLine;
  /** The Board task the run that is on is for, where its link opens; `null` for none. */
  readonly task: CrewRunTask | null;
  readonly mode: CrewModeLine;
  /** Something of the crew waits on the viewer: the mode line's amber dot. */
  readonly waits: boolean;
  /** *Let it work on its own…* and *Remove the crew* are on offer while no run is on. */
  readonly letItWork: boolean;
  /** The mode line's refusal, or the engine's own last failure. */
  readonly error: string | null;
  /** The goal's view; `null` where the viewer may not change the crew. */
  readonly onGoal: (() => void) | null;
  /** The tab's ···; `null` where the viewer may not change the crew. */
  readonly onMenu: ((item: CrewHeadMenuItem) => void) | null;
  readonly onModePress: (press: CrewModePressKind) => void;
}) {
  const goal = crewGoalTitle(crew);
  const arrived = useArrived(mode.words);
  const items: ReadonlyArray<{
    readonly id: CrewHeadMenuItem;
    readonly label: string;
    readonly line: string;
  }> = [
    { id: "goal", label: CREW_MENU.changeGoal, line: CREW_MENU_LINES.changeGoal },
    { id: "addCrewmate", label: CREW_MENU.addCrewmate, line: CREW_MENU_LINES.addCrewmate },
    ...(letItWork
      ? [
          { id: "letItWork" as const, label: CREW_MENU.letItWork, line: CREW_MENU_LINES.letItWork },
          {
            id: "removeCrew" as const,
            label: CREW_MENU.removeCrew,
            line: CREW_MENU_LINES.removeCrew,
          },
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-0.5 px-4 pt-4 @max-md:pt-3" data-crew-head>
      <div className="flex h-7 items-center gap-2">
        <span className="flex min-w-0 text-emphasis">
          <CrewTip side="bottom" tip={goal.hover} variant="rich">
            {onGoal === null ? (
              <span
                className={cn(
                  "min-w-0 truncate font-semibold text-emphasis",
                  goal.placeholder ? "text-muted-foreground" : "text-foreground",
                )}
                data-crew-goal-title
              >
                {goal.title}
              </span>
            ) : (
              <InlineButton
                className="min-w-0"
                data-crew-goal-title
                onClick={onGoal}
                tone={goal.placeholder ? "muted" : "plain"}
              >
                <span className="min-w-0 truncate font-semibold">{goal.title}</span>
              </InlineButton>
            )}
          </CrewTip>
        </span>
        <span className="grow" />
        {onMenu === null ? null : (
          <Menu>
            <MenuTrigger
              render={
                // At a phone's width a finger's 32.
                <Button
                  aria-label={CREW_MENU_LABEL}
                  className="-me-1.5 @max-md:-me-2 @max-md:size-8"
                  size="icon-sm"
                  variant="sidebar"
                />
              }
            >
              <CrewDots />
            </MenuTrigger>
            <MenuPopup align="end" width="lg">
              {items.map((item) => (
                <MenuItem
                  data-crew-menu-item={item.id}
                  key={item.id}
                  onClick={() => onMenu(item.id)}
                >
                  <span className="flex min-w-0 flex-col px-0.75 py-0.75">
                    <span>{item.label}</span>
                    <Text variant="note">{item.line}</Text>
                  </span>
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        )}
      </div>
      <Text className="flex min-w-0" data-crew-where render={<p />} variant="remark">
        <span className="min-w-0 truncate">{where.words}</span>
        {task === null || where.task === null ? null : (
          <>
            <span className="shrink-0 whitespace-pre">{" · For "}</span>
            <InlineButton
              className="min-w-0"
              data-crew-run-task
              render={
                <Link
                  params={{ groupId: task.appId }}
                  search={{ work: `t:${task.taskId}` }}
                  to="/group/$groupId/board"
                />
              }
              tone="plain"
            >
              <span className="min-w-0 truncate">{where.task}</span>
            </InlineButton>
          </>
        )}
      </Text>
      <div className="flex h-5 items-center gap-2 text-line">
        {waits ? <Dot aria-hidden="true" size="sm" tone="warning" /> : null}
        <span
          // Its words change in place: its height never moves.
          className="min-w-0 truncate data-arrived:animate-zerops-appear text-line tabular-nums text-foreground/76"
          data-arrived={arrived ? "" : undefined}
          data-crew-mode
          key={mode.words}
        >
          {mode.words}
          {mode.progress === null ? null : (
            <span className="text-muted-foreground">
              <span aria-hidden="true">{" · "}</span>
              {mode.progress}
            </span>
          )}
        </span>
        <span className="grow" />
        {mode.press === null ? null : (
          <CrewTextButton
            label={mode.press.label}
            line={mode.press.line}
            onPress={() => {
              if (mode.press !== null) onModePress(mode.press.kind);
            }}
          />
        )}
      </div>
      {/* In every state, its words changing in place: the rows under the head never move. */}
      <Text className="tabular-nums" data-crew-limits render={<p />} truncate variant="remark">
        {mode.limits}
      </Text>
      {error === null ? null : <Failure cause={error} role="alert" size="line" />}
    </div>
  );
}
