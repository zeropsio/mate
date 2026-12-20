/**
 * What stands over the Board's lanes: whose work it shows — everyone's, or one Mate's alone, picked
 * on a segmented track of the Mates with work on it (`boardMates`) — and the way that work goes
 * (`WorkWay`), its counts the lanes' own, main's the release's, then the places main and other
 * branches build. A step opens its lane; a place, its page.
 */
import { cn } from "~/lib/utils";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { UsersIcon } from "lucide-react";

import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { MateFace } from "../primitives";
import { WorkWay, type WayLead } from "../workWay/WorkWay";
import { WAY, type WayPlace } from "../workWay/workWay.logic";
import type { BoardWayFacts } from "./BoardList";

/** The track's value for everyone's work. */
const EVERYONE = "";

/** A Mate on the track: its face and its name, as the Board names it. */
export interface BoardWayMate {
  readonly projectId: string;
  readonly name: string;
  readonly tint: Parameters<typeof MateFace>[0]["tint"];
  readonly shape: Parameters<typeof MateFace>[0]["shape"];
}

/** Everyone's work, in a face's room. */
function EveryoneFace({ size }: { readonly size: 16 | 20 }) {
  return (
    <span
      className={cn(
        "grid place-items-center rounded-full bg-foreground/12 text-foreground",
        size === 16 ? "size-4" : "size-5",
      )}
    >
      <UsersIcon aria-hidden="true" className={size === 16 ? "size-3" : "size-3.5"} />
    </span>
  );
}

export function BoardWay({
  way,
  mates,
  picked,
  onPick,
  merged,
  places,
  onPlace,
}: {
  readonly way: BoardWayFacts;
  /** The Mates with work on the Board, the one with the most first. */
  readonly mates: ReadonlyArray<BoardWayMate>;
  /** The Mate whose work alone it shows; `null`: everyone's. */
  readonly picked: string | null;
  readonly onPick: (mate: string | null) => void;
  /** Merged changes the next release carries, as HQ counts them; `null`: none said. */
  readonly merged: number | null;
  readonly places: ReadonlyArray<WayPlace>;
  readonly onPlace: (place: WayPlace) => void;
}) {
  const words = MATE_BAR_WORDS.way;
  const mate = mates.find((each) => each.projectId === picked);
  const lead: WayLead =
    mate === undefined
      ? { face: <EveryoneFace size={20} />, name: words.everyone, said: words.everyoneWorks }
      : {
          face: <MateFace shape={mate.shape} size={20} state="idle" tint={mate.tint} />,
          name: mate.name,
          said: words.works(mate.name),
        };
  return (
    <div className="grid min-w-0 gap-3" data-board-way="">
      {mates.length === 0 ? null : (
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <ToggleGroup
            aria-label={BOARD_WAY_WORDS.whose}
            onValueChange={(value) => {
              const next = value[0];
              // Pressing the one shown again keeps it: the track always holds one.
              if (next === undefined) return;
              onPick(next === EVERYONE ? null : next);
            }}
            value={[picked ?? EVERYONE]}
          >
            <Toggle value={EVERYONE}>
              <EveryoneFace size={16} />
              {words.everyone}
            </Toggle>
            {mates.map((each) => (
              <Toggle key={each.projectId} value={each.projectId}>
                <MateFace shape={each.shape} size={16} state="idle" tint={each.tint} />
                {each.name}
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
      )}
      {/* The drawing at its own width: stretched over the Board it would stand lost in a wide well. */}
      <div className="w-full" style={{ maxWidth: WAY.widest }}>
        <WorkWay
          backlog={way.backlog}
          drafts={way.drafts}
          lead={lead}
          merged={merged}
          onPlace={onPlace}
          onStep={way.onStep}
          places={places}
          review={way.review}
          shown={way.shown}
        />
      </div>
    </div>
  );
}

const BOARD_WAY_WORDS = {
  whose: "Whose work the Board shows",
} as const;
