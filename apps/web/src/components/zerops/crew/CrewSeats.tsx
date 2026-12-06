/**
 * A crew's seats, as one picture across its card's width: Leads at the left edge, Builds between,
 * Reviews at the right edge, a thin track joining them in the order the work flows. Each crewmate
 * is its face over its name, its agent's mark at the face's corner — the kit's spinner there while
 * its copy of the code is made. With nobody in Reviews a finished piece comes to the person, so
 * their own avatar sits there. Where the crew can be changed each group ends in a "+" seat (Leads
 * only while it has no lead), and a seat opens its crewmate (`crewSeatOpens`). A builder pinned to
 * one place carries that part's name under its own. Where the Mate has crewmates this crew
 * does not seat, the "+" is a menu of them, then New crewmate; a crewmate may sit in several crews.
 * While Remove crew asks, a crewmate who sits only in this crew is dimmed: it leaves with it.
 *
 * The same picture stands in the Crew tab (faces at 40, in a well) and on the Mate's proposal card
 * (at 32, in the bed a wash card holds a picture in).
 */
import { CREW_WORDS, crewCopyMakingTip } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewMemberKind, ProviderDriverKind } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { MinusIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { PROVIDER_ICON_BY_PROVIDER } from "../../chat/providerIconUtils";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../../ui/menu";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateFace, PersonAvatar } from "../primitives";

/** One crewmate in its seat. */
export interface CrewSeat {
  readonly key: string;
  readonly kind: CrewMemberKind;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  /** Its agent's driver, for the mark at its face's corner; `undefined` draws none. */
  readonly driver: string | undefined;
  /** Its copy of the code is being made, or it works: the spinner stands at its corner. */
  readonly busy: boolean;
  /** Its tooltip: its job's first line. */
  readonly tip: string;
  /** The part it works in alone (Works in), under its name; absent: it works anywhere. */
  readonly part?: string | undefined;
  /** It sits only in a crew Remove crew asks about: dimmed, it leaves with it. */
  readonly leaving?: boolean;
}

/** One of the Mate's crewmates a "+" seat offers, by its face and name. */
export interface CrewSeatCandidate {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
}

/** The person, drawn in Reviews while no crewmate sits there. */
export interface CrewSeatsReader {
  readonly id: string;
  readonly name: string;
  readonly picture?: string | null | undefined;
}

const FACE: Record<
  40 | 32,
  { readonly box: string; readonly badge: string; readonly mark: string }
> = {
  40: { box: "size-10", badge: "size-4.25", mark: "size-2.5" },
  32: { box: "size-8", badge: "size-3.75", mark: "size-2.25" },
};
const NO_CANDIDATES: ReadonlyArray<CrewSeatCandidate> = [];
/** A seat's width: its face and 4 px either side, so a name under it has room. */
const SEAT_WIDTH: Record<40 | 32, string> = { 40: "w-12", 32: "w-10" };
/** A seat pinned to a part widens to its part's name, up to a long one's. */
const PINNED_WIDTH: Record<40 | 32, string> = { 40: "min-w-12 max-w-24", 32: "min-w-10 max-w-20" };
/** The track meets the faces' middle: under the group's label (16 px) and its 8 px gap. */
const TRACK_TOP: Record<40 | 32, string> = { 40: "mt-11", 32: "mt-10" };

export function CrewSeats({
  seats,
  size,
  reader,
  onSeat,
  onAdd,
  candidates = NO_CANDIDATES,
  onPick,
  variant,
}: {
  readonly seats: ReadonlyArray<CrewSeat>;
  readonly size: 40 | 32;
  /** The Crew tab's well, or a chat card's bed. */
  readonly variant: "well" | "bed";
  /** The person, who reviews while nobody else does; `null` where they are not drawn. */
  readonly reader: CrewSeatsReader | null;
  /** Opens a crewmate; absent where a seat opens nothing. */
  readonly onSeat?: ((key: string) => void) | undefined;
  /** Seats someone new in a group; absent where the crew is not changed here. */
  readonly onAdd?: ((kind: CrewMemberKind) => void) | undefined;
  /** The Mate's crewmates this crew does not seat yet, which a "+" offers before New crewmate. */
  readonly candidates?: ReadonlyArray<CrewSeatCandidate> | undefined;
  /** Seats one of `candidates` in a group. */
  readonly onPick?: ((kind: CrewMemberKind, handle: string) => void) | undefined;
}) {
  const of = (kind: CrewMemberKind) => seats.filter((seat) => seat.kind === kind);
  const lead = of("lead");
  const builds = of("writer");
  const reviews = of("reader");
  const anyone = lead.length > 0 || builds.length > 0;
  const add = (kind: CrewMemberKind) =>
    onAdd === undefined ? null : (
      <AddSeat
        candidates={onPick === undefined ? [] : candidates}
        key="add"
        kind={kind}
        onAdd={onAdd}
        onPick={onPick}
        size={size}
      />
    );
  const seat = (row: CrewSeat) => <FaceSeat key={row.key} onSeat={onSeat} seat={row} size={size} />;
  return (
    <Card data-crew-seats="" variant={variant}>
      <div className="flex min-w-0 items-start px-4 py-4">
        <Group label={CREW_WORDS.seats.lead}>
          {lead.map(seat)}
          {lead.length === 0 ? add("lead") : null}
        </Group>
        <Track size={size} />
        <Group label={CREW_WORDS.seats.writer}>
          {builds.map(seat)}
          {add("writer")}
        </Group>
        <Track size={size} />
        <Group label={CREW_WORDS.seats.reader}>
          {reviews.map(seat)}
          {reviews.length === 0 && anyone && reader !== null ? (
            <ReaderSeat reader={reader} size={size} />
          ) : null}
          {add("reader")}
        </Group>
      </div>
    </Card>
  );
}

function Group({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid shrink-0 justify-items-start gap-2">
      <Text className="ps-1 whitespace-nowrap" variant="label">
        {label}
      </Text>
      <div className="flex items-start gap-2">{children}</div>
    </div>
  );
}

function Track({ size }: { readonly size: 40 | 32 }) {
  return (
    <span
      aria-hidden="true"
      className={`mx-2 h-px min-w-4 flex-1 bg-foreground/15 ${TRACK_TOP[size]}`}
    />
  );
}

/** A seat's face and the name under it, with its tooltip. */
function Seat({
  size,
  name,
  tip,
  label,
  onPress,
  leaving = false,
  part,
  children,
}: {
  readonly size: 40 | 32;
  readonly name: string;
  /** The part it is pinned to, a quiet line under its name. */
  readonly part?: string | undefined;
  readonly tip: string;
  readonly label: string;
  readonly onPress: (() => void) | undefined;
  /** It leaves with the crew Remove crew asks about: dimmed, face and name. */
  readonly leaving?: boolean;
  readonly children: ReactNode;
}) {
  const body = (
    <span
      className={`grid justify-items-center gap-1.5 transition-opacity duration-200 ease-out ${part === undefined ? SEAT_WIDTH[size] : PINNED_WIDTH[size]} ${leaving ? "opacity-40" : ""}`}
      data-crew-seat-leaving={leaving ? "" : undefined}
    >
      {children}
      <span className="grid max-w-full justify-items-center">
        <span className="max-w-full truncate text-caption leading-4 text-foreground">{name}</span>
        {part === undefined ? null : (
          <Text className="max-w-full" render={<span />} truncate variant="note">
            {part}
          </Text>
        )}
      </span>
    </span>
  );
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          onPress === undefined ? (
            <span aria-label={label} className="flex" role="img" />
          ) : (
            <Button aria-label={label} onClick={onPress} variant="bare" />
          )
        }
      >
        {body}
      </TooltipTrigger>
      <TooltipPopup>{tip}</TooltipPopup>
    </Tooltip>
  );
}

