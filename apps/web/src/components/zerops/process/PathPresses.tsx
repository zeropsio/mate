/**
 * A change's presses as its card and its sheet draw them: each says what it does in a tooltip and
 * shows, hovered, focused or long-pressed, where it takes the work; where it can go more than one
 * stop on, the nearest leads and ▾ lists every destination.
 */
import { STOP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { CardPress, PathStop } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ProcessAct } from "@t3tools/client-runtime/zerops/work/processSteps";
import { CircleDashedIcon } from "lucide-react";
import { Fragment, useId, useRef, type PointerEvent, type ReactElement } from "react";

import { Dot } from "~/components/ui/dot";
import { MenuItem, MenuPopup } from "~/components/ui/menu";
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
