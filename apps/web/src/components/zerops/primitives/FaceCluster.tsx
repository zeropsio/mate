/**
 * Several Mates as one mark (FINAL rule 2): up to three faces in a 36 px box: one centred at 24 px,
 * two side by side at 21 px, overlapping, three as a triangle at 21 px; the first on top, each
 * ringed in the ground where they overlap. The left menu's project row and rail tile, the app bar's
 * and a release sheet's project mark, and one of a Mate's crews (the bar and its card, at 20) all
 * draw it; a smaller one is the same drawing scaled, so every size is one arrangement.
 *
 * The faces stand in the order given; they are drawn in their keys' order, so when the order
 * changes each travels to its new place rather than being drawn anew. A quiet face wears the
 * menu's grey (`FACE_GREY`), easing into it and out of it. While anyone it stands for works, the
 * one turning ring stands around it (`WorkRing`), a circle, or a lone face's own outline; while one asks, the needs-you dot in the box's
 * upper end corner, outside the faces. How many more it stands for is the caller's to draw: beside
 * it, or (the menu's) over its corner as `children`.
 */
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { useState, type CSSProperties, type ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Dot } from "../../ui/dot";
import { FACE_GREY, FACE_PAINT_EASE } from "../menuFace";
import { MateFace } from "./MateFace";
import { WorkRing } from "./WorkRing";

/** One face in a cluster. */
export interface FaceClusterFace {
  readonly key: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly state: MateMarkState;
  /** Its state was read, not remembered: only then does it greet a change (`greets`). */
  readonly known?: boolean | undefined;
  /** A mark on the face's own corner (the menu's owner mark), in the face's box. */
  readonly mark?: ReactNode;
  /** How the face is worn: the menu's grey for a Mate that is not the viewer's. */
  readonly className?: string | undefined;
  /** It recedes beside the faces that matter: the menu's grey, eased in and out. */
  readonly quiet?: boolean | undefined;
}

/** 36 the menu's; 32 a card's; 20 a row's, the bar's or a sheet's; 16 a project's mark in a row. */
export type FaceClusterSize = 36 | 32 | 20 | 16;

/**
 * The ground it is drawn on, which rings its overlapping faces and cuts its corner: the menu's own
 * (`--menu-ground`), a card's, a popover's, the toolbar's,
 * the ground of the app bar's place switch (`PlaceSwitch`).
 */
const GROUND = {
  menu: undefined,
  card: "var(--color-card)",
  popover: "var(--color-popover)",
  toolbar: "var(--color-toolbar)",
  muted: "var(--place-switch-ground, var(--color-muted))",
} as const;

export type FaceClusterGround = keyof typeof GROUND;

/** A smaller cluster is the 36 px one scaled from its top start corner. */
const SCALED: Record<
  Exclude<FaceClusterSize, 36>,
  { readonly box: string; readonly scale: string }
> = {
  32: { box: "size-8", scale: "scale-[calc(32/36)]" },
  20: { box: "size-5", scale: "scale-[calc(20/36)]" },
  16: { box: "size-4", scale: "scale-[calc(16/36)]" },
};