function FaceSeat({
  seat,
  size,
  onSeat,
}: {
  readonly seat: CrewSeat;
  readonly size: 40 | 32;
  readonly onSeat: ((key: string) => void) | undefined;
}) {
  const Mark =
    seat.driver === undefined
      ? undefined
      : PROVIDER_ICON_BY_PROVIDER[seat.driver as ProviderDriverKind];
  const face = FACE[size];
  return (
    <Seat
      label={seat.name}
      leaving={seat.leaving === true}
      name={seat.name}
      onPress={onSeat === undefined ? undefined : () => onSeat(seat.key)}
      part={seat.part}
      size={size}
      tip={seat.busy && seat.kind === "writer" ? crewCopyMakingTip(seat.name) : seat.tip}
    >
      <span className={`relative grid place-items-center ${face.box}`}>
        {seat.leaving === true ? (
          <span
            className={`absolute -end-0.75 -top-0.75 grid place-items-center rounded-full bg-background text-muted-foreground ring-1 ring-border ${face.badge}`}
          >
            <MinusIcon aria-hidden="true" className={face.mark} />
          </span>
        ) : null}
        <MateFace
          shape={seat.shape}
          size={size}
          state={seat.busy ? "working" : "idle"}
          tint={seat.tint}
        />
        {seat.busy || Mark !== undefined ? (
          <span
            className={`absolute -end-0.75 -bottom-0.75 grid place-items-center rounded-full bg-background text-foreground ring-1 ring-border ${face.badge}`}
          >
            {seat.busy ? (
              <Spinner aria-hidden="true" size="xs" tone="busy" />
            ) : Mark === undefined ? null : (
              <Mark aria-hidden="true" className={cn(face.mark, "fill-current")} />
            )}
          </span>
        ) : null}
      </span>
    </Seat>
  );
}

