/**
 * The two rows of the layers list: a screen as a small live picture with its name and size, and
 * an element as its kind's mark and its name. A row decides nothing: what it shows was read from
 * the file (`outline.ts`), and every press goes to the list that holds it.
 */
import {
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  LockOpenIcon,
  PinIcon,
  SplitIcon,
} from "lucide-react";
import { memo, use, useEffect, useRef } from "react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Input } from "~/components/ui/input";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { TooltipWhole } from "~/components/ui/tooltip";

import { PersonAvatar } from "~/components/zerops/primitives/PersonAvatar";
import type { RoomPerson } from "~/zerops/designs/designRoom";

import { useDesignSession } from "../designSession";
import { INDENT } from "./drop";
import { KindMark } from "./KindMark";
import type { LayerRow } from "./outline";
import { PageStillsContext } from "../stage/stillsContext";

/** Where a row's content starts at depth 0, and how wide its chevron's seat is. */
export const ROW_START = 8;
export const CHEVRON = 20;

export interface RowActs {
  /** `all`: everything inside too (⌥). `also`: a screen opens beside the ones open (⇧ or ⌘). */
  readonly toggle: (row: LayerRow, all: boolean, also?: boolean) => void;
  readonly rename: (row: LayerRow, name: string | null, next: boolean) => void;
  readonly setAttribute: (row: LayerRow, name: "hidden" | "data-locked", on: boolean) => void;
}

interface RowProps {
  readonly row: LayerRow;
  readonly selected: boolean;
  /** Under the pointer, here or on the canvas. */
  readonly lit: boolean;
  /** The tint of a hand that just wrote here. */
  readonly glow: string | null;
  /** Somebody else here holds it: their face stands at its row. */
  readonly heldBy: RoomPerson | null;
  readonly renaming: boolean;
  /** Dragged rows would land in this one. */
  readonly taking: boolean;
  /** In hand: it stays where it is, dimmed, until it lands. */
  readonly dragged: boolean;
  /** A write just brought it: it fades in. */
  readonly arriving: boolean;
  /** A component's instance that differs from its component here. */
  readonly changed: boolean;
  readonly mayEdit: boolean;
  readonly acts: RowActs;
}

/**
 * The list builds its rows anew whenever what is selected changes: a row draws again only when
 * what it shows did, not because its record is a new one.
 */
function sameRow<Props extends RowProps>(before: Props, now: Props): boolean {
  for (const key of Object.keys(now) as Array<keyof Props>) {
    if (key !== "row" && before[key] !== now[key]) return false;
  }
  const a = before.row;
  const b = now.row;
  return (
    a === b ||
    (a.key === b.key &&
      a.top === b.top &&
      a.depth === b.depth &&
      a.label === b.label &&
      a.written === b.written &&
      a.words === b.words &&
      a.changed === b.changed &&
      a.kind === b.kind &&
      a.open === b.open &&
      a.hasChildren === b.hasChildren &&
      a.hidden === b.hidden &&
      a.faint === b.faint &&
      a.locked === b.locked &&
      a.absolute === b.absolute &&
      a.shownIf === b.shownIf &&
      a.within === b.within &&
      a.node === b.node)
  );
}

/** The chosen rows carry the list's keyboard focus: a ring around the whole list says less. */
const ground = (props: Pick<RowProps, "selected" | "lit" | "row">) =>
  props.selected
    ? "bg-info/16 group-focus-visible/tree:inset-ring-1 group-focus-visible/tree:inset-ring-ring/50"
    : props.lit
      ? "bg-item-hover"
      : props.row.within
        ? "bg-info/6"
        : "";

function Chevron({ row, acts }: Pick<RowProps, "row" | "acts">) {
  if (!row.hasChildren) return <span aria-hidden className="size-5 shrink-0" />;
  return (
    <Button
      aria-label={row.open ? "Close" : "Open"}
      onClick={(event) => acts.toggle(row, event.altKey, event.shiftKey || event.metaKey)}
      size="icon-2xs"
      tabIndex={-1}
      variant="ghost-muted"
    >
      <ChevronRightIcon aria-hidden className={row.open ? "rotate-90" : ""} />
    </Button>
  );
}

function NameField({ row, acts }: Pick<RowProps, "row" | "acts">) {
  return (
    <Input
      aria-label={row.node === null ? "Screen name" : "Layer name"}
      autoFocus
      defaultValue={row.written}
      onBlur={(event) => acts.rename(row, event.currentTarget.value, false)}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") acts.rename(row, null, false);
        if (event.key === "Tab") {
          event.preventDefault();
          acts.rename(row, event.currentTarget.value, true);
        }
      }}
      size="field"
    />
  );
}

/**
 * A row's ground, selected, under the pointer or around what is selected: a rounded bar inside the
 * column's margins, as a field of the properties is, never a band from edge to edge.
 */
