/**
 * A crew's people on one line (FINAL rule 1): its seat groups left to right in the order the work
 * flows, a caption over each group on its left edge, the faces on one baseline with a name centred
 * under each. It is the one drawing of a crew wherever its people are shown: the Crew tab's card
 * and the Mate's proposal at 44, the crews' popover at 32. Its view model is `crewLineUp`'s.
 *
 * - A face's corner is state only: the kit's spinner while it works, the needs-you dot while it
 *   asks (its face wears `needs`), the failed dot where its set-up failed.
 * - A crewmate with a press is one press over face and name, lit on the item's hover ground; the
 *   reader ("You") is never a press. A ghost seat is the dashed ring of nobody's seat; where it
 *   is a press it holds a plus, where it is not it says what whoever sits there does.
 * - A name wider than its face widens its room up to 72 px (56 at 32), then takes a second line
 *   before it ends in "…": two crewmates' names never cut to the same few letters. The quiet note
 *   under a name (what a proposed crewmate runs on) wraps in that same room.
 * - Wider than its container, the Builds group wraps its faces onto a second line under its own
 *   caption: never clipped, never scaled.
 * - A face, the reader or a ghost seat coming or going glides in width as it fades, so its
 *   neighbours slide; a corner's change cross-fades. With reduced motion, only opacity changes.
 */
import { CREW_WORDS, crewSeatRemoveTip } from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  CrewFaceCorner,
  CrewLineUpModel,
  CrewLineUpFace,
  CrewLineUpGroup,
  CrewLineUpYou,
  CrewLineUpSize,
} from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type { CrewMemberKind } from "@t3tools/contracts";
import { ChevronDownIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useState, type ReactNode, type TransitionEvent } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Dot } from "../../ui/dot";
import { Menu, MenuTrigger } from "../../ui/menu";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateFace } from "./MateFace";
import { NobodyRing, PersonAvatar } from "./PersonAvatar";

export interface CrewLineUpProps {
  /** `crewLineUp`'s answer. */
  readonly lineUp: CrewLineUpModel;
  /** Opens a crewmate (its page, its conversation, its job); absent, faces are not presses. */
  readonly onFace?: ((handle: string) => void) | undefined;
  /** Which faces `onFace` opens; absent, every face is a press where `onFace` is given. */
  readonly pressable?: ((handle: string) => boolean) | undefined;
  /** A ghost seat's press; absent with no `ghostMenu`, the ghost seat is drawn only. */
  readonly onGhost?: ((kind: CrewMemberKind) => void) | undefined;
  /** A ghost seat that opens a menu: its popup (a `MenuPopup` with its items). Wins over `onGhost`. */
  readonly ghostMenu?: ((kind: CrewMemberKind) => ReactNode) | undefined;
  /** While editing, a face's remove mark; absent, no face carries one. */
  readonly onRemove?: ((handle: string) => void) | undefined;
  /** Places it (margin, width). */
  readonly className?: string | undefined;
}

/** Everything that changes with the line-up's size. */
interface Look {
  readonly face: 44 | 36 | 32;
  /** Between the groups: 32, 24 at 32. */
  readonly groups: string;
  /** Between a group's faces, and the margin that takes that gap back while one comes or goes. */
  readonly faces: string;
  readonly tuck: string;
  readonly tuckFrom: string;
  /** Under the caption, and between a face and its name. */
  readonly under: string;
  readonly named: string;
  /** A face's room: its own width, widened by a long name up to 72 (56 at 32); the name wraps in it. */
  readonly room: string;
  readonly caption: "label" | "small";
  readonly name: string;
  /** The corner's disc and the remove mark's. */
  readonly badge: string;
  readonly plus: string;
}

