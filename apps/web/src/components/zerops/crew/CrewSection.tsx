/**
 * A crew, as the Crew tab draws it: its name with its ··· (once it stands), its seats across the
 * width (`CrewSeats`), what each task holds on its own row, and one slot for its main press
 * (`crewSetupStep`): *Create crew* with Discard beside it before it stands; then the set-up's steps
 * until its copies stand; then, where a lead sits, *Give it a task* where its task will stand; while
 * it works a task, that task and its meter; while its task waits for the Mate's other crew, that
 * task, Up next. *Remove crew* asks in the
 * slot's place: Remove <crew>, with Keep it beside it. The row of values keeps its height while the
 * crew cannot hold them, so the slot never moves.
 *
 * Presentational: every press is a callback, so the host (`CrewSectionHost`) owns the commands.
 * Every press here is `lg` in the slot and `md` anywhere else.
 */
import { WORK_PHASE_WORDS, WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { CrewSetupSlot } from "@t3tools/client-runtime/zerops/crew/crewSetupStep";
import { CREW_WORDS, crewRemoveNamed } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewMemberKind } from "@t3tools/contracts";
import { ChevronDownIcon, EllipsisIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "../../ui/button";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../../ui/menu";
import { Meter } from "../../ui/meter";
import { Spinner } from "../../ui/spinner";
import { StopGlyph } from "../../ui/stops";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { TAKEN_TASK_PRESSES } from "../projectAutomation/taskBoard.logic";
import { useCrewNarrow } from "./crewNarrow";
import { CrewTaskLimits, type CrewValuesRow } from "./CrewTaskLimits";
import {
  CrewSeats,
  type CrewSeat,
  type CrewSeatCandidate,
  type CrewSeatsReader,
} from "./CrewSeats";

/** The crew's ···: Rename, and Remove crew while it has no task. */
export interface CrewMenu {
  readonly removable: boolean;
  readonly onRename: (name: string) => void;
  readonly onRemove: () => void;
}

/** Remove crew's question, standing in the slot's place until it is answered. */
export interface CrewRemoval {
  readonly busy: boolean;
  readonly onRemove: () => void;
  readonly onKeep: () => void;
}

/** Why this viewer may not run or change the crew, and the one way out where there is one. */
export interface CrewLockRow {
  readonly words: string;
  readonly icon: ReactNode;
  readonly press: ReactNode;
}

/** A Board task the crew may be given. */
export interface CrewGiveTask {
  readonly id: string;
  readonly title: string;
}

/** The slot's presses and what it draws at each step. */
export interface CrewSlotProps {
  readonly slot: CrewSetupSlot;
  /** A press is on its way: the slot's presses wait. */
  readonly busy: boolean;
  readonly onCreate: () => void;
  readonly onDiscard: () => void;
  /** Put back on the task up next; `null` where it names no Board task to put back. */
  readonly onPutBack: (() => void) | null;
  /** The set-up's steps, drawn by the host (`ProcessBlock`). */
  readonly setup: ReactNode;
  /** *Give it a task*: the Board's tasks it may be given, the one picked, and that it is on its way. */
  readonly give: {
    readonly tasks: ReadonlyArray<CrewGiveTask>;
    readonly giving: boolean;
    readonly onGive: (taskId: string) => void;
  };
  /** The task the crew works and how far its pieces are, where its run counts them. */
  readonly work: {
    readonly title: string | null;
    readonly count: { readonly done: number; readonly total: number } | null;
  } | null;
}

export function CrewSection({
  name,
  seats,
  reader,
  menu,
  values,
  slot,
  lock,
  error,
  onSeat,
  onAdd,
  candidates,
  onPick,
  naming = false,
  removal = null,
}: {
  readonly name: string;
  readonly seats: ReadonlyArray<CrewSeat>;
  readonly reader: CrewSeatsReader | null;
  /** The crew's ···; `null` before it stands, or for a viewer who may not change it. */
  readonly menu: CrewMenu | null;
  /** `null` while the crew cannot hold them: no lead or no builder yet. */
  readonly values: CrewValuesRow | null;
  /** `null` for a viewer who may not run the crew: no press stands. */
  readonly slot: CrewSlotProps | null;
  /** In the slot's place for a viewer who may not change the crew. */
  readonly lock: CrewLockRow | null;
  /** The last refusal at the crew, in its words. */
  readonly error: string | null;
  readonly onSeat: ((key: string) => void) | undefined;
  readonly onAdd: ((kind: CrewMemberKind) => void) | undefined;
  /** The Mate's crewmates this crew does not seat yet: a "+" offers them first. */
  readonly candidates?: ReadonlyArray<CrewSeatCandidate> | undefined;
  readonly onPick?: ((kind: CrewMemberKind, handle: string) => void) | undefined;
  /** A crew just added: its name opens edited in place. */
  readonly naming?: boolean;
  /** Remove crew asks: the question stands where the slot stood. */
  readonly removal?: CrewRemoval | null;
}) {
  const narrow = useCrewNarrow();
  return (
    <section aria-label={name} className="grid min-w-0 gap-3" data-crew-section="">
      <CrewName menu={menu} name={name} naming={naming} />
      <CrewSeats
        candidates={candidates}
        onAdd={narrow ? undefined : onAdd}
        onPick={onPick}
        onSeat={onSeat}
        reader={reader}
        seats={seats}
        size={narrow ? 32 : 40}
        variant="well"
      />
      <div className="flex h-7 min-w-0 items-center">
        {values === null ? null : <CrewTaskLimits {...values} />}
      </div>
      {removal !== null ? (
        <div className="flex min-h-10 min-w-0 items-center gap-2" data-crew-slot="remove">
          <Button
            disabled={removal.busy}
            onClick={removal.onRemove}
            size="md"
            variant="destructive"
          >
            {crewRemoveNamed(name)}
          </Button>
          <Button disabled={removal.busy} onClick={removal.onKeep} size="md" variant="ghost">
            {CREW_WORDS.keepIt}
          </Button>
        </div>
      ) : slot !== null ? (
        <Slot {...slot} />
      ) : lock === null ? (
        // Nothing stands in it: it keeps its room, so the crews after it never move.
        <div className="min-h-10" data-crew-slot="none" />
      ) : null}
      {lock === null ? null : (
        <div className="grid justify-items-start gap-3" data-crew-locked="">
          <p className="flex items-center gap-1.5 text-line text-foreground/85 [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-warning">
            {lock.icon}
            {lock.words}
          </p>
          {lock.press}
        </div>
      )}
      {error === null ? null : <Failure cause={error} role="alert" size="line" />}
    </section>
  );
}

function CrewName({
  name,
  menu,
  naming,
}: {
  readonly name: string;
  readonly menu: CrewMenu | null;
  readonly naming: boolean;
}) {
  const [renaming, setRenaming] = useState<string | null>(naming ? name : null);
  const done = () => {
    if (renaming !== null && renaming.trim() !== "" && renaming.trim() !== name) {
      menu?.onRename(renaming.trim());
    }
    setRenaming(null);
  };
  return (
    <div className="flex min-h-8 min-w-0 items-center gap-2">
      {renaming === null ? (
        <Text render={<h2 />} truncate variant="title">
          {name}
        </Text>
      ) : (
        // Edited in place: the name keeps its type and its line, as wide as its words.
        <Text className="min-w-0" render={<h2 />} variant="title">
          <Input
            aria-label={CREW_WORDS.renameField}
            autoFocus
            onBlur={done}
            onChange={(event) => setRenaming(event.target.value)}
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => {
              if (event.key === "Enter") done();
              if (event.key === "Escape") setRenaming(null);
            }}
            size="inline"
            value={renaming}
          />
        </Text>
      )}
      <span className="grow" />
      {menu === null ? null : (
        <Menu>
          <MenuTrigger
            render={
              <Button
                aria-label={CREW_WORDS.menu}
                className="-me-1.5"
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <EllipsisIcon aria-hidden="true" />
          </MenuTrigger>
          <MenuPopup align="end" width="sm">
            <MenuItem onClick={() => setRenaming(name)}>{CREW_WORDS.rename}</MenuItem>
            <MenuSeparator />
            {menu.removable ? (
              <MenuItem onClick={menu.onRemove} variant="destructive">
                {CREW_WORDS.removeCrew}
              </MenuItem>
            ) : (
              <Tooltip>
                <TooltipTrigger render={<MenuItem disabled />}>
                  {CREW_WORDS.removeCrew}
                </TooltipTrigger>
                <TooltipPopup side="left">{CREW_WORDS.removeCrewOff}</TooltipPopup>
              </Tooltip>
            )}
          </MenuPopup>
        </Menu>
      )}
    </div>
  );
}

function Slot({ slot, busy, onCreate, onDiscard, onPutBack, setup, give, work }: CrewSlotProps) {
  const press = useCrewNarrow() ? "md" : "lg";
  if (slot.kind === "create") {
    const create = (
      <Button disabled={!slot.live || busy} onClick={onCreate} size={press}>
        {CREW_WORDS.create}
      </Button>
    );
    return (
      <div className="flex min-h-10 min-w-0 items-center gap-2" data-crew-slot="create">
        <Tooltip>
          <TooltipTrigger
            render={slot.live ? create : <span className="inline-flex">{create}</span>}
          />
          <TooltipPopup>{slot.live ? CREW_WORDS.createTip : CREW_WORDS.createOff}</TooltipPopup>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={<Button disabled={busy} onClick={onDiscard} size={press} variant="ghost" />}
          >
            {CREW_WORDS.discard}
          </TooltipTrigger>
          <TooltipPopup>{CREW_WORDS.discardTip}</TooltipPopup>
        </Tooltip>
      </div>
    );
  }
  if (slot.kind === "setup") {
    return (
      <div className="grid min-w-0" data-crew-slot="setup">
        {setup}
      </div>
    );
  }
  if (slot.kind === "give") {
    return (
      <div className="flex min-h-10 min-w-0 items-center" data-crew-slot="give">
        <CrewGiveMenu busy={busy} size={press} {...give} />
      </div>
    );
  }
  if (slot.kind === "up-next") {
    return (
      <div className="flex h-10 min-w-0 items-center gap-2.5" data-crew-slot="up-next">
        <StopGlyph label={WORK_PHASE_WORDS[0]} size="lg" stop={0} />
        <Text render={<span />} truncate variant="heading">
          {slot.task ?? ""}
        </Text>
        <Text className="ms-auto shrink-0" render={<span />} variant="description">
          {WORK_CARD_WORDS.upNext}
        </Text>
        {onPutBack === null ? null : (
          <Button
            aria-label={TAKEN_TASK_PRESSES.releaseName}
            disabled={busy}
            onClick={onPutBack}
            size="md"
            variant="ghost"
          >
            {TAKEN_TASK_PRESSES.release}
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="flex h-10 min-w-0 items-center gap-2.5" data-crew-slot="work">
      <StopGlyph label={WORK_PHASE_WORDS[1]} size="lg" stop={1} />
      <Text render={<span />} truncate variant="heading">
        {work?.title ?? ""}
      </Text>
      {work?.count == null ? null : (
        <span className="ms-auto flex shrink-0 items-center gap-2 text-line tabular-nums">
          <span className="w-14">
            <Meter tone="primary" value={work.count.done / work.count.total} />
          </span>
          {`${work.count.done}/${work.count.total}`}
        </span>
      )}
    </div>
  );
}

/** Give it a task, and its menu of the Board's untaken tasks under their stop's name, each led by its glyph. */
function CrewGiveMenu({
  tasks,
  giving,
  onGive,
  busy,
  size,
}: CrewSlotProps["give"] & {
  readonly busy: boolean;
  readonly size: "md" | "lg";
}) {
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger aria-busy={giving} disabled={busy} render={<Button size={size} />} />
          }
        >
          {CREW_WORDS.give}
          {giving ? (
            <Spinner aria-hidden="true" role="presentation" />
          ) : (
            <ChevronDownIcon aria-hidden="true" />
          )}
        </TooltipTrigger>
        <TooltipPopup>{CREW_WORDS.giveTip}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="start" width="lg">
        {tasks.length === 0 ? (
          <MenuItem disabled>{CREW_WORDS.giveNone}</MenuItem>
        ) : (
          <MenuGroup>
            <MenuGroupLabel>{WORK_PHASE_WORDS[0]}</MenuGroupLabel>
            {tasks.map((task) => (
              <MenuItem key={task.id} onClick={() => onGive(task.id)}>
                <StopGlyph label={WORK_PHASE_WORDS[0]} stop={0} />
                <span className="min-w-0 truncate">{task.title}</span>
              </MenuItem>
            ))}
          </MenuGroup>
        )}
      </MenuPopup>
    </Menu>
  );
}
