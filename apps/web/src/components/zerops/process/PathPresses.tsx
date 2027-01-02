/**
 * A change's presses as its card and its sheet draw them: each says what it does in a tooltip and
 * shows, hovered, focused or long-pressed, where it takes the work; where it can go more than one
 * stop on, the nearest leads and ▾ lists every destination.
 */
import { STOP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  CHANGE_CARD_WORDS,
  type CardPress,
  type PathStop,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ProcessAct } from "@t3tools/client-runtime/zerops/work/processSteps";
import { ChevronDownIcon, CircleDashedIcon } from "lucide-react";
import { Fragment, useId, useRef, type PointerEvent, type ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Group } from "~/components/ui/group";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { StopGlyph, type StopIndex } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { STOPS } from "./WorkTrack";

/**
 * How a press stands (`ChangeCardProps.standingOf`): free, waiting on another, or drawn held with
 * why it cannot be sent (`held`).
 */
export type PressStanding = "free" | "waits" | { readonly held: string };

/** Why the first held press of `presses` cannot be sent, where one is held. */
export function heldWhy(
  presses: ReadonlyArray<CardPress>,
  standingOf: ((act: ProcessAct) => PressStanding) | undefined,
): string | undefined {
  for (const press of presses) {
    const standing = standingOf?.(press.act);
    if (typeof standing === "object") return standing.held;
  }
  return undefined;
}

/** A press as the card draws it: the first filled, what moves it nowhere quiet. */
export interface DrawnPress extends CardPress {
  readonly look: "primary" | "secondary" | "quiet";
}

/** What a press does, in its tooltip: under it, so it never covers the stops its hover lights. */
export function PressTip({
  does,
  children,
}: {
  readonly does: string | undefined;
  readonly children: ReactElement;
}) {
  // Said to a screen reader too.
  const id = useId();
  // The press is one element whatever it says: what it does coming or going never draws it anew.
  return (
    <Tooltip disabled={does === undefined}>
      <TooltipTrigger aria-describedby={does === undefined ? undefined : id} render={children} />
      {does === undefined ? null : (
        <>
          <span hidden id={id}>
            {does}
          </span>
          <TooltipPopup side="bottom">{does}</TooltipPopup>
        </>
      )}
    </Tooltip>
  );
}

/** How long a finger rests on a press before it shows where the press goes. */
const LONG_PRESS_MS = 450;

/**
 * What a press on the path does under a pointer: hovered, focused or, on a phone, long-pressed, it
 * shows where it takes the card (`onHover`); lifted after a long press, it is no press.
 */
export function usePathPress(
  press: DrawnPress | undefined,
  onHover: (press: CardPress | undefined) => void,
  onPress: (press: CardPress) => void,
) {
  const held = useRef<{ timer: number | undefined; shown: boolean }>({
    timer: undefined,
    shown: false,
  });
  const release = () => {
    window.clearTimeout(held.current.timer);
    held.current.timer = undefined;
  };
  return {
    onBlur: () => onHover(undefined),
    onClick: () => {
      // A long press showed where it goes: lifting the finger is no press.
      if (held.current.shown) {
        held.current.shown = false;
        return;
      }
      onHover(undefined);
      if (press !== undefined) onPress(press);
    },
    onFocus: () => onHover(press),
    onPointerCancel: release,
    onPointerDown: (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      held.current.shown = false;
      held.current.timer = window.setTimeout(() => {
        held.current.shown = true;
        onHover(press);
      }, LONG_PRESS_MS);
    },
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === "mouse") onHover(press);
    },
    onPointerLeave: (event: PointerEvent) => {
      release();
      if (event.pointerType === "mouse") onHover(undefined);
    },
    onPointerUp: release,
  };
}

/** A press's own look on its button; its ▾ wears the same. */
const lookVariant = ({ look }: DrawnPress) => (look === "quiet" ? "outline" : look);

/** A press that draws, hovered or focused, where it takes the card; what it does is its tooltip. */
function PathPress({
  press,
  disabled,
  standsHeld,
  onHover,
  onPress,
}: {
  readonly press: DrawnPress;
  readonly disabled: boolean;
  /** Drawn held: it cannot be sent, and its press says why. */
  readonly standsHeld: boolean;
  readonly onHover: (press: CardPress | undefined) => void;
  readonly onPress: (press: CardPress) => void;
}) {
  const pointer = usePathPress(press, onHover, onPress);
  return (
    <PressTip does={press.does}>
      <Button
        aria-disabled={standsHeld || undefined}
        // On a narrow card the stop's press fills the row its quiet ask shares; an ask that wraps
        // under a wide press stands centred under it. One with no press before it starts the row.
        className={press.look === "quiet" ? "@max-md:not-first:mx-auto" : "@max-md:flex-1"}
        disabled={disabled}
        {...pointer}
        size="md"
        variant={lookVariant(press)}
      >
        {press.label}
      </Button>
    </PressTip>
  );
}

