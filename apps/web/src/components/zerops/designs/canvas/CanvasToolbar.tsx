/**
 * The canvas's tools at the bottom centre: move, scale and hand; frame, rectangle, ellipse, text
 * and note; undo and redo; the zoom; asking the Mate. Each tool's key stands in its tooltip.
 */
import {
  CircleIcon,
  HistoryIcon,
  FrameIcon,
  HandIcon,
  MinusIcon,
  MousePointer2Icon,
  PlusIcon,
  Redo2Icon,
  ScalingIcon,
  SquareIcon,
  StickyNoteIcon,
  TypeIcon,
  Undo2Icon,
} from "lucide-react";
import type { ComponentType, ReactElement, ReactNode } from "react";
import { memo, useState } from "react";

import { agoWords } from "@t3tools/shared/timeWords";

import { Button } from "~/components/ui/button";
import { Kbd } from "~/components/ui/kbd";
import { Menu, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Separator } from "~/components/ui/separator";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { useDesignSession, type CanvasTool } from "../designSession";
import { ASK_KEYS } from "../panel/designPointing";

interface ToolEntry {
  readonly tool: CanvasTool;
  readonly name: string;
  readonly key: string;
  readonly Icon: ComponentType<{ "aria-hidden"?: boolean }>;
  /** Draws into a screen: not offered to a person who may only look. */
  readonly writes: boolean;
}

const SELECT_TOOLS: ReadonlyArray<ToolEntry> = [
  { tool: "move", name: "Move", key: "V", Icon: MousePointer2Icon, writes: false },
  { tool: "scale", name: "Scale", key: "K", Icon: ScalingIcon, writes: true },
  { tool: "hand", name: "Hand", key: "H", Icon: HandIcon, writes: false },
];

const MAKE_TOOLS: ReadonlyArray<ToolEntry> = [
  { tool: "frame", name: "Frame", key: "F", Icon: FrameIcon, writes: true },
  { tool: "rectangle", name: "Rectangle", key: "R", Icon: SquareIcon, writes: true },
  { tool: "ellipse", name: "Ellipse", key: "O", Icon: CircleIcon, writes: true },
  { tool: "text", name: "Text", key: "T", Icon: TypeIcon, writes: true },
  { tool: "note", name: "Note", key: "N", Icon: StickyNoteIcon, writes: true },
];

export function Tip({
  label,
  keys,
  side = "top",
  children,
}: {
  label: string;
  keys?: string;
  side?: "top" | "bottom";
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side={side}>
        <span className="flex items-center gap-2">
          {label}
          {keys ? <Kbd>{keys}</Kbd> : null}
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}

export const CanvasToolbar = memo(function CanvasToolbar({
  onAsk,
  askLabel,
  pageTool,
}: {
  readonly onAsk?: (() => void) | undefined;
  readonly askLabel?: string | undefined;
  readonly pageTool?: ReactNode;
}) {
  const tool = useDesignSession((s) => s.heldTool ?? s.tool);
  const setTool = useDesignSession((s) => s.setTool);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const canUndo = useDesignSession((s) => s.mayEdit && s.undo.some((c) => c.by === "You"));
  const canRedo = useDesignSession((s) => s.mayEdit && s.redo.length > 0);
  const undo = useDesignSession((s) => s.undoChange);
  const redo = useDesignSession((s) => s.redoChange);
  const zoom = useDesignSession((s) => s.view.zoom);
  const zoomTo = useDesignSession((s) => s.zoomTo);
  const fit = useDesignSession((s) => s.fit);

  const toolButton = (entry: ToolEntry) => (
    <Tip key={entry.tool} keys={entry.key} label={entry.name}>
      <Button
        aria-label={entry.name}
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

  return (
    <Toolbar aria-label="Canvas tools" data-canvas-chrome size="md">
      {SELECT_TOOLS.filter((entry) => mayEdit || !entry.writes).map(toolButton)}
      {mayEdit ? (
        <>
          <Separator className="mx-1 h-5" orientation="vertical" />
          {MAKE_TOOLS.map(toolButton)}
          {pageTool}
          <Separator className="mx-1 h-5" orientation="vertical" />
          <Tip keys="⌘Z" label="Undo your last change">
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
          {/* On a narrow canvas the least used presses go first: zoom's minus and plus, then redo. */}
          <span className="contents @max-xl:hidden">
            <Tip keys="⇧⌘Z" label="Redo">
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
          </span>
          <ChangeHistory />
        </>
      ) : null}
      <Separator className="mx-1 h-5" orientation="vertical" />
      <span className="contents @max-2xl:hidden">
        <Tip keys="⌘−" label="Zoom out">
          <Button
            aria-label="Zoom out"
            onClick={() => zoomTo(zoom / 1.5)}
            size="icon-sm"
            variant="ghost"
          >
            <MinusIcon aria-hidden />
          </Button>
        </Tip>
      </span>
      <Tip keys="⇧1" label="Zoom to fit">
        <Button onClick={() => fit()} size="sm" variant="ghost">
          <span className="inline-block min-w-10 text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
        </Button>
      </Tip>
      <span className="contents @max-2xl:hidden">
        <Tip keys="⌘+" label="Zoom in">
          <Button
            aria-label="Zoom in"
            onClick={() => zoomTo(zoom * 1.5)}
            size="icon-sm"
            variant="ghost"
          >
            <PlusIcon aria-hidden />
          </Button>
        </Tip>
      </span>
      {onAsk && askLabel ? (
        <>
          <Separator className="mx-1 h-5" orientation="vertical" />
          <Tip keys={ASK_KEYS} label="About what is selected">
            <Button onClick={() => onAsk()} size="sm" variant="ghost">
              {askLabel}
            </Button>
          </Tip>
        </>
      ) : null}
    </Toolbar>
  );
});

/** How many changes the history menu lists, newest first. */
const HISTORY_SHOWN = 8;

/**
 * Everybody's latest changes to the design, who made each and on which screen: a press takes
 * that one back. ⌘Z takes back only the person's own.
 */
function ChangeHistory() {
  const changes = useDesignSession((s) => s.undo);
  const takeBack = useDesignSession((s) => s.takeBackChange);
  const titleOf = useDesignSession((s) => s.tree);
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
        <MenuGroupLabel>Take back a change</MenuGroupLabel>
        {shown.map((change) => {
          const files = change.files.map((f) => titleOf(f.file)?.head.title ?? f.file);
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
      </MenuPopup>
    </Menu>
  );
}
