/**
 * A crew's people on one line (FINAL rule 1): its seat groups left to right in the order the work
 * flows, a caption over each group on its left edge, the faces on one baseline with a name centred
 * under each. A crew shown before it stands, the Mate's proposal: who would sit where, at a glance.
 * A crew that stands is a list of its people instead (`CrewSection`). Its view model is `crewLineUp`'s.
 *
 * - Whoever works stands in the turning ring, as everywhere; a face's upper corner is state only: the
 *   needs-you dot while it asks (its face wears `needs`), the failed dot where its set-up failed. Its
 *   lower corner is its agent's mark (`badge`), at work and at rest.
 * - A crewmate with a press is one press over face and name, lit on the item's hover ground; the
 *   reader ("You") is never a press. A ghost seat is the dashed ring of nobody's seat, and says
 *   what whoever sits there does.
 * - A name wider than its face widens its room up to 72 px (56 at 32), then takes a second line
 *   before it ends in "…": two crewmates' names never cut to the same few letters. The quiet note
 *   under a name (what a proposed crewmate runs on) wraps in that same room.
 * - Wider than its container, the Builds group wraps its faces onto a second line under its own
 *   caption: never clipped, never scaled.
 * - A face, the reader or a ghost seat coming or going glides in width as it fades, so its
 *   neighbours slide. With reduced motion, only opacity changes.
 */
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  CrewFaceCorner,
  CrewLineUpModel,
  CrewLineUpFace,
  CrewLineUpGroup,
  CrewLineUpYou,
  CrewLineUpSize,
} from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type { CrewMemberKind } from "@t3tools/contracts";
import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useState, type TransitionEvent } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Dot } from "../../ui/dot";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { FACE_GREY } from "../menuFace";
import { MateFace } from "./MateFace";
import { NobodyRing, PersonAvatar } from "./PersonAvatar";

export interface CrewLineUpProps {
  /** `crewLineUp`'s answer. */
  readonly lineUp: CrewLineUpModel;
  /** Opens a crewmate (its page, its conversation, its job); absent, faces are not presses. */
  readonly onFace?: ((handle: string) => void) | undefined;
  /** Which faces `onFace` opens; absent, every face is a press where `onFace` is given. */
  readonly pressable?: ((handle: string) => boolean) | undefined;
  /** What stands under a crewmate's name, where its card shows more than who sits where. */
  readonly under?: ((handle: string) => ReactNode) | undefined;
  /** On a face's lower corner: its agent's mark. */
  readonly badge?: ((handle: string) => ReactNode) | undefined;
  /**
   * On a face's hover, only what the line does not show: what its crewmate does at this moment
   * (`does`), then what it runs on. Its name, its seat and its state are read where they stand.
   */
  readonly runsOn?: ((handle: string) => string | undefined) | undefined;
  readonly does?: ((handle: string) => string | undefined) | undefined;
  /** Its faces stand one step apart, whatever their names and what stands under them take. */
  readonly even?: boolean | undefined;
  /** Places it (margin, width). */
  readonly className?: string | undefined;
}

/** Everything that changes with the line-up's size. */
interface Look {
  readonly face: 44 | 36 | 32;
  /** Between the groups: 32, 28 at 32, where a phone's one line stands seven people 16 apart. */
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
  },
  36: {
    face: 36,
    groups: "gap-x-8",
    faces: "gap-x-3 gap-y-2",
    tuck: "-ms-3",
    tuckFrom: "starting:-ms-3",
    under: "gap-2",
    named: "gap-1.5",
    room: "min-w-9 max-w-18",
    caption: "label",
    name: "text-line font-medium text-foreground",
  },
  32: {
    face: 32,
    groups: "gap-x-7 @max-md:gap-x-4",
    faces: "gap-x-4 gap-y-1.5 @max-md:gap-x-2.5",
    tuck: "-ms-4 @max-md:-ms-2.5",
    tuckFrom: "starting:-ms-4 @max-md:starting:-ms-2.5",
    under: "gap-1.5",
    named: "gap-1",
    room: "min-w-8 max-w-14",
    caption: "small",
    name: "text-caption font-medium text-foreground",
  },
};

/**
 * Faces one step apart: each has the face's own room, on its seat's edge, and its words stand
 * centred under it, past that room where they are longer, up to 56 px.
 */
const EVEN = {
  faces: "gap-x-5 gap-y-2",
  tuck: "-ms-5",
  tuckFrom: "starting:-ms-5",
  room: "w-9 *:max-w-14 *:shrink-0",
} as const satisfies Partial<Look>;