const LOOK: Record<CrewLineUpSize, Look> = {
  44: {
    face: 44,
    groups: "gap-x-8",
    faces: "gap-x-3 gap-y-2",
    tuck: "-ms-3",
    tuckFrom: "starting:-ms-3",
    under: "gap-2",
    named: "gap-1.5",
    room: "min-w-11 max-w-18",
    caption: "label",
    name: "text-line font-medium text-foreground",
    badge: "size-4",
    plus: "size-4",
  },
  36: {
    face: 36,
    groups: "gap-x-8",
    faces: "gap-x-2 gap-y-2",
    tuck: "-ms-2",
    tuckFrom: "starting:-ms-2",
    under: "gap-2",
    named: "gap-1.5",
    room: "min-w-9 max-w-18",
    caption: "label",
    name: "text-line font-medium text-foreground",
    badge: "size-4",
    plus: "size-3.5",
  },
  32: {
    face: 32,
    groups: "gap-x-6",
    faces: "gap-x-2 gap-y-1.5",
    tuck: "-ms-2",
    tuckFrom: "starting:-ms-2",
    under: "gap-1.5",
    named: "gap-1",
    room: "min-w-8 max-w-14",
    caption: "small",
    name: "text-caption font-medium text-foreground",
    badge: "size-3.75",
    plus: "size-3.5",
  },
};

/** The face's own box, to stand the remove mark on its corner whatever its room's width. */
const FACE_BOX: Record<CrewLineUpSize, string> = { 44: "size-11", 36: "size-9", 32: "size-8" };

/**
 * A ghost seat's dashed ring: 1.5 px at every size (in the ring's 16-unit box), lighter than
 * nobody's seat elsewhere, so an empty seat stays quieter than the faces beside it.
 */
const GHOST_STROKE: Record<CrewLineUpSize, number> = { 44: 0.55, 36: 0.67, 32: 0.75 };

/** A face, the reader or a ghost seat that comes or goes: its width and its opacity. */
const GLIDE =
  "grid transition-[grid-template-columns,opacity,margin] duration-200 ease-out motion-reduce:transition-opacity";

export function CrewLineUp({
  lineUp,
  onFace,
  pressable,
  onGhost,
  ghostMenu,
  onRemove,
  className,
}: CrewLineUpProps) {
  const look = LOOK[lineUp.size];
  return (
    <div
      className={cn("flex min-w-0 items-start", look.groups, className)}
      data-crew-line-up={lineUp.size}
    >
      {lineUp.groups.map((group) => (
        <Group
          ghostMenu={ghostMenu}
          group={group}
          key={group.kind}
          look={look}
          onFace={onFace}
          onGhost={onGhost}
          onRemove={lineUp.editing ? onRemove : undefined}
          pressable={pressable}
          size={lineUp.size}
        />
      ))}
    </div>
  );
}

/** One thing standing in a group, by its key: a crewmate, the reader, or the group's ghost seat. */
type Item =
  | { readonly key: string; readonly kind: "face"; readonly face: CrewLineUpFace }
  | { readonly key: string; readonly kind: "you"; readonly you: CrewLineUpYou }
  | { readonly key: string; readonly kind: "ghost"; readonly label: string };

/** A crewmate's handle could be "you" or "ghost": the two keys of their own start with a space. */
const YOU_KEY = " you";
const GHOST_KEY = " ghost";

function itemsOf(group: CrewLineUpGroup): ReadonlyArray<Item> {
  return [
    ...group.faces.map((face): Item => ({ key: face.handle, kind: "face", face })),
    ...(group.you === null ? [] : [{ key: YOU_KEY, kind: "you", you: group.you } as const]),
    ...(group.ghost === null
      ? []
      : [{ key: GHOST_KEY, kind: "ghost", label: group.ghost } as const]),
  ];
}

