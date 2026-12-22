import {
  FaceCluster,
  type FaceClusterGround,
  type FaceClusterSize,
} from "~/components/zerops/primitives";

import { KIT_CREWMATES, type KitCrewmate } from "./playground/crewmates";

/**
 * Invented crewmates as their one small mark, and how many more beside it: the first works where
 * the mark works, the last drawn asks where it asks.
 */
export function CrewmatesMark({
  who,
  size = 32,
  ground = "card",
  works = false,
  asks = false,
}: {
  readonly who: ReadonlyArray<KitCrewmate>;
  readonly size?: FaceClusterSize;
  readonly ground?: FaceClusterGround;
  readonly works?: boolean;
  readonly asks?: boolean;
}) {
  const drawn = who.slice(0, 3).map((each) => KIT_CREWMATES[each]);
  return (
    <span className="flex items-center gap-1">
      <FaceCluster
        asks={asks}
        faces={drawn.map(({ handle, tint, shape }, index) => {
          const state =
            asks && index === drawn.length - 1
              ? ("needs" as const)
              : works && index === 0
                ? ("working" as const)
                : ("idle" as const);
          return { key: handle, tint, shape, state, quiet: works && state === "idle" };
        })}
        ground={ground}
        size={size}
        works={works}
      />
      {who.length <= 3 ? null : (
        <span className="text-caption font-medium text-muted-foreground tabular-nums">{`+${String(who.length - 3)}`}</span>
      )}
    </span>
  );
}