/** The face's own box, whatever its room's width. */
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
  under,
  badge,
  runsOn,
  does,
  even = false,
  className,
}: CrewLineUpProps) {
  const look = even ? { ...LOOK[lineUp.size], ...EVEN } : LOOK[lineUp.size];
  return (
    <div
      className={cn("flex min-w-0 items-start", look.groups, className)}
      data-crew-line-up={lineUp.size}
    >
      {lineUp.groups.map((group) => (
        <Group
          group={group}
          key={group.kind}
          look={look}
          onFace={onFace}
          pressable={pressable}
          size={lineUp.size}
          does={does}
          runsOn={runsOn}
          badge={badge}
          under={under}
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
  under,
  badge,
  runsOn,
  does,
}: {
  readonly group: CrewLineUpGroup;
  readonly size: CrewLineUpSize;
  readonly look: Look;
  readonly onFace: CrewLineUpProps["onFace"];
  readonly pressable: CrewLineUpProps["pressable"];
  readonly under: CrewLineUpProps["under"];
  readonly badge: CrewLineUpProps["badge"];
  readonly runsOn: CrewLineUpProps["runsOn"];
  readonly does: CrewLineUpProps["does"];
}) {
  const { drawn, arrived, faded } = useComings(itemsOf(group));
  // Builds alone gives up width: its faces wrap under its caption rather than the line overflow.
  const shrinks = group.kind === "writer";
  // Nobody sits there and nobody is missed: a crew whose lead reviews has no Reviews.
  if (drawn.length === 0) return null;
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
                  size={size}
                  does={does?.(item.face.handle)}
                  runsOn={runsOn?.(item.face.handle)}
                  under={under?.(item.face.handle)}
                  badge={badge?.(item.face.handle)}
                />
              ) : item.kind === "you" ? (
                <YouSeat look={look} you={item.you} />
              ) : (
                <GhostSeat kind={group.kind} look={look} />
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
  under,
  badge,
  runsOn,
  does,
}: {
  readonly face: CrewLineUpFace;
  readonly kind: CrewMemberKind;
  readonly size: CrewLineUpSize;
  readonly look: Look;
  readonly onFace: CrewLineUpProps["onFace"];
  readonly under: ReactNode;
  readonly badge: ReactNode;
  readonly runsOn: string | undefined;
  readonly does: string | undefined;
}) {
  const says = face.why ?? does;
  const marked = face.marked ? "" : undefined;
  const ground = cn(
    "absolute transition-colors duration-150 ease-out data-marked:bg-item-picked",
    onFace !== undefined && "group-hover/face:bg-item-hover",
  );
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
        className={cn(ground, "-inset-x-1.5 -top-1.5 -bottom-1 rounded-card")}
        data-marked={marked}
      />
      <span className={cn("relative", FACE_BOX[size])}>
        <span className={cn("flex", face.rests && FACE_GREY)}>
          <MateFace
            ring={face.corner === "working"}
            shape={face.shape}
            size={look.face}
            state={face.mood}
            tint={face.tint}
          />
        </span>
        <FaceCorner corner={face.corner} />
        {badge == null ? null : (
          // Cut out of its face in the ground it stands on, lit with it.
          <span className="absolute -end-1 -bottom-1 flex rounded-full bg-(--mark-ground,var(--color-popover))">
            <span
              aria-hidden="true"
              className={cn(ground, "inset-0 rounded-full")}
              data-marked={marked}
            />
            <span className="relative flex">{badge}</span>
          </span>
        )}
      </span>
      <span className="relative flex max-w-full min-w-0 items-center gap-0.5">
        <span
          className={cn(
            "line-clamp-2 min-w-0 text-center text-balance wrap-anywhere",
            look.name,
            face.rests && "text-muted-foreground",
          )}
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
      {under == null ? null : <span className="relative -mt-0.5 flex min-w-0">{under}</span>}
    </span>
  );
  return (
    <span className="relative flex" data-crew-line-up-face={face.handle} data-crew-seat={kind}>
      <Tooltip disabled={says === undefined && runsOn === undefined}>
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
        <TooltipPopup>
          {says === undefined ? null : <span className="block">{says}</span>}
          {runsOn === undefined ? null : (
            <span className={cn("block", says !== undefined && "text-muted-foreground")}>
              {runsOn}
            </span>
          )}
        </TooltipPopup>
      </Tooltip>
    </span>
  );
}

/** A face's corner: amber while it asks the reader, red where it failed. Work is its ring's to say. */
function FaceCorner({ corner }: { readonly corner: CrewFaceCorner | null }) {
  return corner === null || corner === "working" ? null : (
    <Dot corner="top-end" tone={corner === "asks" ? "warning" : "danger"} />
  );
}

/**
 * The Mate's person in Reviews: their avatar over "You", or over a colleague's name, its corner
 * the needs-you dot while the crew's task waits on them. Not a press.
 */
function YouSeat({ you, look }: { readonly you: CrewLineUpYou; readonly look: Look }) {
  return (
    <span
      aria-label={you.label}
      className={cn("relative flex flex-col items-center", look.room, look.named)}
      role="img"
    >
      <span className="relative flex">
        <PersonAvatar name={you.name} picture={you.picture ?? null} size={look.face} />
        <FaceCorner corner={you.waits === true ? "asks" : null} />
      </span>
      <span
        className={cn("line-clamp-2 max-w-full text-center text-balance wrap-anywhere", look.name)}
      >
        {you.label}
      </span>
    </span>
  );
}

/** A seat nobody holds yet: nobody's dashed ring, which says what whoever sits there does. */
function GhostSeat({ kind, look }: { readonly kind: CrewMemberKind; readonly look: Look }) {
  const does = CREW_WORDS.seatDoes[kind];
  return (
    <span className="relative flex" data-crew-line-up-ghost={kind}>
      <Tooltip>
        <TooltipTrigger render={<span aria-label={does} className="relative flex" role="img" />}>
          <span
            aria-hidden="true"
            className={cn("flex text-muted-foreground/30", FACE_BOX[look.face])}
          >
            <NobodyRing stroke={GHOST_STROKE[look.face]} />
          </span>
        </TooltipTrigger>
        <TooltipPopup>{does}</TooltipPopup>
      </Tooltip>
    </span>
  );
}
