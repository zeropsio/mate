/**
 * The canvas's tools, at the bottom centre: move; frame, the shapes as one press, text, a picture
 * from the computer; the note and the marker as one press; asking the Mate, the bar's one solid
 * press. Going back in time
 * (`UndoPresses`) and the zoom (`ZoomMenu`) stand in the canvas's corners. What has a key and is
 * seldom reached by eye (hand, scale) stays on its key, in ⌘P and in the right-press menu.
 */
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CircleIcon,
  HexagonIcon,
  HighlighterIcon,
  ImageIcon,
  StarIcon,
  FrameIcon,
  HandIcon,
  MousePointer2Icon,
  SquareIcon,
  StickyNoteIcon,
  PenToolIcon,
  Redo2Icon,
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

import { useDesignSession, useDesignSessionStore, type CanvasTool } from "../designSession";
import { actById } from "./canvasActs";
import { Tip } from "./Tip";

interface ToolEntry {
  readonly tool: CanvasTool;
  readonly Icon: ComponentType<{ "aria-hidden"?: boolean }>;
}

const MOVE_TOOL: ToolEntry = { tool: "move", Icon: MousePointer2Icon };
/** Under a finger a drag on something selected moves it: the hand is how a finger looks around. */
const HAND_TOOL: ToolEntry = { tool: "hand", Icon: HandIcon };
const FRAME_TOOL: ToolEntry = { tool: "frame", Icon: FrameIcon };
const TEXT_TOOL: ToolEntry = { tool: "text", Icon: TypeIcon };

/** The shapes stand as one press: the last one used, and a menu of them all. */
const SHAPE_TOOLS: ReadonlyArray<ToolEntry> = [
  { tool: "rectangle", Icon: SquareIcon },
  { tool: "ellipse", Icon: CircleIcon },
  { tool: "polygon", Icon: HexagonIcon },
  { tool: "star", Icon: StarIcon },
  { tool: "pen", Icon: PenToolIcon },
];

/** A note: the one making tool a finger keeps, for those who look and comment on a phone. */
const NOTE_TOOL: ToolEntry = { tool: "note", Icon: StickyNoteIcon };
/** A note in words, or one that says it with a line drawn over the screens. */
const NOTE_TOOLS: ReadonlyArray<ToolEntry> = [NOTE_TOOL, { tool: "marker", Icon: HighlighterIcon }];

export const CanvasToolbar = memo(function CanvasToolbar({
  ask,
  pageTool,
}: {
  /** Asking the Mate, the bar's one solid press: `AskPress`. */
  readonly ask?: ReactNode;
  readonly pageTool?: ReactNode;
}) {
  const tool = useDesignSession((s) => s.heldTool ?? s.tool);
  const setTool = useDesignSession((s) => s.setTool);
  const mayEdit = useDesignSession((s) => s.mayEdit);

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
    // One who only looks has one tool under a pointer, which is no choice: the bar is then Ask
    // alone, or not there; under a finger Move and Hand still take their seats.
    <Toolbar
      aria-label="Canvas tools"
      className={mayEdit || ask ? undefined : "hidden pointer-coarse:flex"}
      data-canvas-chrome
      size="stage"
    >
      <span className={mayEdit ? "contents" : "hidden pointer-coarse:contents"}>
        {toolButton(MOVE_TOOL)}
      </span>
      <span className="hidden pointer-coarse:contents">{toolButton(HAND_TOOL)}</span>
      {mayEdit ? (
        <>
          {/* Under a finger the canvas is looked at, pointed at and typed in: no drawing tools,
              and the marker is a pointer's. */}
          <span className="contents pointer-coarse:hidden">
            {toolButton(FRAME_TOOL)}
            <FoldedTools label="Shapes" onTool={setTool} tool={tool} tools={SHAPE_TOOLS} />
            {toolButton(TEXT_TOOL)}
            <PicturePress />
            <FoldedTools label="Notes" onTool={setTool} tool={tool} tools={NOTE_TOOLS} />
          </span>
          <span className="hidden pointer-coarse:contents">{toolButton(NOTE_TOOL)}</span>
          {pageTool}
        </>
      ) : null}
      {ask ? (
        <>
          <span className={mayEdit ? "contents" : "hidden pointer-coarse:contents"}>
            <Separator className="mx-1 h-4" orientation="vertical" />
          </span>
          {ask}
        </>
      ) : null}
    </Toolbar>
  );
});

/**
 * A picture from the computer: no tool that stays in hand, one press that opens the computer's
 * chooser. Its name, its key and whether it can go now are its act's.
 */
function PicturePress() {
  const store = useDesignSessionStore();
  const act = actById("picture");
  const can = useDesignSession((s) => act?.can(s) ?? false);
  if (!act) return null;
  return (
    <Tip keys={act.keys} label={act.name}>
      <Button
        aria-label={act.name}
        disabled={!can}
        onClick={() => act.run(store, {})}
        size="icon-sm"
        variant="ghost"
      >
        <ImageIcon aria-hidden />
      </Button>
    </Tip>
  );
}