function ReaderSeat({
  reader,
  size,
}: {
  readonly reader: CrewSeatsReader;
  readonly size: 40 | 32;
}) {
  return (
    <Seat
      label={CREW_WORDS.youTip}
      name={CREW_WORDS.you}
      onPress={undefined}
      size={size}
      tip={CREW_WORDS.youTip}
    >
      <span className={`grid place-items-center ${FACE[size].box}`}>
        <PersonAvatar
          name={reader.name}
          picture={reader.picture ?? null}
          size={size === 40 ? 32 : 24}
        />
      </span>
    </Seat>
  );
}

function AddSeat({
  kind,
  size,
  onAdd,
  candidates,
  onPick,
}: {
  readonly kind: CrewMemberKind;
  readonly size: 40 | 32;
  readonly onAdd: (kind: CrewMemberKind) => void;
  readonly candidates: ReadonlyArray<CrewSeatCandidate>;
  readonly onPick: ((kind: CrewMemberKind, handle: string) => void) | undefined;
}) {
  const said = CREW_WORDS.addSeat[kind];
  const plus = (
    <span
      className={`grid place-items-center rounded-full border border-dashed border-muted-foreground/50 text-muted-foreground ${FACE[size].box}`}
    >
      <PlusIcon aria-hidden="true" className="size-4" />
    </span>
  );
  if (candidates.length === 0) {
    return (
      <Seat label={said} name={" "} onPress={() => onAdd(kind)} size={size} tip={said}>
        {plus}
      </Seat>
    );
  }
  // The Mate's crewmates first, then someone new: the same seat as a menu.
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={<MenuTrigger render={<Button aria-label={said} variant="bare" />} />}
        >
          <span className={`grid justify-items-center gap-1.5 ${SEAT_WIDTH[size]}`}>
            {plus}
            <span className="text-caption leading-4">{" "}</span>
          </span>
        </TooltipTrigger>
        <TooltipPopup>{said}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="start" width="sm">
        {candidates.map((candidate) => (
          <MenuItem key={candidate.handle} onClick={() => onPick?.(kind, candidate.handle)}>
            <MateFace shape={candidate.shape} size={16} state="idle" tint={candidate.tint} />
            <span className="min-w-0 truncate">{candidate.name}</span>
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onClick={() => onAdd(kind)}>
          <PlusIcon aria-hidden="true" />
          {CREW_WORDS.newCrewmate}
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