function RowGround(props: Pick<RowProps, "selected" | "lit" | "row">) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-x-1.5 inset-y-0 -z-10 rounded-control transition-colors duration-150 ease-out ${ground(props)}`}
    />
  );
}

/**
 * A hand's tint over a row it just wrote in, on a layer of its own between the row's ground and
 * its words: it comes and goes slowly, while the ground under the pointer follows it at once.
 */
function Glow({ tint }: { readonly tint: string | null }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 transition-[background-color,box-shadow] duration-500 ease-out motion-reduce:transition-none"
      style={
        tint === null
          ? undefined
          : {
              backgroundColor: `color-mix(in oklab, var(--zerops-mate-tint-${tint}) 22%, transparent)`,
              boxShadow: `inset 2px 0 0 var(--zerops-mate-tint-${tint})`,
            }
      }
    />
  );
}

const STRUCTURE: ReadonlySet<string> = new Set([
  "row",
  "column",
  "wrap",
  "grid",
  "group",
  "table",
  "component",
]);

export const ElementRow = memo(function ElementRow(props: RowProps) {
  const { row, selected, renaming, mayEdit, acts } = props;
  // What builds the page reads a step stronger than what is written or drawn on it.
  const structure = STRUCTURE.has(row.kind);
  // Lock and eye stand on the row under the pointer and on a selected one (a finger selects);
  // a row at rest draws only what is set, so a long list is light to draw.
  const inHand = props.lit || selected;
  return (
    <div
      aria-expanded={row.hasChildren ? row.open : undefined}
      aria-level={row.depth + 1}
      aria-selected={selected}
      className={`group/row absolute inset-x-0 isolate flex items-center gap-1.5 pe-3 ${props.taking ? "inset-ring inset-ring-info" : ""} ${props.arriving ? "animate-arrive motion-reduce:animate-none" : ""}`}
      data-row={row.key}
      role="treeitem"
      style={{
        top: row.top,
        height: row.height,
        paddingInlineStart: ROW_START + row.depth * INDENT,
      }}
    >
      <RowGround {...props} />
      <Glow tint={props.glow} />
      <Guides depth={row.depth} />
      <span
        className={`flex min-w-0 flex-1 items-center gap-1.5 ${row.faint || props.dragged ? "opacity-45" : ""}`}
      >
        <Chevron acts={acts} row={row} />
        <KindMark drawn={row.drawn} kind={row.kind} />
        {renaming ? (
          <NameField acts={acts} row={row} />
        ) : (
          <RowName row={row} structure={structure} under={props.lit} />
        )}
      </span>
      {renaming ? null : (
        // Under a finger Lock and Hide stand a whole target apart.
        <span className="flex shrink-0 items-center text-icon-muted pointer-coarse:gap-6">
          <HeldBy person={props.heldBy} />
          {props.changed ? (
            <span className="mx-1 flex text-component">
              <Dot aria-label="Changed here" size="sm" tone="current" />
            </span>
          ) : null}
          {row.absolute ? <PinIcon aria-label="Placed by itself" className="size-3" /> : null}
          {row.shownIf ? (
            <SplitIcon aria-label="Shown only if, as it plays" className="ms-1 size-3" />
          ) : null}
          {mayEdit ? (
            <>
              {row.locked || inHand ? (
                <Button
                  aria-label={row.locked ? "Unlock" : "Lock"}
                  onClick={() => acts.setAttribute(row, "data-locked", !row.locked)}
                  size="icon-2xs"
                  tabIndex={-1}
                  variant="ghost-muted"
                >
                  {row.locked ? <LockIcon aria-hidden /> : <LockOpenIcon aria-hidden />}
                </Button>
              ) : null}
              {row.hidden || inHand ? (
                <Button
                  aria-label={row.hidden ? "Show" : "Hide"}
                  onClick={() => acts.setAttribute(row, "hidden", !row.hidden)}
                  size="icon-2xs"
                  tabIndex={-1}
                  variant="ghost-muted"
                >
                  {row.hidden ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              {row.locked ? <LockIcon aria-label="Locked" className="size-3" /> : null}
              {row.hidden ? <EyeOffIcon aria-label="Hidden" className="ms-1 size-3" /> : null}
            </>
          )}
        </span>
      )}
    </div>
  );
}, sameRow);

/** Somebody else here holds the row's element (or one inside a closed row): their face. */
function HeldBy({ person }: { readonly person: RoomPerson | null }) {
  if (person === null) return null;
  return (
    <span aria-label={`${person.name} has it`} className="mx-1 flex shrink-0" role="img">
      <PersonAvatar name={person.name} picture={person.picture} size={16} />
    </span>
  );
}

/**
 * A row's name: its words, the end fading where they are cut. Under the pointer it is also the
 * whole name's tooltip (only while cut); a row at rest carries no tooltip of its own.
 */
function RowName({
  row,
  structure,
  under,
}: {
  readonly row: LayerRow;
  readonly structure: boolean;
  readonly under: boolean;
}) {
  const name = (
    <span
      className={`min-w-0 flex-1 overflow-hidden text-caption whitespace-nowrap mask-r-from-90% ${row.kind === "component" ? "font-medium text-component" : structure ? "font-medium text-foreground" : "text-muted-foreground"}`}
      data-row-name
    />
  );
  const words = (
    <>
      {row.label}
      {row.words === null ? null : (
        <span className="ps-2 font-normal text-muted-foreground">{row.words}</span>
      )}
      {/* Changed inside, quietly: what it changes is said in the inspector. */}
      {row.changed ? (
        <span className="ps-2 font-normal text-muted-foreground">changed here</span>
      ) : null}
    </>
  );
  if (!under) return <span {...name.props}>{words}</span>;
  return (
    <TooltipWhole
      render={name}
      side="right"
      whole={`${row.words === null ? row.label : `${row.label}: ${row.words}`}${row.changed ? " · changed here" : ""}`}
    >
      {words}
    </TooltipWhole>
  );
}

/** One hairline per level above a row, where that level's chevrons stand: shown under the pointer. */
function Guides({ depth }: { readonly depth: number }) {
  if (depth < 2) return null;
  return (
    <>
      {Array.from({ length: depth - 1 }, (_, level) => (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-px bg-rule opacity-0 transition-opacity duration-150 group-hover/tree:opacity-100"
          key={level}
          style={{ left: ROW_START + (level + 1) * INDENT + CHEVRON / 2 }}
        />
      ))}
    </>
  );
}

/** The picture's room in a screen's row, in pixels. */
const THUMB = { width: 56, height: 36 } as const;
/** Below this width a screen is a phone's or a tablet's, and stands whole. */
const NARROW_SCREEN = 900;

/**
 * A screen as a small picture: the picture its own page drew of itself, the one the stage shows
 * (`stage/pageStills.ts`), drawn into the row; a new one takes its place in the same pixels.
 */
function ScreenThumb({ screen, title }: { readonly screen: string; readonly title: string }) {
  const stills = use(PageStillsContext);
  const width = useDesignSession((s) => s.places.get(screen)?.width ?? null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !stills || width === null) return;
    const narrow = width < NARROW_SCREEN;
    const draw = () => {
      const still = stills.now(screen);
      const scale = window.devicePixelRatio || 1;
      canvas.width = Math.round(THUMB.width * scale);
      canvas.height = Math.round(THUMB.height * scale);
      const pen = canvas.getContext("2d");
      if (!pen || !still || still.bitmap.width === 0) return;
      // A desktop page fills the row's width from its top; a phone's or a tablet's stands whole.
      const across = narrow
        ? Math.min(THUMB.width / width, THUMB.height / (width * 2.16))
        : THUMB.width / width;
      const shown = still.page.width * across * scale;
      const k = shown / still.bitmap.width;
      pen.imageSmoothingQuality = "high";
      pen.drawImage(still.bitmap, (canvas.width - shown) / 2, 0, shown, still.bitmap.height * k);
    };
    draw();
    return stills.subscribe((told) => {
      if (told === screen) draw();
    });
  }, [screen, stills, width]);
  return (
    <PictureFrame className="h-9 w-14 shrink-0" size="mark">
      <canvas
        aria-label={title}
        className="pointer-events-none absolute inset-0 size-full"
        ref={canvasRef}
        role="img"
      />
    </PictureFrame>
  );
}

export const ScreenRow = memo(function ScreenRow(props: RowProps & { readonly pinned: boolean }) {
  const { row, selected, renaming, acts } = props;
  const size = useDesignSession((s) => {
    const width = s.places.get(row.screen)?.width;
    const height = s.heights.get(row.screen);
    return width === undefined
      ? null
      : `${Math.round(width)} × ${height === undefined ? "…" : Math.round(height)}`;
  });
  return (
    <div
      aria-expanded={row.hasChildren ? row.open : undefined}
      aria-level={row.depth + 1}
      aria-selected={selected}
      className={`group/row isolate flex items-center gap-1.5 pe-3 ${props.pinned ? "bg-popover" : ""} ${props.taking ? "inset-ring inset-ring-info" : ""}`}
      data-row={row.key}
      role="treeitem"
      style={{ height: row.height, paddingInlineStart: ROW_START + row.depth * INDENT }}
    >
      <RowGround {...props} />
      <Glow tint={props.glow} />
      <span className="relative flex min-w-0 flex-1 items-center gap-1.5">
        <Chevron acts={acts} row={row} />
        <ScreenThumb screen={row.screen} title={row.label} />
        {renaming ? (
          <NameField acts={acts} row={row} />
        ) : (
          <span className="flex min-w-0 flex-1 flex-col ps-1">
            <TooltipWhole
              render={
                <span
                  className="min-w-0 truncate font-semibold text-caption text-foreground"
                  data-row-name
                />
              }
              side="right"
              whole={row.written === "" ? row.label : row.written}
            >
              {row.label}
            </TooltipWhole>
            {size === null ? null : <Text variant="meta">{size}</Text>}
          </span>
        )}
      </span>
      <HeldBy person={props.heldBy} />
    </div>
  );
}, sameRow);
