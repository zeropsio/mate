/**
 * A group's faces, as the menu's group row and the closed menu's group tile wear them.
 */
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";

import { FACE_GREY } from "./menuFace";
import { MateOwnerMark } from "./MateOwnerMark";
import { FaceCluster, type FaceClusterGround, type FaceClusterSize } from "./primitives";
import type { BadgeSeat } from "./SidebarMateRow.logic";

/** One face in a group's avatar, as its own row would wear it. */
export interface ClusterFace {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly state: MateMarkState;
  /** Its state was read, not remembered: only then does it greet a change. */
  readonly known: boolean;
  /** A colleague's: their mark on its corner; in the menu its face grey (`othersGrey`). */
  readonly badge: BadgeSeat | null;
}

/**
 * A group's faces in the face's column (the owner, 2026-10-12: "when more it would be project"), as
 * `FaceCluster` draws them: the lead in front — the one that asks the viewer, else the one at work,
 * else the newest words — and past three, how many more over its corner. Each wears its row's state
 * and its owner's mark. When the lead changes, the faces travel to their new places.
 */
export function ProjectCluster({
  faces,
  more,
  size = 36,
  ground = "menu",
  label,
  className,
  works = false,
  othersGrey = false,
}: {
  readonly faces: ReadonlyArray<ClusterFace>;
  readonly more: number;
  readonly size?: FaceClusterSize;
  readonly ground?: FaceClusterGround;
  readonly label?: string | undefined;
  readonly className?: string | undefined;
  /** One of the group's Mates works, itself or its crews: the turning ring around its faces. */
  readonly works?: boolean;
  /** In the menu, the faces of Mates not the viewer's wear grey, as a lone Mate's does. */
  readonly othersGrey?: boolean;
}) {
  const count = Math.min(faces.length, 3);
  return (
    <FaceCluster
      className={className}
      faces={faces.map((face, at) => {
        // A person stands only on the cluster's outer corner, the seat a lone Mate's wears: the
        // face there carries its owner, and a face in front would set its owner in the cluster's
        // middle (the owner, 2026-10-12). With a "+N" in that corner, none does.
        const outer = count === 2 ? at === 1 : count === 3 ? at === 2 : true;
        return {
          key: face.projectId,
          tint: face.tint,
          shape: face.shape,
          state: face.state,
          known: face.known,
          ...(othersGrey && face.badge !== null ? { className: FACE_GREY } : {}),
          mark:
            face.badge === null ? null : (
              <MateOwnerMark
                className={
                  outer && more === 0
                    ? "top-auto -right-0.5 -bottom-0.5 left-auto size-3.5 text-4xs ring-2 ring-(--menu-ground) transition-opacity duration-200 ease-out-strong"
                    : "top-auto -right-0.5 -bottom-0.5 left-auto size-3.5 text-4xs opacity-0 ring-2 ring-(--menu-ground) transition-opacity duration-200 ease-out-strong"
                }
                seat={face.badge}
              />
            ),
        };
      })}
      greets
      ground={ground}
      label={label}
      size={size}
      surface={size === 36 ? "sidebar-project-faces" : undefined}
      works={works}
    >
      {more > 0 ? (
        <span className="absolute -right-2.75 -bottom-1.5 z-4 grid h-4 min-w-5.5 place-items-center rounded-full bg-sidebar-row-active px-1 text-3xs leading-4 font-semibold text-sidebar-foreground tabular-nums ring-2 ring-(--menu-ground)">{`+${String(more)}`}</span>
      ) : null}
    </FaceCluster>
  );
}