function Group({
  group,
  size,
  look,
  onFace,
  pressable,
  onGhost,
  ghostMenu,
  onRemove,
}: {
  readonly group: CrewLineUpGroup;
  readonly size: CrewLineUpSize;
  readonly look: Look;
  readonly onFace: CrewLineUpProps["onFace"];
  readonly pressable: CrewLineUpProps["pressable"];
  readonly onGhost: CrewLineUpProps["onGhost"];
  readonly ghostMenu: CrewLineUpProps["ghostMenu"];
  readonly onRemove: CrewLineUpProps["onRemove"];
}) {
  const { drawn, arrived, faded } = useComings(itemsOf(group));
  // Builds alone gives up width: its faces wrap under its caption rather than the line overflow.
  const shrinks = group.kind === "writer";
  return (
    <div
      className={cn("grid justify-items-start", look.under, shrinks ? "min-w-0" : "shrink-0")}
      data-crew-line-up-group={group.kind}
    >
      {look.caption === "label" ? (
        <Text className="whitespace-nowrap" variant="label">
          {group.caption}
        </Text>
      ) : (
        <span className="text-2xs font-medium whitespace-nowrap text-muted-foreground">
          {group.caption}
        </span>
      )}
      <div className={cn("flex flex-wrap items-start", look.faces)}>
        {drawn.map(({ item, gone }) => (
          <span
            aria-hidden={gone ? true : undefined}
            className={cn(
              GLIDE,
              gone
                ? cn("grid-cols-[0fr] opacity-0", look.tuck)
                : cn(
                    "grid-cols-[1fr]",
                    arrived.has(item.key) &&
                      cn("starting:grid-cols-[0fr] starting:opacity-0", look.tuckFrom),
                  ),
            )}
            inert={gone}
            key={item.key}
            onTransitionEnd={
              gone
                ? (event: TransitionEvent) => {
                    if (event.target === event.currentTarget && event.propertyName === "opacity")
                      faded(item.key);
                  }
                : undefined
            }
          >
            {/* Clipped while it glides, short of its hover ground and its marks. */}
            <span className="flex min-w-0 overflow-clip [overflow-clip-margin:8px]">
              {item.kind === "face" ? (
                <FaceSeat
                  face={item.face}
                  kind={group.kind}
                  look={look}
                  onFace={
                    pressable === undefined || pressable(item.face.handle) ? onFace : undefined
                  }
                  onRemove={onRemove}
                  size={size}
                />
              ) : item.kind === "you" ? (
                <YouSeat look={look} you={item.you} />
              ) : (
                <GhostSeat
                  kind={group.kind}
                  label={item.label}
                  look={look}
                  menu={ghostMenu}
                  onGhost={onGhost}
                />
              )}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The items a group draws: those it holds, and those it held, kept where they stood while they
 * glide out; and which arrived since it was first drawn, which glide in. Nothing is kept where
 * motion is reduced: there a leaving item is gone at once.
 */
function useComings(items: ReadonlyArray<Item>) {
  const said = items.map((item) => item.key).join("\u0000");
  const [seen, setSeen] = useState<{
    readonly said: string;
    readonly items: ReadonlyArray<Item>;
    readonly gone: ReadonlyArray<{ readonly item: Item; readonly index: number }>;
    readonly arrived: ReadonlySet<string>;
  }>({ said, items, gone: [], arrived: new Set() });
  if (seen.said !== said) {
    const kept = new Set(items.map((item) => item.key));
    const before = new Set(seen.items.map((item) => item.key));
    setSeen({
      said,
      items,
      gone: prefersReducedMotion()
        ? []
        : [
            ...seen.gone.filter((left) => !kept.has(left.item.key)),
            ...seen.items.flatMap((item, index) => (kept.has(item.key) ? [] : [{ item, index }])),
          ],
      arrived: new Set([
        ...[...seen.arrived].filter((key) => kept.has(key)),
        ...items.flatMap((item) => (before.has(item.key) ? [] : [item.key])),
      ]),
    });
  }
  const drawn: Array<{ readonly item: Item; readonly gone: boolean }> = items.map((item) => ({
    item,
    gone: false,
  }));
  for (const left of seen.gone.toSorted((a, b) => a.index - b.index))
    drawn.splice(Math.min(left.index, drawn.length), 0, { item: left.item, gone: true });
  const faded = (key: string) => {
    setSeen((now) => ({ ...now, gone: now.gone.filter((left) => left.item.key !== key) }));
  };
  return { drawn, arrived: seen.arrived, faded };
}

/** A crewmate: its face over its name, one press where it opens something. */
function FaceSeat({
  face,
  kind,
  size,
  look,
  onFace,
  onRemove,
}: {
  readonly face: CrewLineUpFace;
  readonly kind: CrewMemberKind;
  readonly size: CrewLineUpSize;
  readonly look: Look;
  readonly onFace: CrewLineUpProps["onFace"];
  readonly onRemove: CrewLineUpProps["onRemove"];
}) {
  const body = (
    <span
      className={cn(
        "relative flex flex-col items-center transition-opacity duration-200 ease-out",
        look.room,
        look.named,
        face.leaving && "opacity-40",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute -inset-x-1.5 -top-1.5 -bottom-1 rounded-card transition-colors duration-150 ease-out data-marked:bg-item-picked",
          onFace !== undefined && "group-hover/face:bg-item-hover",
        )}
        data-marked={face.marked ? "" : undefined}
      />
      <span className={cn("relative", FACE_BOX[size])}>
        <MateFace shape={face.shape} size={look.face} state={face.mood} tint={face.tint} />
        <FaceCorner corner={face.corner} look={look} />
      </span>
      <span className="relative flex max-w-full min-w-0 items-center gap-0.5">
        <span
          className={cn("line-clamp-2 min-w-0 text-center text-balance wrap-anywhere", look.name)}
        >
          {face.name}
        </span>
        {face.open ? (
          <ChevronDownIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        ) : null}
      </span>
      {/* It wraps inside the face's room, never widening it past 72 px. */}
      {face.note === undefined ? null : (
        <span className="relative -mt-1 line-clamp-2 max-w-full text-center text-caption text-pretty wrap-anywhere text-muted-foreground">
          {face.note}
        </span>
      )}
    </span>
  );
  return (
    <span className="relative flex" data-crew-line-up-face={face.handle} data-crew-seat={kind}>
      <Tooltip>
        <TooltipTrigger
          render={
            onFace === undefined ? (
              <span aria-label={face.tip} className="relative flex" role="img" />
            ) : (
              <Button
                aria-label={face.tip}
                className="group/face relative flex"
                onClick={() => onFace(face.handle)}
                variant="bare"
              />
            )
          }
        >
          {body}
        </TooltipTrigger>
        <TooltipPopup>{face.tip}</TooltipPopup>
      </Tooltip>
      {onRemove === undefined ? null : (
        // Over the face's own box, so the mark stands on its corner however wide its name is.
        <span
          className={cn(
            "pointer-events-none absolute start-1/2 top-0 -translate-x-1/2 rtl:translate-x-1/2",
            FACE_BOX[size],
          )}
        >
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={crewSeatRemoveTip(face.name)}
                  className="pointer-events-auto absolute -end-1 -top-1"
                  onClick={() => onRemove(face.handle)}
                  shape="round"
                  variant="bare"
                />
              }
            >
              <span
                className={cn(
                  "grid place-items-center rounded-full bg-(--mark-ground,var(--color-card)) text-muted-foreground ring-1 ring-border hover:text-foreground",
                  look.badge,
                )}
              >
                <MinusIcon aria-hidden="true" className="size-2.5" />
              </span>
            </TooltipTrigger>
            <TooltipPopup>{crewSeatRemoveTip(face.name)}</TooltipPopup>
          </Tooltip>
        </span>
      )}
    </span>
  );
}

/**
 * A face's corner: a disc on its lower end corner holding the state's one mark. A change
 * cross-fades: the old mark fades where it stood as the new one fades in; once nothing is left to
 * show, the disc fades and is gone.
 */
function FaceCorner({
  corner,
  look,
}: {
  readonly corner: CrewFaceCorner | null;
  readonly look: Look;
}) {
  const [shown, setShown] = useState<{
    readonly marks: ReadonlyArray<CrewFaceCorner>;
    readonly at: CrewFaceCorner | null;
    readonly changed: boolean;
  }>({ marks: corner === null ? [] : [corner], at: corner, changed: false });
  if (shown.at !== corner)
    setShown({
      marks:
        corner === null || shown.marks.includes(corner) ? shown.marks : [...shown.marks, corner],
      at: corner,
      changed: true,
    });
  if (shown.marks.length === 0) return null;
  const settle = (mark: CrewFaceCorner) => (event: TransitionEvent) => {
    if (event.target !== event.currentTarget || event.propertyName !== "opacity") return;
    setShown((now) => ({ ...now, marks: now.marks.filter((kept) => kept !== mark) }));
  };
  return (
    <span
      className={cn(
        "absolute -end-0.5 -bottom-0.5 grid place-items-center rounded-full bg-(--mark-ground,var(--color-card)) ring-1 ring-border transition-opacity duration-200 ease-out",
        look.badge,
        corner === null ? "opacity-0" : shown.changed && "starting:opacity-0",
      )}
    >
      {shown.marks.map((mark) => (
        <span
          className={cn(
            "col-start-1 row-start-1 grid place-items-center transition-opacity duration-200 ease-out",
            mark === corner ? shown.changed && "starting:opacity-0" : "opacity-0",
          )}
          key={mark}
          onTransitionEnd={mark === corner ? undefined : settle(mark)}
        >
          {mark === "working" ? (
            <Spinner aria-hidden="true" size="xs" tone="busy" />
          ) : (
            <Dot tone={mark === "asks" ? "warning" : "danger"} />
          )}
        </span>
      ))}
    </span>
  );
}

/**
 * The Mate's person in Reviews: their avatar over "You", or over a colleague's name, its corner
 * the needs-you dot while the crew's task waits on them. Not a press.
 */
function YouSeat({ you, look }: { readonly you: CrewLineUpYou; readonly look: Look }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={you.label}
            className={cn("relative flex flex-col items-center", look.room, look.named)}
            role="img"
          />
        }
      >
        <span className="relative flex">
          <PersonAvatar name={you.name} picture={you.picture ?? null} size={look.face} />
          <FaceCorner corner={you.waits === true ? "asks" : null} look={look} />
        </span>
        <span
          className={cn(
            "line-clamp-2 max-w-full text-center text-balance wrap-anywhere",
            look.name,
          )}
        >
          {you.label}
        </span>
      </TooltipTrigger>
      <TooltipPopup>{you.tip}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * A seat nobody holds yet: nobody's dashed ring. A press holds a plus, its label ("Add a lead") its
 * name and tooltip; drawn only, it holds nothing and says what whoever sits there does.
 */
function GhostSeat({
  kind,
  label,
  look,
  onGhost,
  menu,
}: {
  readonly kind: CrewMemberKind;
  readonly label: string;
  readonly look: Look;
  readonly onGhost: CrewLineUpProps["onGhost"];
  readonly menu: CrewLineUpProps["ghostMenu"];
}) {
  const pressed = menu !== undefined || onGhost !== undefined;
  const ring = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "absolute -inset-1.5 rounded-card transition-colors duration-150 ease-out",
          pressed && "group-hover/face:bg-item-hover group-data-popup-open/face:bg-item-hover",
        )}
      />
      <span className="relative grid place-items-center text-muted-foreground">
        <span
          aria-hidden="true"
          className={cn("flex text-muted-foreground/30", FACE_BOX[look.face])}
        >
          <NobodyRing stroke={GHOST_STROKE[look.face]} />
        </span>
        {pressed ? <PlusIcon aria-hidden="true" className={cn("absolute", look.plus)} /> : null}
      </span>
    </>
  );
  const does = CREW_WORDS.seatDoes[kind];
  const press = (
    <Button
      aria-label={label}
      className="group/face relative flex"
      onClick={menu === undefined && onGhost !== undefined ? () => onGhost(kind) : undefined}
      shape="round"
      variant="bare"
    />
  );
  return (
    <span className="relative flex" data-crew-line-up-ghost={kind}>
      {menu === undefined ? (
        <Tooltip>
          <TooltipTrigger
            render={
              pressed ? press : <span aria-label={does} className="relative flex" role="img" />
            }
          >
            {ring}
          </TooltipTrigger>
          <TooltipPopup>{pressed ? label : does}</TooltipPopup>
        </Tooltip>
      ) : (
        <Menu>
          <Tooltip>
            <TooltipTrigger render={<MenuTrigger render={press} />}>{ring}</TooltipTrigger>
            <TooltipPopup>{label}</TooltipPopup>
          </Tooltip>
          {menu(kind)}
        </Menu>
      )}
    </span>
  );
}