export function FaceCluster({
  faces,
  size = 36,
  works = false,
  asks = false,
  ground = "menu",
  greets = false,
  label,
  surface,
  className,
  children,
}: {
  /** At most three, the first on top; past three, none is drawn. */
  readonly faces: ReadonlyArray<FaceClusterFace>;
  readonly size?: FaceClusterSize;
  /** Someone it stands for works now: the turning ring around it. */
  readonly works?: boolean;
  /** Someone it stands for asks the reader: the needs-you dot in its corner. */
  readonly asks?: boolean;
  readonly ground?: FaceClusterGround;
  /** Its faces greet the changes of pose they watch (`MateFace`'s `greets`). */
  readonly greets?: boolean;
  /** What it stands for, where it stands for a name; absent, it is decoration beside words. */
  readonly label?: string | undefined;
  readonly surface?: string | undefined;
  /** Places it. */
  readonly className?: string | undefined;
  /** Drawn in the faces' box, over them: the menu's "+N". */
  readonly children?: ReactNode;
}) {
  const shown = faces.slice(0, 3);
  // The faces it first painted are simply there; a face that comes into the three later (one that
  // asks or works rising from "+N") fades in at its place, never cut in.
  const [painted] = useState(() => new Set(shown.map((face) => face.key)));
  const place = new Map(shown.map((face, index) => [face.key, index]));
  // Drawn in one order whoever leads, so a new lead travels rather than being drawn anew.
  const drawn = shown.toSorted((left, right) => left.key.localeCompare(right.key));
  const count = shown.length;
  const groundOf = GROUND[ground];
  const style = {
    ...(groundOf === undefined ? {} : { "--menu-ground": groundOf }),
    "--mark-ground": groundOf ?? "var(--menu-ground)",
  } as CSSProperties;
  const box = (
    <span className="relative block size-9">
      {drawn.map((face) => (
        <span
          className={cn(
            clusterPlace(count, place.get(face.key) ?? 0),
            FACE_PAINT_EASE,
            !painted.has(face.key) && "motion-safe:animate-arrive",
            face.quiet === true && FACE_GREY,
            face.className,
          )}
          key={face.key}
        >
          <MateFace
            className="size-full"
            greets={greets}
            known={face.known ?? true}
            ring={count === 1 ? works : undefined}
            shape={face.shape}
            size={24}
            state={face.state}
            tint={face.tint}
          />
          {face.mark}
        </span>
      ))}
      {children}
    </span>
  );
  const scaled = size === 36 ? null : SCALED[size];
  return (
    <span
      aria-hidden={label === undefined ? true : undefined}
      aria-label={label}
      className={cn("relative block shrink-0", scaled === null ? "size-9" : scaled.box, className)}
      data-face-cluster={size}
      data-zerops-surface={surface}
      role={label === undefined ? undefined : "img"}
      style={style}
    >
      {scaled === null ? (
        box
      ) : (
        <span className={cn("absolute top-0 left-0 origin-top-left", scaled.scale)}>{box}</span>
      )}
      {count === 1 ? null : <WorkRing around="circle" on={works} size={size} />}
      {asks ? (
        // In the box's upper end corner, the one place no face stands, cut out of the ground.
        <span
          className={cn(
            "absolute grid size-3 place-items-center rounded-full bg-(--mark-ground) ring-2 ring-(--mark-ground)",
            size >= 32 ? "-end-0.5 -top-0.5" : "-end-1.5 -top-1.5",
          )}
        >
          <Dot size={size >= 32 ? "md" : "sm"} tone="warning" />
        </span>
      ) : null}
    </span>
  );
}

/**
 * A face's place: one centred at 24 px; two at 21 px side by side on the box's middle, the first
 * over the second's start; three at 21 px as a triangle, the first on top; each ringed in the
 * ground (`--menu-ground`) where they overlap, travelling to its new place when the order changes.
 */
const CLUSTER_FACE =
  "absolute top-0 left-0 block motion-safe:transition-[translate] motion-safe:duration-200 motion-safe:ease-out-strong [&_[data-mate-face-body]_path]:stroke-(--menu-ground) [&_[data-mate-face-body]_path]:stroke-3 [&_[data-mate-face-body]_path]:[paint-order:stroke] [&_[data-mate-face-body]_path]:[stroke-linejoin:round] [&_[data-mate-face-body]_path]:[vector-effect:non-scaling-stroke] [&_[data-mate-face-body]_svg]:overflow-visible";

const PLACES: Readonly<Record<number, ReadonlyArray<string>>> = {
  1: [`${CLUSTER_FACE} size-6 translate-1.5`],
  2: [
    `${CLUSTER_FACE} z-3 size-5.25 translate-y-[7.5px]`,
    `${CLUSTER_FACE} z-2 size-5.25 translate-x-3.75 translate-y-[7.5px]`,
  ],
  3: [
    `${CLUSTER_FACE} z-3 size-5.25 translate-x-[7.5px]`,
    `${CLUSTER_FACE} z-2 size-5.25 translate-y-3.75`,
    `${CLUSTER_FACE} z-1 size-5.25 translate-3.75`,
  ],
};

function clusterPlace(count: number, at: number): string {
  return PLACES[count]?.[at] ?? `${CLUSTER_FACE} size-6`;
}
