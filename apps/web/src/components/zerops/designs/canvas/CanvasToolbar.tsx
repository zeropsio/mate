/**
 * The canvas's one bar, at the bottom centre: move and hand; frame, rectangle, ellipse, text and
 * note; undo and everybody's recent changes; the zoom; asking the Mate. What has a key and is
 * seldom reached by eye (scale, redo) stays on its key, in ⌘P and in the right-press menu.
 */
import {
  ChevronUpIcon,
  CircleIcon,
  HexagonIcon,
  HighlighterIcon,
  StarIcon,
  HistoryIcon,
  FrameIcon,
  HandIcon,
  MousePointer2Icon,
  SquareIcon,
  StickyNoteIcon,
  PenToolIcon,
  TypeIcon,
  Undo2Icon,
} from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { memo, useState } from "react";

import { agoWords } from "@t3tools/shared/timeWords";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from "~/components/ui/menu";
import { Separator } from "~/components/ui/separator";
import { Toolbar } from "~/components/ui/toolbar";

import { useDesignSession, type CanvasTool } from "../designSession";
import { actById } from "./canvasActs";
import { ASK_KEYS } from "../panel/designPointing";
import { Tip } from "./Tip";

interface ToolEntry {
  readonly tool: CanvasTool;
  readonly Icon: ComponentType<{ "aria-hidden"?: boolean }>;
}

const SELECT_TOOLS: ReadonlyArray<ToolEntry> = [
  { tool: "move", Icon: MousePointer2Icon },
  { tool: "hand", Icon: HandIcon },
];

const MAKE_TOOLS: ReadonlyArray<ToolEntry> = [
  { tool: "frame", Icon: FrameIcon },
  { tool: "rectangle", Icon: SquareIcon },
  { tool: "ellipse", Icon: CircleIcon },
  { tool: "polygon", Icon: HexagonIcon },
  { tool: "star", Icon: StarIcon },
  { tool: "text", Icon: TypeIcon },
  { tool: "pen", Icon: PenToolIcon },
];

/** A note: the one making tool a finger keeps, for those who look and comment on a phone. */
const NOTE_TOOL: ToolEntry = { tool: "note", Icon: StickyNoteIcon };
/** Draws over the screens: a note that says it with a line. */
const MARKER_TOOL: ToolEntry = { tool: "marker", Icon: HighlighterIcon };

export const CanvasToolbar = memo(function CanvasToolbar({
  onAsk,
  askLabel,
  pageTool,
  stop,
}: {
  readonly onAsk?: (() => void) | undefined;
  readonly askLabel?: string | undefined;
  readonly pageTool?: ReactNode;
  /** Stops what is drawing, beside Ask; nothing while nobody draws. */
  readonly stop?: ReactNode;
}) {
  const tool = useDesignSession((s) => s.heldTool ?? s.tool);
  const setTool = useDesignSession((s) => s.setTool);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const canUndo = useDesignSession((s) => s.mayEdit && s.undo.some((c) => c.by === "You"));
  const undo = useDesignSession((s) => s.undoChange);

  // A tool's name and key are its act's, as ⌘P and the shortcuts sheet say them.
  const toolButton = (entry: ToolEntry) => {
    const act = actById(`tool-${entry.tool}`);
    const name = act?.name ?? entry.tool;
    return (
      <Tip key={entry.tool} keys={act?.keys} label={name}>
        <Button
          aria-label={name}
          aria-pressed={tool === entry.tool}
          data-pressed={tool === entry.tool || undefined}
          onClick={() => setTool(entry.tool)}
          size="icon-sm"
          variant="ghost"
        >
          <entry.Icon aria-hidden />
        </Button>
      </Tip>
    );
  };

  return (
    <Toolbar aria-label="Canvas tools" data-canvas-chrome size="stage">
      {SELECT_TOOLS.map(toolButton)}
      {mayEdit ? (
        <>
          {/* Under a finger the canvas is looked at, pointed at and typed in: no drawing tools.
              A narrow canvas folds them into one press, the last one used standing on it. */}
          <span className="contents pointer-coarse:hidden">
            <Separator className="mx-1 h-4" orientation="vertical" />
            <span className="contents @max-xl:hidden">{MAKE_TOOLS.map(toolButton)}</span>
            <span className="hidden @max-xl:contents">
              <FoldedShapes tool={tool} onTool={setTool} />
            </span>
          </span>
          {toolButton(NOTE_TOOL)}
          <span className="contents pointer-coarse:hidden">{toolButton(MARKER_TOOL)}</span>
          {pageTool}
          {/* Undo stands on every canvas, a phone's first of all: a finger slips. A narrower canvas
              lets go of the recent changes, which have keys, and of the rule before undo. */}
          <span className="contents @max-md:hidden">
            <Separator className="mx-1 h-4" orientation="vertical" />
          </span>
          <Tip keys={actById("undo")?.keys} label={actById("undo")?.name ?? "Undo"}>
            <Button
              aria-label="Undo"
              disabled={!canUndo}
              onClick={undo}
              size="icon-sm"
              variant="ghost"
            >
              <Undo2Icon aria-hidden />
            </Button>
          </Tip>
          <span className="contents @max-md:hidden">
            <ChangeHistory />
          </span>
        </>
      ) : null}
      <Separator className="mx-1 h-4" orientation="vertical" />
      <ZoomMenu />
      {stop}
      {onAsk && askLabel ? (
        <span className="ms-1 flex">
          <Tip keys={ASK_KEYS} label="About what is selected">
            {/* The bar's one main press, at the chrome's size, quieter than the selection it is about. */}
            <Button onClick={() => onAsk()} size="xs" variant="secondary">
              {askLabel}
            </Button>
          </Tip>
        </span>
      ) : null}
    </Toolbar>
  );
});

