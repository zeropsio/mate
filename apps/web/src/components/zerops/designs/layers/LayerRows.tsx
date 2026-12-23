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
} from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Input } from "~/components/ui/input";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { TooltipWhole } from "~/components/ui/tooltip";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { INDENT } from "./drop";
import { KindMark } from "./KindMark";
import type { LayerRow } from "./outline";
import { pictureTurn, useScreenPage } from "./screenPages";

/** Where a row's content starts at depth 0, and how wide its chevron's seat is. */
export const ROW_START = 4;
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
      a.within === b.within &&
      a.node === b.node)
  );
}

const ground = (props: Pick<RowProps, "selected" | "lit" | "row">) =>
  props.selected ? "bg-info/16" : props.lit ? "bg-item-hover" : props.row.within ? "bg-info/6" : "";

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

/** A hand's tint over a row it just wrote in; it fades with the row's own ground. */
const glowStyle = (tint: string | null) =>
  tint === null
    ? undefined
    : {
        backgroundColor: `color-mix(in oklab, var(--zerops-mate-tint-${tint}) 22%, transparent)`,
        boxShadow: `inset 2px 0 0 var(--zerops-mate-tint-${tint})`,
      };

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
      className={`group/row absolute inset-x-0 flex items-center gap-1.5 pe-1.5 transition-colors duration-500 ease-out ${ground(props)} ${props.taking ? "inset-ring inset-ring-info" : ""} ${props.arriving ? "animate-arrive motion-reduce:animate-none" : ""}`}
      data-row={row.key}
      role="treeitem"
      style={{
        top: row.top,
        height: row.height,
        paddingInlineStart: ROW_START + row.depth * INDENT,
        ...glowStyle(props.glow),
      }}
    >
      <Guides depth={row.depth} />
      <span
        className={`flex min-w-0 flex-1 items-center gap-1.5 ${row.faint || props.dragged ? "opacity-45" : ""}`}
      >
        <Chevron acts={acts} row={row} />
        <KindMark kind={row.kind} />
        {renaming ? (
          <NameField acts={acts} row={row} />
        ) : (
          <RowName row={row} structure={structure} under={props.lit} />
        )}
      </span>
      {renaming ? null : (
        <span className="flex shrink-0 items-center text-icon-muted">
          {props.changed ? (
            <span className="mx-1 flex text-component">
              <Dot aria-label="Changed here" size="sm" tone="current" />
            </span>
          ) : null}
          {row.absolute ? <PinIcon aria-label="Placed by itself" className="size-3" /> : null}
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
      className={`min-w-0 flex-1 overflow-hidden text-caption whitespace-nowrap mask-r-from-90% ${row.kind === "component" ? "font-medium text-component" : structure ? "font-medium text-foreground" : "text-foreground/80"}`}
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

/** How long a screen's row stands before its picture is drawn: a list scrolled past draws none. */
const PICTURE_REST_MS = 160;
/** How long a screen's page stands unchanged before its picture follows it: a Mate at work costs one page, not one per write. */
const PICTURE_FOLLOWS_MS = 900;
/** How long a loaded page is given to draw its styles before it takes the one before's place. */
const STYLES_SETTLE_MS = 120;
/** The picture's room in a screen's row, in pixels. */
const THUMB = { width: 56, height: 36 } as const;
/** Below this width a screen is a phone's or a tablet's, and stands whole. */
const NARROW_SCREEN = 900;

/**
 * A screen as a small live picture: the page the canvas composed for it (`screenPages.ts`), in a
 * sandboxed frame of its own scaled into the row. A new page loads behind the one standing and
 * takes its place once drawn, so the picture never blinks.
 */
function ScreenThumb({ screen, title }: { readonly screen: string; readonly title: string }) {
  const session = useDesignSessionStore();
  const page = useScreenPage(session, screen);
  const width = useDesignSession((s) => s.places.get(screen)?.width ?? null);
  const [shown, setShown] = useState<ReadonlyArray<{ key: number; document: string }>>([]);
  const [drawn, setDrawn] = useState(-1);
  const latest = shown.at(-1);
  /** What the frame now loading calls once it has drawn: it gives the turn to the next picture. */
  const turnDone = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (page === null || page === latest?.document) return;
    let giveUp: (() => void) | null = null;
    const timer = setTimeout(
      () => {
        giveUp = pictureTurn((done) => {
          turnDone.current = done;
          setShown((all) => [
            ...all.filter((each) => each.key <= drawn),
            { key: (all.at(-1)?.key ?? -1) + 1, document: page },
          ]);
        });
      },
      latest === undefined ? PICTURE_REST_MS : PICTURE_FOLLOWS_MS,
    );
    return () => {
      clearTimeout(timer);
      // Still waiting for its turn: it gives it up. Once loading, the frame's own load ends it.
      if (turnDone.current === null) giveUp?.();
    };
  }, [page, latest, drawn]);
  // A row that goes mid-load gives the turn on.
  useEffect(() => () => turnDone.current?.(), []);
  const narrow = width !== null && width < NARROW_SCREEN;
  const tall = width === null ? 0 : narrow ? Math.round(width * 2.16) : 0;
  const scale =
    width === null
      ? 0
      : narrow
        ? Math.min(THUMB.width / width, THUMB.height / tall)
        : THUMB.width / width;
  return (
    <PictureFrame className="h-9 w-14 shrink-0" size="mark">
      {width === null
        ? null
        : shown.map((frame) => (
            <iframe
              aria-hidden="true"
              className={`pointer-events-none absolute top-0 origin-top-left border-0 bg-transparent transition-opacity duration-200 ease-out motion-reduce:transition-none ${frame.key <= drawn ? "opacity-100" : "opacity-0"}`}
              key={frame.key}
              onLoad={() => {
                // Tailwind's browser build writes the page's styles just after it loads.
                setTimeout(() => {
                  setDrawn((before) => Math.max(before, frame.key));
                  setShown((all) => all.filter((each) => each.key >= frame.key));
                  turnDone.current?.();
                  turnDone.current = null;
                }, STYLES_SETTLE_MS);
              }}
              sandbox="allow-scripts"
              srcDoc={frame.document}
              style={{
                left: (THUMB.width - width * scale) / 2,
                width,
                height: narrow ? tall : Math.ceil(THUMB.height / scale),
                transform: `scale(${String(scale)})`,
              }}
              tabIndex={-1}
              title={title}
            />
          ))}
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
      className={`group/row flex items-center gap-1.5 pe-2 transition-colors duration-500 ease-out ${props.pinned ? "bg-popover" : ""} ${props.taking ? "inset-ring inset-ring-info" : ""}`}
      data-row={row.key}
      role="treeitem"
      style={{ height: row.height, paddingInlineStart: ROW_START + row.depth * INDENT }}
    >
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-0 transition-colors duration-500 ease-out ${ground(props)}`}
        style={glowStyle(props.glow)}
      />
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
    </div>
  );
}, sameRow);
