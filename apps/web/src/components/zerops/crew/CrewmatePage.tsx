/**
 * A crewmate's page, the Crew tab's second level: its face and name on one row with *Open
 * conversation* and its menu, two quiet pickers under the name (what it runs on, in the composer's
 * own control, and its persona), its job in this crew, then its seat and, for a builder of a
 * project with several places, where it works.
 *
 * The face is a press that changes its colour; the name is a press that becomes a field in place,
 * Enter or leaving it renames, Escape leaves it as it was. Someone new (`model.fresh`) stands with
 * its name field open and no conversation or seat to offer, and its foot holds *Add to <crew>*
 * and *Cancel*. What of its crew waits on the reader at it stands under its pickers, as its crew's
 * card says it, and opens its conversation where it is answered.
 *
 * Drawn from what `CrewmateJob` reads and decides (`crewmatePage`); every change is reported.
 */
import { CREW_WORDS, CREWMATE_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewMemberKind, MatePersona, ServerProvider } from "@t3tools/contracts";
import { MATE_SHAPE_OF_TINT, type MateTintId } from "@t3tools/shared/brand";
import { ChevronDownIcon, ChevronLeftIcon, EllipsisIcon, PencilIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import type { OrgPersonaTemplatesInput } from "../../persona/PersonaPanel.logic";
import { PersonaPick } from "../../persona/PersonaPick";
import { Button } from "../../ui/button";
import { DoorButton } from "../../ui/opens";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateFacePicker } from "../MateFacePicker";
import { MateFace } from "../primitives";
import type { CrewmatePageModel } from "./CrewEditors.logic";
import type { useAgentPickerPanel } from "../../chat/ModelListPanel";
import { CrewmateRunsOn, type CrewmateRunsOnValue } from "./CrewmateRunsOn";

/** The seat control's order, as the line-up draws its groups. */
const SEATS: ReadonlyArray<CrewMemberKind> = ["lead", "writer", "reader"];
/** Works in's value for Anywhere: no hostname or pool name can be it. */
const ANYWHERE = "*";

export interface CrewmatePageProps {
  /** The crew's name; `null` while a new crew has none yet. */
  readonly crewName: string | null;
  readonly model: CrewmatePageModel;
  /** Its name, as typed. */
  readonly name: string;
  readonly tint: MateTintId;
  readonly runsOn: CrewmateRunsOnValue;
  /** The Mate's coding agents. */
  readonly catalog: ReadonlyArray<ServerProvider>;
  /** The composer picker's panel for an agent it cannot list models of (`useAgentPickerPanel`). */
  readonly agentPanel?: ReturnType<typeof useAgentPickerPanel>;
  readonly seat: CrewMemberKind;
  readonly persona: MatePersona | null;
  /** The organization's persona templates. */
  readonly org: OrgPersonaTemplatesInput;
  /** Its job in this crew, its first line and the rest. */
  readonly job: string;
  /** The places a builder may work in; `place` the one it is pinned to, `null` Anywhere. */
  readonly places: ReadonlyArray<string>;
  readonly place: string | null;
  /** Why the last change was refused; `null` where it was not. */
  readonly refused: string | null;
  /** A change is on its way: the foot's presses wait. */
  readonly busy: boolean;
  readonly onBack: () => void;
  readonly onName: (name: string) => void;
  readonly onTint: (tint: MateTintId) => void;
  readonly onRunsOn: (runsOn: CrewmateRunsOnValue) => void;
  readonly onPersona: (persona: MatePersona | null) => void;
  /** The job as typed; `onJobDone` once the field is left. */
  readonly onJob: (job: string) => void;
  readonly onJobDone: () => void;
  readonly onSeat: (seat: CrewMemberKind) => void;
  readonly onPlace: (place: string | null) => void;
  readonly onOpenConversation: () => void;
  /** What of its crew waits on the reader at it, as a press to where it is answered; `null` for nothing. */
  readonly need: ReactNode;
  /** Why its copy did not start on dev at its last Show on dev; `null` where none stands. */
  readonly showFailed: string | null;
  /**
   * Why its agent refused its piece on what it runs on, in the agent's words, under the picker
   * that changes it; `null` where it did not, or it runs on another since.
   */
  readonly agentRefused: string | null;
  readonly onClear: () => void;
  readonly onRemove: () => void;
  readonly onAdd: () => void;
}

