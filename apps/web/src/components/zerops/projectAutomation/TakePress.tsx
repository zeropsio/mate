/**
 * **Take** on a Board task, reading Assign, wherever the task stands: its Board row and its panel, and its card in
 * a conversation. Into the reader's one Mate at once; where they have several, or a Mate of theirs
 * has a crew that can take it, a choice (`takeMenu`): each Mate by its name, under it its crews.
 */
import { ChevronDownIcon } from "lucide-react";
import { Fragment, useId } from "react";

import { Button } from "../../ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemLabel,
  MenuItemText,
  MenuPopup,
  MenuTrigger,
} from "../../ui/menu";
import { Text } from "../../ui/text";
import { MateFace } from "../primitives";
import type { BoardFace } from "~/zerops/useBoardTasks";

import type { TaskTake } from "./useTaskTake";

export function TakePress({
  take,
  taskId,
  title,
  size,
  variant,
  align = "start",
  disabled = false,
}: {
  readonly take: Pick<TaskTake, "takeMenuOf" | "onTake" | "onGive">;
  readonly taskId: string;
  /** The task's title, which the press's name says. */
  readonly title: string;
  readonly size: "sm" | "md";
  readonly variant: "primary" | "secondary";
  /**
   * Which edge of the press its menu lines up with: the end on a row, where the press stands at
   * the end; else the start, so the menu opens under it into the surface it stands in.
   */
  readonly align?: "start" | "end" | undefined;
  /** A take or a give of the task is under way. */
  readonly disabled?: boolean;
}) {
  const menu = take.takeMenuOf(taskId);
  if (menu.kind === "press")
    return (
      <Button
        aria-label={`Assign “${title}” to ${menu.mate.name}`}
        disabled={disabled}
        onClick={() => {
          take.onTake(taskId, menu.mate.projectId);
        }}
        size={size}
        variant={variant}
      >
        Assign
      </Button>
    );
  return (
    <Menu>
      <MenuTrigger
        disabled={disabled}
        render={<Button aria-label={`Assign “${title}” to…`} size={size} variant={variant} />}
      >
        Assign
        <ChevronDownIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align={align} width="sm">
        <MenuGroup>
          <MenuGroupLabel>Assign to mate</MenuGroupLabel>
          {menu.mates.map((mate) => (
            <Fragment key={mate.projectId}>
              {mate.off !== null ? (
                <TakeOffItem face={mate.face} name={mate.name} off={mate.off} />
              ) : (
                <MenuItem
                  onClick={() => {
                    take.onTake(taskId, mate.projectId);
                  }}
                  title={mate.busy ? TAKE_BUSY_WORDS.tip(mate.name) : undefined}
                >
                  <MateFace
                    shape={mate.face?.shape}
                    size={20}
                    state={mate.busy ? "working" : "idle"}
                    tint={mate.face?.tint ?? "slate"}
                  />
                  <MenuItemLabel>{mate.name}</MenuItemLabel>
                  {mate.busy ? (
                    <Text className="ms-auto shrink-0 ps-3" render={<span />} variant="note">
                      {TAKE_BUSY_WORDS.word}
                    </Text>
                  ) : null}
                </MenuItem>
              )}
              {mate.crews.map((crew) => (
                <TakeCrewItem
                  key={crew.crewId}
                  name={crew.name}
                  off={crew.off}
                  onGive={() => {
                    take.onGive(taskId, mate.projectId, crew.crewId);
                  }}
                />
              ))}
            </Fragment>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

/** A Mate at work now in Take: the task it takes waits until that work ends. */
const TAKE_BUSY_WORDS = {
  word: "Up next",
  tip: (mate: string) => `${mate} is at work: it takes this task up next`,
} as const;

/** A Mate Take cannot take the task into now (stopped): listed off, with why under its name. */
function TakeOffItem({
  face,
  name,
  off,
}: {
  readonly face: BoardFace | undefined;
  readonly name: string;
  readonly off: string;
}) {
  const descriptionId = useId();
  return (
    <MenuItem aria-describedby={descriptionId} disabled>
      <MateFace shape={face?.shape} size={20} state="idle" tint={face?.tint ?? "slate"} />
      <MenuItemText description={off} descriptionId={descriptionId} label={name} />
    </MenuItem>
  );
}

/** A crew under its Mate in Take: given the task on a press, or off with why under its name. */
function TakeCrewItem({
  name,
  off,
  onGive,
}: {
  readonly name: string;
  /** Why it cannot be given the task now; `null` where it can. */
  readonly off: string | null;
  readonly onGive: () => void;
}) {
  const descriptionId = useId();
  if (off === null)
    return (
      <MenuItem inset onClick={onGive}>
        <span className="min-w-0 truncate">{name}</span>
      </MenuItem>
    );
  return (
    <MenuItem aria-describedby={descriptionId} disabled inset>
      <MenuItemText description={off} descriptionId={descriptionId} label={name} />
    </MenuItem>
  );
}
