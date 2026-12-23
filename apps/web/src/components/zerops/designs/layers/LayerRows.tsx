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
import { createContext, memo, useContext, useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { TooltipWhole } from "~/components/ui/tooltip";

import { useDesignSession } from "../designSession";
import { ScreenPicture } from "../panel/ScreenPicture";
import { INDENT } from "./drop";
import { KindMark } from "./KindMark";
import type { LayerRow } from "./outline";

/** Where a row's content starts at depth 0, and how wide its chevron's seat is. */
export const ROW_START = 4;
export const CHEVRON = 20;

/** What every screen's picture is drawn with: the design's theme, components and pictures. */
export interface LayerPictures {
  readonly theme: string | null;
  readonly parts: ReadonlyMap<string, string>;
  readonly assetUrl: (file: string) => string | null;
}
export const LayerPicturesContext = createContext<LayerPictures>({
  theme: null,
  parts: new Map(),
  assetUrl: () => null,
});

export interface RowActs {
  readonly toggle: (row: LayerRow, all: boolean) => void;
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
  readonly mayEdit: boolean;
  readonly acts: RowActs;
}

const ground = (props: Pick<RowProps, "selected" | "lit" | "row">) =>
  props.selected ? "bg-info/16" : props.lit ? "bg-item-hover" : props.row.within ? "bg-info/6" : "";

function Chevron({ row, acts }: Pick<RowProps, "row" | "acts">) {
  if (!row.hasChildren) return <span aria-hidden className="size-5 shrink-0" />;
  return (
    <Button
      aria-label={row.open ? "Close" : "Open"}
      onClick={(event) => acts.toggle(row, event.altKey)}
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
      defaultValue={row.label}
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
          <TooltipWhole
            render={
              <span
                className={`min-w-0 flex-1 overflow-hidden text-caption whitespace-nowrap mask-r-from-90% ${row.kind === "component" ? "font-medium text-component" : structure ? "font-medium text-foreground" : "text-foreground/80"}`}
                data-row-name
              />
            }
            side="right"
            whole={row.label}
          >
            {row.label}
          </TooltipWhole>
        )}
      </span>
      {renaming ? null : (
        <span className="flex shrink-0 items-center text-icon-muted">
          {row.absolute ? <PinIcon aria-label="Placed by itself" className="size-3" /> : null}
          {mayEdit ? (
            <>
              <span
                className={row.locked ? "flex" : "hidden group-hover/row:flex pointer-coarse:flex"}
              >
                <Button
                  aria-label={row.locked ? "Unlock" : "Lock"}
                  onClick={() => acts.setAttribute(row, "data-locked", !row.locked)}
                  size="icon-2xs"
                  tabIndex={-1}
                  variant="ghost-muted"
                >
                  {row.locked ? <LockIcon aria-hidden /> : <LockOpenIcon aria-hidden />}
                </Button>
              </span>
              <span
                className={row.hidden ? "flex" : "hidden group-hover/row:flex pointer-coarse:flex"}
              >
                <Button
                  aria-label={row.hidden ? "Show" : "Hide"}
                  onClick={() => acts.setAttribute(row, "hidden", !row.hidden)}
                  size="icon-2xs"
                  tabIndex={-1}
                  variant="ghost-muted"
                >
                  {row.hidden ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                </Button>
              </span>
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
});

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

/** A screen's text as its picture follows it: once writes have paused, so a Mate at work costs one page, not one per write. */
function useRested<T>(value: T, ms: number): T {
  const [rested, setRested] = useState(value);
  useEffect(() => {
    if (Object.is(value, rested)) return;
    const timer = setTimeout(() => setRested(value), ms);
    return () => clearTimeout(timer);
  }, [value, rested, ms]);
  return rested;
}

/** How long a screen's row stands before its picture is drawn: a list scrolled past draws none. */
const PICTURE_REST_MS = 160;
const PICTURE_FOLLOWS_MS = 900;

function ScreenThumb({ screen, title }: { readonly screen: string; readonly title: string }) {
  const pictures = useContext(LayerPicturesContext);
  const text = useRested(
    useDesignSession((s) => s.files.get(screen)?.text ?? null),
    PICTURE_FOLLOWS_MS,
  );
  const [stood, setStood] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setStood(true), PICTURE_REST_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <PictureFrame className="h-9 w-14 shrink-0" size="mark">
      {stood && text !== null ? (
        <ScreenPicture
          assetUrl={pictures.assetUrl}
          className="size-full"
          parts={pictures.parts}
          text={text}
          theme={pictures.theme}
          title={title}
        />
      ) : null}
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
              whole={row.label}
            >
              {row.label}
            </TooltipWhole>
            {size === null ? null : <Text variant="meta">{size}</Text>}
          </span>
        )}
      </span>
    </div>
  );
});