export function CrewmatePage(props: CrewmatePageProps) {
  const { model, crewName } = props;
  const named = props.name.trim() === "" ? null : props.name;
  const shownName = named ?? CREWMATE_WORDS.unnamed;
  return (
    <div className="flex min-h-0 flex-1 flex-col px-5 pt-4 pb-8" data-crewmate-editor="">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              className="-ms-2.5 mb-4.5 self-start"
              onClick={props.onBack}
              size="sm"
              variant="ghost"
            />
          }
        >
          <ChevronLeftIcon aria-hidden="true" />
          {CREWMATE_WORDS.back(crewName)}
        </TooltipTrigger>
        <TooltipPopup>{CREWMATE_WORDS.backTip}</TooltipPopup>
      </Tooltip>
      <div className="flex min-w-0 items-center gap-4">
        <FacePress onTint={props.onTint} tint={props.tint} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {/* The name grows, so its presses end the row beside it and start the row they wrap to. */}
          <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <NameField fresh={model.fresh} name={props.name} onName={props.onName} />
            <span className="flex shrink-0 items-center gap-2">
              {model.conversation === null ? null : model.conversation === "open" ? (
                <DoorButton onClick={props.onOpenConversation} size="sm">
                  {CREWMATE_WORDS.openConversation}
                </DoorButton>
              ) : (
                <Text className="shrink-0" render={<span />} variant="description">
                  {CREWMATE_WORDS.noConversation}
                </Text>
              )}
              {model.menu === null ? null : (
                <Menu>
                  <MenuTrigger
                    render={
                      <Button
                        aria-label={CREWMATE_WORDS.menu}
                        className="-me-1.5"
                        size="icon-sm"
                        variant="ghost"
                      />
                    }
                  >
                    <EllipsisIcon aria-hidden="true" />
                  </MenuTrigger>
                  <MenuPopup align="end">
                    <MenuItem disabled={!model.menu.clear} onClick={props.onClear}>
                      {CREWMATE_WORDS.clear}
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem onClick={props.onRemove} variant="destructive">
                      {CREWMATE_WORDS.removeFrom(crewName)}
                    </MenuItem>
                  </MenuPopup>
                </Menu>
              )}
            </span>
          </div>
          {/* The pickers wrap rather than cut what they say: a model's name runs long. */}
          <div className="-ms-1.5 flex min-w-0 flex-wrap items-center gap-1">
            <CrewmateRunsOn
              catalog={props.catalog}
              {...(props.agentPanel ? { agentPanel: props.agentPanel } : {})}
              lead={props.seat === "lead"}
              onChange={props.onRunsOn}
              value={props.runsOn}
            />
            {model.persona ? (
              <PersonaPick
                name={shownName}
                onPick={props.onPersona}
                org={props.org}
                persona={props.persona}
                words={{
                  label: CREWMATE_WORDS.persona,
                  none: CREWMATE_WORDS.noPersona,
                  noneRow: CREWMATE_WORDS.personaNone,
                  noneLine: CREWMATE_WORDS.personaNoneLine,
                  writeOwn: CREWMATE_WORDS.writeOwn,
                }}
              />
            ) : null}
          </div>
          {props.need === null ? null : <div className="-ms-2.5 flex min-w-0">{props.need}</div>}
          {props.agentRefused === null ? null : <Failure cause={props.agentRefused} size="line" />}
          {props.showFailed === null ? null : <Failure cause={props.showFailed} size="line" />}
        </div>
      </div>
      <label className="mt-7 grid min-w-0 gap-2">
        <Text variant="heading">{CREWMATE_WORDS.jobIn(crewName)}</Text>
        <Textarea
          onBlur={props.onJobDone}
          onChange={(event) => props.onJob(event.target.value)}
          placeholder={CREWMATE_WORDS.jobPlaceholder(named, crewName)}
          size="tall"
          value={props.job}
        />
      </label>
      {model.seat === null && !model.worksIn ? null : (
        <div className="mt-5 grid min-w-0 gap-1">
          {model.seat === null ? null : (
            <SeatRow leadTaken={model.seat.leadTaken} onSeat={props.onSeat} seat={props.seat} />
          )}
          {model.worksIn ? (
            <Line label={CREWMATE_WORDS.worksIn}>
              <Menu>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <MenuTrigger
                        render={<Button className="-ms-2.5" size="sm" variant="ghost" />}
                      />
                    }
                  >
                    {props.place ?? CREWMATE_WORDS.anywhere}
                    <ChevronDownIcon aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipPopup>{CREWMATE_WORDS.worksInTip}</TooltipPopup>
                </Tooltip>
                <MenuPopup align="start">
                  <MenuRadioGroup
                    onValueChange={(value) => {
                      if (typeof value === "string") {
                        props.onPlace(value === ANYWHERE ? null : value);
                      }
                    }}
                    value={props.place ?? ANYWHERE}
                  >
                    <MenuRadioItem value={ANYWHERE} variant="check">
                      {CREWMATE_WORDS.anywhere}
                    </MenuRadioItem>
                    {props.places.map((place) => (
                      <MenuRadioItem key={place} value={place} variant="check">
                        {place}
                      </MenuRadioItem>
                    ))}
                  </MenuRadioGroup>
                </MenuPopup>
              </Menu>
            </Line>
          ) : null}
        </div>
      )}
      {model.add === null ? null : (
        <div className="mt-6 flex items-center gap-2">
          <Button disabled={!model.add || props.busy} onClick={props.onAdd} size="md">
            {CREWMATE_WORDS.add(crewName)}
          </Button>
          <Button onClick={props.onBack} size="md" variant="ghost">
            {CREW_WORDS.cancel}
          </Button>
        </div>
      )}
      {props.refused === null ? null : (
        <Failure className="mt-4" cause={props.refused} role="alert" size="line" />
      )}
    </div>
  );
}

