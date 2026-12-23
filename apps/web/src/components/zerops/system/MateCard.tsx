/**
 * A Mate on its project's own page: a card in a grid, one height whatever the Mate says.
 * Its face stands at its left, carrying its state. Its first line is who and when (its name, when
 * it last moved) and, at the line's end, its two doors (`PlaceDoors`, `look="card"`): its main
 * preview (`MateMainPreview`) and its Vault; in a narrow card (a phone's) they stand on a line of
 * their own under its words, so its name is never cut for them. Its second line is what it says, cut at the card's
 * edge; an automated Mate's, after it, what it spent this month. Its changes waiting for review
 * are not counted here: its main preview's pop leads to its tasks. The whole card opens its
 * conversation: what the Mate asks is answered there and on the Board, so the card carries no
 * answer of its own. Only a verb its container needs (Start) takes a
 * line under its words.
 *
 * The owner, 2026-11-10: "why not have the sites and vault quick link also … and the review done
 * properly, if its even needed on top of some state indicator"; "dont think the mate card needs
 * the top right arrow"; a door is worded, never a bare icon. 2026-12-19: its lines and doors
 * squeezed together, so it has room again: 18 px inside its edge, 8 px between its lines.
 */
import { PlusIcon } from "lucide-react";
import { cloneElement, type ComponentProps, type ReactElement, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

import { drawn } from "../projects/flowSteps";
import type { MateRowProps } from "./MateRow";

/** The grid of a project's Mates: `OverviewMateCard`s, `ComingMateCard`s, then its `OverviewAddMateCard`. */
export function MateCards({ children }: { readonly children: ReactNode }) {
  return (
    <ul aria-label="Mates" className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
      {children}
    </ul>
  );
}

/** A compact card's columns: the face, its words, what stands at its first line's end. */
const CARD_GRID = "grid min-w-0 grid-cols-[40px_minmax(0,1fr)_auto] items-start gap-x-3.5 gap-y-2";
/**
 * A card's room: its two lines and the 8 px between them stand 18 px inside its edge (20 px at
 * its start, past the face), and a door at the first line's end, 28 px tall on a 20 px line,
 * 14 px from the card's top and its end alike. In a row a taller neighbour stretched, its words
 * stand in the card's middle.
 */
const CARD_ROOM = "flex-1 content-center py-4.5 ps-5";

/**
 * One compact card on the card's own three columns: the face over both lines, the name and when
 * on the first, `end` (its doors, its menu) at that line's end, what it says across the second.
 * The two lines are the card's press, laid on the card's columns (`subgrid`) so the name gives
 * way to whatever `end` holds; `end` and `verbs` are presses of their own, over it.
 */
function CompactCard({
  face,
  title,
  stamp,
  children,
  end,
  endDrops = false,
  verbs,
  press,
  aside,
  surface,
}: {
  readonly face: ReactNode;
  readonly title: ReactNode;
  readonly stamp?: ReactNode;
  readonly children: ReactNode;
  readonly end?: ReactNode;
  /** `end` is wide: in a narrow card it drops to a line of its own under the words. */
  readonly endDrops?: boolean;
  /** A verb only this card has, on a line under its words. */
  readonly verbs?: ReactNode;
  readonly press?: ReactElement<{ className?: string; children?: ReactNode }> | undefined;
  /** The press of a mark in `title`, which may not stand inside the card's own. */
  readonly aside?: ReactNode;
  readonly surface: string;
}) {
  const body = (
    <>
      <span
        className="relative col-start-1 row-span-2 row-start-1 flex self-center *:data-[zerops-primitive=mate-face]:size-10 [&_[data-zerops-surface=sidebar-mate-owner]]:size-4.5 [&_[data-zerops-surface=sidebar-mate-owner]]:text-4xs"
        data-face=""
      >
        {face}
      </span>
      <span className="col-start-2 row-start-1 flex min-h-5 min-w-0 items-center gap-1.5">
        <span className="min-w-0 truncate text-emphasis leading-5 font-medium text-foreground">
          {title}
        </span>
        {stamp === undefined || stamp === null ? null : (
          <Text
            className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap"
            variant="meta"
          >
            {stamp}
          </Text>
        )}
      </span>
      <span className="col-span-2 col-start-2 row-start-2 flex min-w-0 items-baseline gap-1.5 pe-2">
        {children}
      </span>
    </>
  );
  const bodyClass =
    "col-span-full row-span-2 row-start-1 grid grid-cols-subgrid grid-rows-subgrid text-start outline-none";
  return (
    // The kit's well is the card's ground; the press lights it from inside, edge to edge.
    <Card data-zerops-surface={surface} variant="well">
      <div className={cn(CARD_GRID, CARD_ROOM, "pe-3.5")}>
        {press === undefined ? (
          <div className={bodyClass}>{body}</div>
        ) : (
          cloneElement(
            press,
            {
              className: cn(
                bodyClass,
                "cursor-pointer after:absolute after:inset-0 after:rounded-card after:transition-[background-color,box-shadow] after:duration-150 after:ease-out-strong hover:after:bg-item-hover focus-visible:after:ring-2 focus-visible:after:ring-ring",
              ),
              "data-face-card-press": "",
            } as object,
            body,
          )
        )}
        {aside}
        {end === undefined || end === null ? null : (
          // On the first line's own 20 px: a door's extra height overhangs it.
          <span
            className={cn(
              "relative z-1 col-start-3 row-start-1 -my-1 flex items-center self-center",
              // Its first door's icon stands on the words' edge.
              endDrops &&
                "@max-[26rem]/mate-card:col-span-2 @max-[26rem]/mate-card:col-start-2 @max-[26rem]/mate-card:row-start-3 @max-[26rem]/mate-card:-ms-2.5",
            )}
          >
            {end}
          </span>
        )}
        {verbs === undefined || verbs === null ? null : (
          <span
            className={cn(
              "relative z-1 col-span-2 col-start-2 row-start-3 flex flex-wrap items-center gap-1.5 pt-2",
              endDrops && "@max-[26rem]/mate-card:row-start-4",
            )}
          >
            {verbs}
          </span>
        )}
      </div>
    </Card>
  );
}

/**
 * Props: `MateRowProps`; `doors` (its
 * `PlaceDoors`, `look="card"`); `spent` (an automated Mate's spend this month, held whole at its line's
 * end); `actions` (a verb its container needs, never an answer).
 * Its words are one line whatever they say, so no state of the Mate changes the card's height.
 */
export function OverviewMateCard({
  name,
  face,
  time,
  reading,
  line,
  onOpen,
  actions,
  mark,
  notBuilt = null,
  doors,
  spent,
}: MateRowProps & {
  readonly doors?: ReactNode;
  readonly spent?: string | undefined;
}) {
  const said = line ?? reading.text;
  return (
    <li className="@container/mate-card grid">
      <CompactCard
        aside={notBuilt?.press}
        end={drawn(doors) ? doors : null}
        endDrops
        face={face}
        press={
          onOpen === undefined ? undefined : (
            <Button
              onClick={(event) => {
                if (notBuilt?.takes(event) !== true) onOpen();
              }}
              variant="bare"
            />
          )
        }
        stamp={time}
        surface="card-mate"
        title={
          <span className="inline-flex max-w-full items-center gap-1.5 align-top">
            <span className="min-w-0 truncate">{name}</span>
            {notBuilt?.mark}
            {mark}
          </span>
        }
        verbs={drawn(actions) ? actions : null}
      >
        <MateLine title={typeof said === "string" ? said : undefined} tone={reading.tone}>
          {said}
        </MateLine>
        {spent === undefined ? null : (
          <MateLine data-zerops-surface="card-mate-spent" held>
            · {spent}
          </MateLine>
        )}
      </CompactCard>
    </li>
  );
}

/** A compact card's words: one line cut at the card's edge; `held`: whole, the rest gives way. */
function MateLine({
  children,
  held = false,
  tone,
  ...rest
}: {
  readonly children: ReactNode;
  readonly held?: boolean;
  readonly tone?: "muted" | "ink" | "failed" | "attention" | undefined;
} & Omit<ComponentProps<"span">, "className" | "children">) {
  return (
    <span
      {...rest}
      className={cn(
        "text-body leading-4.5",
        held ? "flex-none whitespace-nowrap" : "min-w-0 truncate",
        tone === "ink"
          ? "text-foreground"
          : tone === "failed"
            ? "text-status-failed-text"
            : tone === "attention"
              ? "text-status-attention-text"
              : "text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

/**
 * A Mate still being created, as a card: its face asleep, its name, one statement of how far its
 * setup has got — amber where it stopped — and its ⋯ at its first line's end. The card opens the
 * birth's own page, which says why and who can continue.
 *
 * Props: `name`; `face` (`ComingMateFace`); `line`; `stopped`; `onOpen` (its own page; `undefined`
 * where it has none yet); `menu` (its ⋯).
 */
export function ComingMateCard({
  name,
  face,
  line,
  stopped = false,
  onOpen,
  menu,
}: {
  readonly name: string;
  readonly face: ReactNode;
  readonly line: string;
  readonly stopped?: boolean;
  readonly onOpen?: (() => void) | undefined;
  readonly menu?: ReactNode;
}) {
  return (
    // Under way it is busy; stopped, nothing is coming until someone continues it.
    <li aria-busy={stopped ? undefined : true} className="grid">
      <CompactCard
        end={drawn(menu) ? menu : null}
        face={face}
        press={onOpen === undefined ? undefined : <Button onClick={onOpen} variant="bare" />}
        surface="mate-coming"
        title={name}
      >
        <MateLine title={line} tone={stopped ? "attention" : undefined}>
          {line}
        </MateLine>
      </CompactCard>
    </li>
  );
}

/**
 * The grid's last cell: the one door that adds a Mate to the project, a dashed card on a Mate
 * card's own columns: its mark where a face stands, its words, its one line. Standing off, it
 * says why in its line. `alone`: no Mate yet, so it is the whole section, as wide as the column.
 *
 * Props: `onAdd`; `why` (why the project takes no Mate now; `null` while it does); `line` (its one
 * quiet line); `alone`.
 */
export function OverviewAddMateCard({
  onAdd,
  onAddAutomated,
  why,
  line,
  alone = false,
}: {
  readonly onAdd: () => void;
  /** The card asks which kind (one door); a menu from the first frame, so no press lands on a swap. */
  readonly onAddAutomated: () => void;
  readonly why: string | null;
  readonly line: string;
  readonly alone?: boolean;
}) {
  const card = (
    <Button
      className="group/add grid"
      data-zerops-surface="add-mate"
      disabled={why !== null}
      variant="bare"
    >
      <span className="relative grid min-w-0 grid-cols-[40px_minmax(0,1fr)] content-center gap-x-3.5 gap-y-2 rounded-card ps-5 pe-3.5 py-4.5 text-start outline-1 -outline-offset-1 outline-foreground/16 outline-dashed transition-colors duration-150 ease-out-strong group-enabled/add:group-hover/add:bg-item-hover">
        <span
          aria-hidden="true"
          className="row-span-2 flex size-10 items-center justify-center self-center rounded-full bg-foreground/4 text-muted-foreground group-disabled/add:opacity-55 *:size-5"
        >
          <PlusIcon />
        </span>
        <span className="min-h-5 max-w-full truncate text-emphasis leading-5 font-medium text-foreground group-disabled/add:opacity-55">
          Add a Mate
        </span>
        <span
          className={cn(
            "max-w-full text-body leading-4.5 text-muted-foreground",
            // Why it stands off is read whole; its one quiet line is cut at the card's edge.
            why === null ? "truncate" : "line-clamp-2 text-pretty",
          )}
        >
          {why ?? line}
        </span>
      </span>
    </Button>
  );
  return (
    <li className={cn("grid", alone && "col-span-full")}>
      <Menu>
        <MenuTrigger render={card} />
        <MenuPopup align="start" width="fit">
          <MenuItem data-zerops-surface="add-mate-kind" onClick={onAdd}>
            <span className="grid">
              <span>A Mate</span>
              <span className="text-muted-foreground">
                Its own workspace and preview, for you to work with
              </span>
            </span>
          </MenuItem>
          <MenuItem data-zerops-surface="add-automated-mate" onClick={onAddAutomated}>
            <span className="grid">
              <span>An automated Mate</span>
              <span className="text-muted-foreground">Takes tasks from the Board by itself</span>
            </span>
          </MenuItem>
        </MenuPopup>
      </Menu>
    </li>
  );
}
