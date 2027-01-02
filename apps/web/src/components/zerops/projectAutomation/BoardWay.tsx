/**
 * What stands over the Board's lanes (`BoardTop`): its title with the press to Task sources at the
 * line's end; whose work it shows — all of it, or some Mates' alone, picked on pills of the Mates
 * with work on it (`boardMates`); then, in one well across the
 * page's column, the way that work goes (`WayFrame`), centred at the width it draws, its counts the
 * lanes' own, main's the release's, then the places main and other branches build; then the Board's
 * pool. A step opens its lane; a place, its page.
 */
import { listWords } from "@t3tools/shared/listWords";
import type { ReactNode } from "react";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { ArrowLeftIcon, Settings2Icon, UsersIcon } from "lucide-react";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { PageHeader } from "../../ui/page-header";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { FACE_GREY, FACE_PAINT_EASE } from "../menuFace";
import { MateFace } from "../primitives";
import { WayFrame, WayFrameHeld, type WayLead } from "../workWay/WorkWay";
import type { WayPlace } from "../workWay/workWay.logic";
import { BoardHelp } from "./BoardHelp";
import type { BoardWayFacts } from "./BoardList";
import { SOURCES_WORDS } from "./projectAutomation.logic";

/**
 * The filter's value for everyone's work: a word no project id is, never the empty string, which the
 * kit's toggle takes for no value and so never shows pressed.
 */
const EVERYONE = "everyone";

/** A Mate of the filter: its face and its name, as the Board names it. */
export interface BoardWayMate {
  readonly projectId: string;
  readonly name: string;
  readonly tint: Parameters<typeof MateFace>[0]["tint"];
  readonly shape: Parameters<typeof MateFace>[0]["shape"];
}

/** Everyone's work, in a face's room. */
function EveryoneFace() {
  return (
    <span className="grid size-5 place-items-center rounded-full bg-foreground/12 text-foreground">
      <UsersIcon aria-hidden="true" className="size-3.5" />
    </span>
  );
}

/** The drawing's lead while it shows everyone's work. */
export const EVERYONE_LEAD: WayLead = {
  face: <EveryoneFace />,
  name: MATE_BAR_WORDS.way.everyone,
  said: MATE_BAR_WORDS.way.everyoneWorks,
};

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
  /**
   * The lanes' counts and presses; `null` while they are read, the drawing's room held; absent
   * while the sources page stands.
   */
  readonly way: BoardWayFacts | null | undefined;
  /** The Mates with work on the Board, the one with the most first. */
  readonly mates: ReadonlyArray<BoardWayMate>;
  /** The Mates whose work alone it shows; none: everyone's. */
  readonly picked: ReadonlyArray<string>;
  readonly onPick: (mates: ReadonlyArray<string>) => void;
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
  const shown = mates.filter((each) => picked.includes(each.projectId));
  const [mate] = shown;
  const names = listWords(shown.map((each) => each.name));
  const lead: WayLead =
    mate === undefined
      ? EVERYONE_LEAD
      : shown.length > 1
        ? { face: <EveryoneFace />, name: names, said: words.workTogether(names) }
        : {
            face: <MateFace shape={mate.shape} size={20} state="idle" tint={mate.tint} />,
            name: mate.name,
            said: words.works(mate.name),
          };
  return (
    <BoardTop
      drawing={
        way === undefined ? undefined : way === null ? (
          <WayFrameHeld merged={merged} places={places} />
        ) : (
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
      filter={
        // The sources page lists no one's work.
        // It comes with the drawing, once the lanes it filters are read.
        way == null || mates.length === 0 ? undefined : (
          <MateFilter mates={mates} onPick={onPick} picked={picked} />
        )
      }
    />
  );
}

/** Whose work the Board shows: All, or the Mates picked, any of them together. */
export function MateFilter({
  mates,
  picked,
  onPick,
}: {
  readonly mates: ReadonlyArray<BoardWayMate>;
  /** The Mates whose work alone it shows; none: all of it. */
  readonly picked: ReadonlyArray<string>;
  readonly onPick: (mates: ReadonlyArray<string>) => void;
}) {
  return (
    <ToggleGroup
      aria-label={BOARD_WAY_WORDS.whose}
      multiple
      onValueChange={(value) => {
        // All lets go of every Mate; a Mate let go of last gives All back.
        const all = picked.length > 0 && value.includes(EVERYONE);
        onPick(all ? [] : value.filter((each) => each !== EVERYONE));
      }}
      value={picked.length === 0 ? [EVERYONE] : [...picked]}
      variant="pill"
    >
      <Toggle value={EVERYONE}>{BOARD_WAY_WORDS.all}</Toggle>
      {mates.map((each) => (
        <Toggle className="group/row" key={each.projectId} value={each.projectId}>
          <MateFace
            // Grey stands for work left out: with All, no one's is.
            className={
              picked.length === 0 || picked.includes(each.projectId) ? FACE_PAINT_EASE : FACE_GREY
            }
            shape={each.shape}
            size={20}
            state="idle"
            tint={each.tint}
          />
          {BOARD_WAY_WORDS.work(each.name)}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

/**
 * The Board's head: its title, with the press to Task sources at the line's end; under it whose
 * work it shows, over the drawing and the lanes it filters; then the drawing alone in its well
 * across the column, centred at the width it draws (`WayPlan.extent`), and the pool under the
 * drawing. On a phone the filter scrolls sideways, the press its icon alone. With no drawing it is
 * its title and what it shows alone.
 */
export function BoardTop({
  filter,
  sources,
  drawing,
  pool,
}: {
  /** Whose work it shows (`MateFilter`). */
  readonly filter?: ReactNode;
  readonly sources: ReactNode;
  readonly drawing?: ReactNode;
  readonly pool?: ReactNode;
}) {
  return (
    <div className="group/section flex min-w-0 flex-col gap-6" data-board-way="">
      <PageHeader
        actions={sources}
        help={<BoardHelp />}
        size="display"
        title={BOARD_WAY_WORDS.title}
      />
      {filter === undefined ? null : (
        // Its focus ring stands inside the scroll, which cuts what stands past it.
        <div className="-m-1 min-w-0 overflow-x-auto p-1">{filter}</div>
      )}
      {drawing === undefined ? null : (
        <Card variant="well">
          <div className="flex min-w-0 flex-col gap-3 px-4 py-5 max-sm:px-3 max-sm:py-4">
            {drawing}
            {pool === undefined || pool === null ? null : (
              <div className="flex min-w-0 justify-center">{pool}</div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

/**
 * The head's press to the Task sources page at the title's end, and on that page the way back to
 * the lanes, in its place.
 */
export function SourcesPress({
  open,
  onPress,
}: {
  /** The sources page stands open: the press goes back to the Board. */
  readonly open: boolean;
  readonly onPress: () => void;
}) {
  const words = open ? MATE_BAR_WORDS.board : SOURCES_WORDS.name;
  return (
    <Button aria-label={words} onClick={onPress} variant={open ? "ghost" : "secondary"}>
      {open ? <ArrowLeftIcon aria-hidden="true" /> : <Settings2Icon aria-hidden="true" />}
      <span className="max-sm:sr-only">{words}</span>
    </Button>
  );
}

const BOARD_WAY_WORDS = {
  title: "Task Board",
  whose: "Whose work the Board shows",
  all: "All",
  work: (mateName: string) => `${mateName}\u2019s work`,
} as const;