/** A row of the page's settings: its word in a column of its own, then its control. */
function Line({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-h-9 min-w-0 items-center">
      <Text className="w-19 shrink-0" variant="description">
        {label}
      </Text>
      {children}
    </div>
  );
}

function SeatRow({
  seat,
  leadTaken,
  onSeat,
}: {
  readonly seat: CrewMemberKind;
  readonly leadTaken: string | null;
  readonly onSeat: (seat: CrewMemberKind) => void;
}) {
  return (
    <Line label={CREWMATE_WORDS.seat}>
      <ToggleGroup
        aria-label={CREWMATE_WORDS.seat}
        onValueChange={(value) => {
          const picked = SEATS.find((kind) => kind === value[0]);
          if (picked === undefined || picked === seat) return;
          if (picked === "lead" && leadTaken !== null) return;
          onSeat(picked);
        }}
        value={[seat]}
      >
        {SEATS.map((kind) =>
          kind === "lead" && leadTaken !== null ? (
            <Tooltip key={kind}>
              <TooltipTrigger render={<Toggle aria-disabled value={kind} />}>
                {CREWMATE_WORDS.seatTaken}
              </TooltipTrigger>
              <TooltipPopup>{CREWMATE_WORDS.leadTaken(leadTaken)}</TooltipPopup>
            </Tooltip>
          ) : (
            <Toggle key={kind} value={kind}>
              {CREW_WORDS.seats[kind]}
            </Toggle>
          ),
        )}
      </ToggleGroup>
    </Line>
  );
}