/** A destination's own small path: the stops it moves through lit, those behind a dot. */
function MiniPath({ at, toward }: { readonly at: PathStop; readonly toward: PathStop }) {
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center">
      {STOPS.map((stop) => (
        <Fragment key={stop}>
          {stop === 0 ? null : (
            <span
              className={cn(
                "h-px w-2.5",
                stop > at && stop <= toward ? "bg-foreground/45" : "bg-foreground/12",
              )}
            />
          )}
          {stop < at ? (
            <span className="flex size-3.5 items-center justify-center">
              <Dot size="sm" tone="neutral" />
            </span>
          ) : (
            <StopGlyph
              label={STOP_WORDS[stop]}
              standing={stop <= toward ? "here" : "ahead"}
              stop={(stop + 1) as StopIndex}
              tone={stop <= toward ? "own" : "muted"}
            />
          )}
        </Fragment>
      ))}
    </span>
  );
}

/** Every way on under the ▾: each press with what it does, and the path it takes the work along. */
export function Destinations({
  presses,
  at,
  waitsPress,
  heldPress,
  onHover,
  onPress,
}: {
  readonly presses: ReadonlyArray<DrawnPress>;
  readonly at: PathStop;
  readonly waitsPress: (press: CardPress) => boolean;
  readonly heldPress: (press: CardPress) => boolean;
  readonly onHover: (press: CardPress | undefined) => void;
  readonly onPress: (press: CardPress) => void;
}) {
  return (
    <MenuPopup align="start" className="w-96 max-w-[calc(100vw-2rem)]">
      {presses.map((press) => (
        <MenuItem
          aria-disabled={heldPress(press) || undefined}
          className="items-start"
          disabled={waitsPress(press)}
          key={press.act}
          onClick={() => onPress(press)}
          onFocus={() => onHover(press)}
          onPointerEnter={() => onHover(press)}
        >
          <span className="grid w-full min-w-0 gap-1">
            <span className="flex items-center justify-between gap-3">
              <span className="font-medium">{press.label}</span>
              {press.toward === undefined ? null : <MiniPath at={at} toward={press.toward} />}
            </span>
            {press.does === undefined ? null : <Text variant="note">{press.does}</Text>}
          </span>
        </MenuItem>
      ))}
    </MenuPopup>
  );
}

/**
 * A card's presses in one row. Where it can go more than one stop on, the nearest leads and ▾
 * lists every destination, each with its own small path and what it does; the rest follow.
 */
export function CardPresses({
  presses,
  at,
  number,
  disabled,
  standingOf,
  onHover,
  onPress,
}: {
  readonly presses: ReadonlyArray<DrawnPress>;
  readonly at: PathStop;
  readonly number: number | undefined;
  readonly disabled: boolean;
  readonly standingOf?: ((act: ProcessAct) => PressStanding) | undefined;
  readonly onHover: (press: CardPress | undefined) => void;
  readonly onPress: (press: CardPress) => void;
}) {
  // Waiting on another press, it stands disabled; held, it is drawn held and takes the press, its
  // why beside the presses with its mark turning.
  const waitsPress = (press: CardPress) => disabled || standingOf?.(press.act) === "waits";
  const heldPress = (press: CardPress) => typeof standingOf?.(press.act) === "object";
  const why = heldWhy(presses, standingOf);
  const note = why === undefined ? null : <HeldNote why={why} />;
  const destinations = presses.filter((press) => press.toward !== undefined);
  const [lead] = destinations;
  const pathPress = (press: DrawnPress) => (
    <PathPress
      disabled={waitsPress(press)}
      key={press.act}
      standsHeld={heldPress(press)}
      onHover={onHover}
      onPress={onPress}
      press={press}
    />
  );
  if (lead === undefined || destinations.length < 2 || number === undefined)
    return (
      <>
        {presses.map(pathPress)}
        {note}
      </>
    );
  const howFar = CHANGE_CARD_WORDS.howFar(lead.label);
  // What the reader is asked to press first stands first.
  const rest = presses.filter((press) => press.toward === undefined);
  const asksFirst = (press: DrawnPress) => press.look === "primary" && lead.look !== "primary";
  return (
    <>
      {rest.filter(asksFirst).map(pathPress)}
      <Group className="@max-md:flex-1">
        {pathPress(lead)}
        <Menu
          modal={false}
          onOpenChange={(open) => {
            if (!open) onHover(undefined);
          }}
        >
          <MenuTrigger
            render={
              <Button
                aria-disabled={heldPress(lead) || undefined}
                aria-label={howFar}
                disabled={destinations.every(waitsPress)}
                size="icon-md"
                variant={lookVariant(lead)}
              />
            }
          >
            <ChevronDownIcon />
          </MenuTrigger>
          <Destinations
            at={at}
            heldPress={heldPress}
            onHover={onHover}
            onPress={onPress}
            presses={destinations}
            waitsPress={waitsPress}
          />
        </Menu>
      </Group>
      {rest.filter((press) => !asksFirst(press)).map(pathPress)}
      {note}
    </>
  );
}

/** Why its presses are held, beside them: its mark turns until they can be sent. */
export function HeldNote({ why }: { readonly why: string }) {
  return (
    <Text
      className="ms-2 flex min-w-0 items-center gap-1.5 @max-md:ms-0 @max-md:basis-full"
      render={<div role="status" />}
      variant="remark"
    >
      <CircleDashedIcon
        aria-hidden="true"
        className="size-3.5 shrink-0 animate-turn motion-reduce:animate-none"
      />
      <span className="min-w-0">{why}</span>
    </Text>
  );
}