/**
 * A family of tools as one press: the last one used stands on it and takes a press; the menu
 * beside it offers every one.
 */
function FoldedTools({
  label,
  tool,
  tools,
  onTool,
}: {
  readonly label: string;
  readonly tool: CanvasTool;
  readonly tools: ReadonlyArray<ToolEntry>;
  readonly onTool: (tool: CanvasTool) => void;
}) {
  const [last, setLast] = useState<ToolEntry>(tools[0]!);
  const now = tools.find((entry) => entry.tool === tool);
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
        <Tip label={label}>
          <MenuTrigger render={<Button aria-label={label} size="icon-2xs" variant="ghost" />}>
            <ChevronUpIcon aria-hidden />
          </MenuTrigger>
        </Tip>
        <MenuPopup align="center" side="top">
          {tools.map((entry) => {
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
 * The view's scale, and every way to change it by eye: the view's corner holds this one press,
 * the keys and the wheel do the rest.
 */
export function ZoomMenu() {
  const zoom = useDesignSession((s) => s.view.zoom);
  return (
    <Menu>
      <Tip label="Zoom">
        <MenuTrigger render={<Button aria-label="Zoom" size="xs" variant="ghost" />}>
          <span className="inline-block min-w-9 text-center font-normal tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
        </MenuTrigger>
      </Tip>
      <MenuPopup align="end" side="bottom">
        <ZoomItems />
      </MenuPopup>
    </Menu>
  );
}

/** The zoom's acts as a menu's rows, each named and keyed as its act is in ⌘P and the shortcuts sheet. */
function ZoomItems() {
  const zoom = useDesignSession((s) => s.view.zoom);
  const zoomTo = useDesignSession((s) => s.zoomTo);
  const fit = useDesignSession((s) => s.fit);
  const fitSelection = useDesignSession((s) => s.fitSelection);
  const hasSelection = useDesignSession((s) => s.selection.kind !== "none");
  return (
    <>
      <ZoomItem act="zoom-fit" onClick={() => fit()} />
      <ZoomItem act="zoom-selection" disabled={!hasSelection} onClick={() => fitSelection()} />
      <ZoomItem act="zoom-100" onClick={() => zoomTo(1)} />
      <MenuSeparator />
      <ZoomItem act="zoom-in" keepOpen onClick={() => zoomTo(zoom * 2)} />
      <ZoomItem act="zoom-out" keepOpen onClick={() => zoomTo(zoom / 2)} />
    </>
  );
}

/** The zoom behind the corner bar's More, where its number has no room: the number heads its acts. */
export function ZoomGroup() {
  const zoom = useDesignSession((s) => s.view.zoom);
  return (
    <MenuGroup>
      <MenuGroupLabel>Zoom {Math.round(zoom * 100)}%</MenuGroupLabel>
      <ZoomItems />
    </MenuGroup>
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
 * Back and forward in the person's own changes, and everybody's latest ones behind the small
 * arrow. Undo stands in the navigation corner at every width: a finger slips on a phone first.
 * Forward and the latest changes leave a narrow canvas's bar (`RedoItem` behind its More).
 */
export function UndoPresses() {
  const canUndo = useDesignSession((s) => s.mayEdit && s.undo.some((c) => c.by === "You"));
  const canRedo = useDesignSession((s) => s.mayEdit && s.redo.length > 0);
  const undo = useDesignSession((s) => s.undoChange);
  const redo = useDesignSession((s) => s.redoChange);
  return (
    <>
      <Tip keys={actById("undo")?.keys} label={actById("undo")?.name ?? "Undo"} side="bottom">
        <Button aria-label="Undo" disabled={!canUndo} onClick={undo} size="icon-sm" variant="ghost">
          <Undo2Icon aria-hidden />
        </Button>
      </Tip>
      <span className="contents @max-lg:hidden">
        <Tip keys={actById("redo")?.keys} label={actById("redo")?.name ?? "Redo"} side="bottom">
          <Button
            aria-label="Redo"
            disabled={!canRedo}
            onClick={redo}
            size="icon-sm"
            variant="ghost"
          >
            <Redo2Icon aria-hidden />
          </Button>
        </Tip>
        <ChangeHistory />
      </span>
    </>
  );
}

/** Forward as a menu's row, where the corner bar has no room for its press. */
export function RedoItem() {
  const canRedo = useDesignSession((s) => s.mayEdit && s.redo.length > 0);
  const redo = useDesignSession((s) => s.redoChange);
  return (
    <MenuItem disabled={!canRedo} onClick={redo}>
      <Redo2Icon aria-hidden />
      {actById("redo")?.name ?? "Redo"}
    </MenuItem>
  );
}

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
      <Tip label="Recent changes" side="bottom">
        <MenuTrigger
          render={
            <Button
              aria-label="Recent changes"
              disabled={shown.length === 0}
              size="icon-2xs"
              variant="ghost"
            />
          }
        >
          <ChevronDownIcon aria-hidden />
        </MenuTrigger>
      </Tip>
      <MenuPopup align="start" side="bottom">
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