/**
 * The face, a press: its colours open under it (the face picker every Mate's face is picked with,
 * its colours alone, the shape following the colour), and the colour picked is kept once they
 * close.
 */
function FacePress({
  tint,
  onTint,
}: {
  readonly tint: MateTintId;
  readonly onTint: (tint: MateTintId) => void;
}) {
  const [picked, setPicked] = useState<MateTintId | null>(null);
  const shown = picked ?? tint;
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) return setPicked(tint);
        if (picked !== null && picked !== tint) onTint(picked);
        setPicked(null);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  aria-label={CREWMATE_WORDS.changeFace}
                  className="shrink-0"
                  variant="bare"
                />
              }
            />
          }
        >
          <MateFace shape={MATE_SHAPE_OF_TINT[shown]} size={64} state="idle" tint={shown} />
        </TooltipTrigger>
        <TooltipPopup>{CREWMATE_WORDS.changeFace}</TooltipPopup>
      </Tooltip>
      <PopoverPopup align="start">
        <MateFacePicker
          face={{ tint: shown, shape: MATE_SHAPE_OF_TINT[shown] }}
          onPickTint={setPicked}
        />
      </PopoverPopup>
    </Popover>
  );
}

/**
 * The name: a heading that is a press, which becomes a field in place; Enter or leaving it keeps
 * what was typed, Escape leaves the name as it was. Someone new stands with the field open.
 */
function NameField({
  name,
  fresh,
  onName,
}: {
  readonly name: string;
  readonly fresh: boolean;
  readonly onName: (name: string) => void;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  // Escape leaves the name as it was, whatever the field's blur says as it goes.
  const left = useRef(false);
  /** Enter and Escape hand the focus back to the name; a press elsewhere keeps its own. */
  const back = useRef(false);
  if (fresh) {
    return (
      <Text className="min-w-0" render={<h2 />} variant="title">
        {/* Someone new's name is what it waits on: a field at a name's room, not its words'. */}
        <Input
          aria-label={CREWMATE_WORDS.name}
          autoFocus
          className="w-65 max-w-full"
          onChange={(event) => onName(event.target.value)}
          placeholder={CREWMATE_WORDS.name}
          size="title"
          value={name}
        />
      </Text>
    );
  }
  const done = () => {
    const next = left.current ? "" : (typing?.trim() ?? "");
    left.current = false;
    setTyping(null);
    if (next !== "" && next !== name) onName(next);
  };
  return typing === null ? (
    <Text className="min-w-0 grow" render={<h2 />} variant="title">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={`${CREWMATE_WORDS.rename} ${name}`}
              className="inline-flex max-w-full min-w-0 items-center"
              onClick={() => {
                left.current = false;
                setTyping(name);
              }}
              ref={(node) => {
                if (node === null || !back.current) return;
                back.current = false;
                node.focus();
              }}
              variant="bare"
            />
          }
        >
          <span className="truncate">{name}</span>
          {/* Nothing hovers under a finger, so the name shows there that it can be changed. */}
          <PencilIcon
            aria-hidden="true"
            className="ms-1.5 hidden size-3.5 shrink-0 text-muted-foreground pointer-coarse:block"
          />
        </TooltipTrigger>
        <TooltipPopup>{CREWMATE_WORDS.rename}</TooltipPopup>
      </Tooltip>
    </Text>
  ) : (
    <Text className="min-w-0 grow" render={<h2 />} variant="title">
      <Input
        aria-label={CREWMATE_WORDS.name}
        autoFocus
        onBlur={done}
        onChange={(event) => setTyping(event.target.value)}
        onFocus={(event) => event.target.select()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            // The same press must not also reach the name's button, which takes the focus.
            event.preventDefault();
            back.current = true;
            done();
          }
          if (event.key === "Escape") {
            back.current = true;
            left.current = true;
            setTyping(null);
          }
        }}
        size="inline"
        value={typing}
      />
    </Text>
  );
}