/**
 * The drawing tools as one press, for a narrow canvas: the last one used stands on it and takes
 * a press; the menu beside it offers every one.
 */
function FoldedShapes({
  tool,
  onTool,
}: {
  readonly tool: CanvasTool;
  readonly onTool: (tool: CanvasTool) => void;
}) {
  const [last, setLast] = useState<ToolEntry>(MAKE_TOOLS[0]!);
  const now = MAKE_TOOLS.find((entry) => entry.tool === tool);
  if (now !== undefined && now !== last) setLast(now);
  const act = actById(`tool-${last.tool}`);
  return (
    <>
      <Tip keys={act?.keys} label={act?.name ?? last.tool}>
        <Button
          aria-label={act?.name ?? last.tool}
          aria-pressed={tool === last.tool}
          data-pressed={tool === last.tool || undefined}
          onClick={() => onTool(last.tool)}
          size="icon-sm"
          variant="ghost"
        >
          <last.Icon aria-hidden />
        </Button>
      </Tip>
      <Menu>
        <Tip label="Drawing tools">
          <MenuTrigger
            render={<Button aria-label="Drawing tools" size="icon-2xs" variant="ghost" />}
          >
            <ChevronUpIcon aria-hidden />
          </MenuTrigger>
        </Tip>
        <MenuPopup align="center" side="top">
          {MAKE_TOOLS.map((entry) => {
            const each = actById(`tool-${entry.tool}`);
            return (
              <MenuItem key={entry.tool} onClick={() => onTool(entry.tool)}>
                <entry.Icon aria-hidden />
                {each?.name ?? entry.tool}
                {each?.keys ? <MenuShortcut>{each.keys}</MenuShortcut> : null}
              </MenuItem>
            );
          })}
        </MenuPopup>
      </Menu>
    </>
  );
}

/**
 * The view's scale, and every way to change it by eye: the bar holds this one press, the keys and
 * the wheel do the rest.
 */
function ZoomMenu() {
  const zoom = useDesignSession((s) => s.view.zoom);
  const zoomTo = useDesignSession((s) => s.zoomTo);
  const fit = useDesignSession((s) => s.fit);
  const fitSelection = useDesignSession((s) => s.fitSelection);
  const hasSelection = useDesignSession((s) => s.selection.kind !== "none");
  return (
    <Menu>
      <Tip label="Zoom">
        <MenuTrigger render={<Button aria-label="Zoom" size="xs" variant="ghost" />}>
          <span className="inline-block min-w-9 text-center font-normal tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
        </MenuTrigger>
      </Tip>
      <MenuPopup align="center" side="top">
        {/* Each named and keyed as its act is, in ⌘P and the shortcuts sheet. */}
        <ZoomItem act="zoom-fit" onClick={() => fit()} />
        <ZoomItem act="zoom-selection" disabled={!hasSelection} onClick={() => fitSelection()} />
        <ZoomItem act="zoom-100" onClick={() => zoomTo(1)} />
        <MenuSeparator />
        <ZoomItem act="zoom-in" keepOpen onClick={() => zoomTo(zoom * 2)} />
        <ZoomItem act="zoom-out" keepOpen onClick={() => zoomTo(zoom / 2)} />
      </MenuPopup>
    </Menu>
  );
}

/** A zoom act as the zoom menu's row: its act's name and key. */
function ZoomItem(props: {
  readonly act: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly keepOpen?: boolean;
}) {
  const act = actById(props.act);
  return (
    <MenuItem
      closeOnClick={!props.keepOpen}
      disabled={props.disabled ?? false}
      onClick={props.onClick}
    >
      {act?.name ?? props.act}
      {act?.keys ? <MenuShortcut>{act.keys}</MenuShortcut> : null}
    </MenuItem>
  );
}

/** How many changes the history menu lists, newest first. */
const HISTORY_SHOWN = 8;

/**
 * Everybody's latest changes to the design, who made each and on which screen: a press takes
 * that one back. ⌘Z takes back only the person's own.
 */
function ChangeHistory() {
  const changes = useDesignSession((s) => s.undo);
  const takeBack = useDesignSession((s) => s.takeBackChange);
  const nameOf = useDesignSession((s) => s.screenName);
  const shown = changes.slice(-HISTORY_SHOWN).toReversed();
  // Ages are read when the menu opens.
  const [now, setNow] = useState(0);
  return (
    <Menu onOpenChange={(open) => open && setNow(Date.now())}>
      <Tip label="Recent changes">
        <MenuTrigger
          render={
            <Button
              aria-label="Recent changes"
              disabled={shown.length === 0}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <HistoryIcon aria-hidden />
        </MenuTrigger>
      </Tip>
      <MenuPopup align="center" side="top">
        <MenuGroup>
          <MenuGroupLabel>Take back a change</MenuGroupLabel>
          {shown.map((change) => {
            const files = change.files.map((f) => nameOf(f.file));
            return (
              <MenuItem key={change.id} onClick={() => takeBack(change.id)}>
                <span className="min-w-0 flex-1 truncate">
                  {change.by ?? "Someone"} · {files.join(", ")}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {agoWords(new Date(change.at).toISOString(), now, { style: "bare" })}
                </span>
              </MenuItem>
            );
          })}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
