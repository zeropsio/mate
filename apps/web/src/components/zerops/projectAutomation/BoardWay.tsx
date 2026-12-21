/**
 * What stands over the Board's lanes, in one well across the page's column (`BoardTop`): whose work
 * it shows — everyone's, or one Mate's alone, picked on a segmented track of the Mates with work on
 * it (`boardMates`), centred over the drawing it changes — with the Board's Task sources at the
 * well's end; then the way that work goes (`WayFrame`), centred at its own width, its counts the
 * lanes' own, main's the release's, then the places main and other branches build; then the Board's
 * pool. A step opens its lane; a place, its page.
 */
import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { UsersIcon } from "lucide-react";

import { Card } from "../../ui/card";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { MateFace } from "../primitives";
import { WayFrame, type WayLead } from "../workWay/WorkWay";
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
  sources,
  pool,
}: {
  /** The lanes' counts and presses; absent while they are read, or while the sources page stands. */
  readonly way: BoardWayFacts | undefined;
  /** The Mates with work on the Board, the one with the most first. */
  readonly mates: ReadonlyArray<BoardWayMate>;
  /** The Mate whose work alone it shows; `null`: everyone's. */
  readonly picked: string | null;
  readonly onPick: (mate: string | null) => void;
  /** Merged changes the next release carries, as HQ counts them; `null`: none said. */
  readonly merged: number | null;
  readonly places: ReadonlyArray<WayPlace>;
  readonly onPlace: (place: WayPlace) => void;
  /** The Board's Task sources toggle. */
  readonly sources: ReactNode;
  /** The Board's pool (`PoolLine`); absent where no automated Mate works it. */
  readonly pool?: ReactNode;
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
    <BoardTop
      drawing={
        way === undefined ? undefined : (
          <WayFrame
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
        )
      }
      pool={pool}
      sources={sources}
      track={
        mates.length === 0 ? undefined : (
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
        )
      }
    />
  );
}

/**
 * The Board's head: one well across the page's column, so its edges are the lanes' own. Its top
 * line holds the Mate track in the middle, over the drawing it changes, and the Task sources toggle
 * at its end; the drawing under them, centred at its own width (stretched over the column it would
 * stand lost); the pool under the drawing. On a phone the track takes the line's room and scrolls,
 * the toggle after it. With no drawing it is that line alone, with no well.
 */
export function BoardTop({
  track,
  sources,
  drawing,
  pool,
}: {
  readonly track?: ReactNode;
  readonly sources: ReactNode;
  readonly drawing?: ReactNode;
  readonly pool?: ReactNode;
}) {
  const parts = (
    <>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 max-sm:flex">
        <span aria-hidden="true" className="max-sm:hidden" />
        <div className="-my-1 min-w-0 overflow-x-auto py-1 max-sm:flex-1">{track}</div>
        <div className="flex shrink-0 justify-self-end">{sources}</div>
      </div>
      {drawing === undefined ? null : (
        <div className="mx-auto w-full" style={{ maxWidth: WAY.widest }}>
          {drawing}
        </div>
      )}
      {pool === undefined || pool === null ? null : (
        <div className="flex min-w-0 justify-center">{pool}</div>
      )}
    </>
  );
  // Without the drawing (the lanes read, the sources page open) its line stands on the page, each
  // press where it stands in the well, so no empty well stands over the page.
  return drawing === undefined ? (
    <div className={TOP} data-board-way="">
      {parts}
    </div>
  ) : (
    <Card data-board-way="" variant="well">
      <div className={TOP}>{parts}</div>
    </Card>
  );
}

/** The head's room: its parts 12 px apart, inset in the well, the same with no well. */
const TOP = "flex min-w-0 flex-col gap-3 px-4 py-3 max-sm:px-3";

const BOARD_WAY_WORDS = {
  whose: "Whose work the Board shows",
} as const;
