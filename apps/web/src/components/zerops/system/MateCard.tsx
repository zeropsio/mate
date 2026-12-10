/**
 * A Mate on its project's own page: a compact card in a grid, 64 px tall whatever the Mate says.
 * Its face stands at its left, carrying its state. Its first line is who and when (its name, when
 * it last moved) and, at the line's end, the two doors every place has, worded as on a place's
 * line: Sites and Vault (`PlaceDoors`, `look="card"`). Its second line is what it says, cut where
 * it meets a change of its that waits for review: a state's label at the line's end, under the
 * doors, never a button; an automated Mate's, after them, what it spent this month. The whole card opens its
 * conversation: what the Mate asks is answered there and on the Board, so the card carries no
 * answer of its own. Only a verb its container needs (Start) takes a
 * line under its words.
 *
 * The owner, 2026-11-10: "why not have the sites and vault quick link also … and the review done
 * properly, if its even needed on top of some state indicator"; "dont think the mate card needs
 * the top right arrow"; a door is worded, never a bare icon. 2026-11-29: "they can be more
 * compact".
 */
import { PlusIcon } from "lucide-react";
import { cloneElement, type ComponentProps, type ReactElement, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

import { drawn } from "../projects/flowSteps";
import type { MateRowProps } from "./MateRow";
import { ChangeGlyph } from "../board/ChangeGlyph";

/** The grid of a project's Mates: `MateCard`s, `ComingMateCard`s, then its `AddMateCard`. */
export function MateCards({ children }: { readonly children: ReactNode }) {
  return (
    <ul aria-label="Mates" className="grid grid-cols-2 gap-2.5 max-sm:grid-cols-1">
      {children}
    </ul>
  );
}

/** A compact card's columns: the face, its words, what stands at its first line's end. */
const CARD_GRID = "grid min-w-0 grid-cols-[40px_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5";
/**
 * A compact card's room: its two lines and the 6 px between them stand 14 px inside its edge, and
 * a door at the first line's end, 28 px tall on a 20 px line, 10 px from the card's top and its
 * end alike. In a row a taller neighbour stretched, its words stand in the card's middle.
 */
const CARD_ROOM = "flex-1 content-center py-3.5 ps-4";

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
  verbs,
  press,
  surface,
}: {
  readonly face: ReactNode;
  readonly title: ReactNode;
  readonly stamp?: ReactNode;
  readonly children: ReactNode;
  readonly end?: ReactNode;
  /** A verb only this card has, on a line under its words. */
  readonly verbs?: ReactNode;
  readonly press?: ReactElement<{ className?: string; children?: ReactNode }> | undefined;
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
      <div className={cn(CARD_GRID, CARD_ROOM, "pe-2.5")}>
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
        {end === undefined || end === null ? null : (
          // On the first line's own 20 px: a door's extra height overhangs it.
          <span className="relative z-1 col-start-3 row-start-1 -my-1 flex items-center self-center">
            {end}
          </span>
        )}
        {verbs === undefined || verbs === null ? null : (
          <span className="relative z-1 col-span-2 col-start-2 row-start-3 flex flex-wrap items-center gap-1.5 pt-2">
            {verbs}
          </span>
        )}
      </div>
    </Card>
  );
}

/** Changes of a Mate's that wait for review: how many, and whether on the viewer. */
interface MateCardChanges {
  readonly count: number;
  readonly mine: boolean;
  /** The HQ standing row's words. When absent, the card shows the review count. */
  readonly says?: string | undefined;
}

/** How a card says its changes wait: the Board lists them. */
function changesWaitLine(count: number): string {
  return count === 1 ? "1 change to review" : `${count} changes to review`;
}

/**
 * Props: `MateRowProps` less its previews (they are behind its Sites door); `doors` (its
 * `PlaceDoors`, `look="card"`); `changes` (its changes that wait for review, where its reading
 * does not already say so); `spent` (an automated Mate's spend this month, held whole at its line's
 * end); `actions` (a verb its container needs, never an answer).
 * Its words are one line whatever they say, so no state of the Mate changes the card's height.
 */
export function MateCard({
  name,
  face,
  time,
  reading,
  line,
  onOpen,
  actions,
  mark,
  doors,
  changes,
  spent,
}: Omit<MateRowProps, "parts"> & {
  readonly doors?: ReactNode;
  readonly changes?: MateCardChanges | undefined;
  readonly spent?: string | undefined;
}) {
  const said = line ?? reading.text;
  return (
    <li className="grid">
      <CompactCard
        end={drawn(doors) ? doors : null}
        face={face}
        press={onOpen === undefined ? undefined : <Button onClick={onOpen} variant="bare" />}
        stamp={time}
        surface="card-mate"
        title={
          <span className="inline-flex max-w-full items-center gap-1.5 align-top">
            <span className="min-w-0 truncate">{name}</span>
            {mark}
          </span>
        }
        verbs={drawn(actions) ? actions : null}
      >
        <MateLine title={typeof said === "string" ? said : undefined} tone={reading.tone}>
          {said}
        </MateLine>
        {changes === undefined ? null : (
          // A state's label at the line's end, under the doors: never more of what the Mate says.
          // Whole whatever the words hold: they give way, never the change. Its 20 px stand in
          // the line's own 18, so no state of the Mate changes the card's height.
          <span className="-my-px ms-auto me-0.5 flex flex-none self-center ps-1.5">
            <Badge
              data-zerops-surface="card-mate-changes"
              tone={changes.mine ? "warning" : "neutral"}
            >
              <ChangeGlyph />
              {changes.says ?? changesWaitLine(changes.count)}
            </Badge>
          </span>
        )}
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
export function AddMateCard({
  onAdd,
  onAddAutomated,
  why,
  line,
  alone = false,
}: {
  readonly onAdd: () => void;
  /** Where the reader may add an automated Mate: the card asks which kind (Aleš 12-10, one door). */
  readonly onAddAutomated?: (() => void) | undefined;
  readonly why: string | null;
  readonly line: string;
  readonly alone?: boolean;
}) {
  const card = (
    <Button
      className="group/add grid"
      data-zerops-surface="add-mate"
      disabled={why !== null}
      onClick={onAddAutomated === undefined ? onAdd : undefined}
      variant="bare"
    >
      <span className="relative grid min-w-0 grid-cols-[40px_minmax(0,1fr)] content-center gap-x-3 gap-y-1.5 rounded-card px-4 py-3.5 text-start outline-1 -outline-offset-1 outline-foreground/16 outline-dashed transition-colors duration-150 ease-out-strong group-enabled/add:group-hover/add:bg-item-hover">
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
      {onAddAutomated === undefined ? (
        card
      ) : (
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
      )}
    </li>
  );
}
