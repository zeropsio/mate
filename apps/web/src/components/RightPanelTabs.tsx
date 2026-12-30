import { screenWords } from "@t3tools/client-runtime/zerops/designLooks";
import type { ContextMenuItem } from "@t3tools/contracts";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { addressAtUrl } from "@t3tools/client-runtime/zerops";
import { getTerminalLabel } from "@t3tools/shared/terminalLabels";
import {
  Bot,
  CheckIcon,
  Database,
  Drama as PersonaIcon,
  Files,
  GitBranch,
  AppWindow,
  Laptop,
  Plus,
  TerminalSquare,
  Plug,
  Users,
  KeyRound,
  Server,
  X,
} from "lucide-react";
import {
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { isElectron } from "~/env";
import { DesignIcon, ProjectsIcon } from "./Icons";
import { PROJECTS_PAGE_NAME } from "./zerops/projects/projectsView.logic";
import { ExpressMark } from "./express/ExpressMark";
import { ZeropsMark } from "./ZeropsMark";
import {
  launcherActions,
  type RightPanelAvailability,
  type RightPanelKind,
  type RightPanelLauncherKind,
} from "~/rightPanelKinds";
import type { RightPanelSurface } from "~/rightPanelStore";
import { cn } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import {
  Tooltip,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
  TooltipWhole,
} from "~/components/ui/tooltip";
import { Kbd } from "~/components/ui/kbd";
import {
  Menu,
  MenuEndLink,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from "~/components/ui/menu";
import { useTheme } from "~/hooks/useTheme";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";

import { PreviewPanelShell, type PreviewPanelMode } from "./RightPanelShell";
import { Tab, TabPress, TabStrip, useTabFolded } from "./ui/tab-strip";
import { PierreEntryIcon } from "./chat/PierreEntryIcon";
import { ChangeNumberInk, ChangeStopGlyph, changeTokenWords } from "./zerops/ChangeToken";
import { tabCopy, type BrowserCopy } from "./zerops/mateBrowser/mateBrowser.logic";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";

interface RightPanelTabsProps {
  mode: PreviewPanelMode;
  maximized?: boolean;
  onRevealConversation?: (() => void) | undefined;
  /** Forwarded to PreviewPanelShell: it takes the row, the conversation at its own width beside it. */
  wide?: boolean;
  /** Forwarded to PreviewPanelShell so this surface persists its own width. */
  widthStorageKey?: string;
  /** Forwarded to PreviewPanelShell as the initial width before a user resize. */
  defaultWidth?: number;
  /** Forwarded to PreviewPanelShell: a panel standing in, seen but never reached. */
  inert?: boolean;
  /**
   * Standing in (`inert`), its surface answers all the same: only the bar stands in. A design drawn
   * as the project saved it is looked at while its Mate is away.
   */
  liveSurface?: boolean;
  /** Forwarded to PreviewPanelShell: stepped aside for the conversation, kept but not drawn. */
  aside?: boolean;
  /** Forwarded to PreviewPanelShell: standing in, it takes the row where a design fits no other way. */
  aloneWhereNarrow?: boolean;
  layoutControls?: ReactNode;
  /** Closes a panel with no page open, from its corner: with one open, its last tab closes it. */
  onClosePanel?: (() => void) | undefined;
  surfaces: readonly RightPanelSurface[];
  addresses?: ReadonlyArray<AppAddress>;
  /** The conversation's application: a tab showing one of its Drafts is named by its change. */
  groupId?: string | undefined;
  activeSurfaceId: string | null;
  pendingSurfaceIds: ReadonlySet<string>;
  terminalLabelsById: ReadonlyMap<string, string>;
  onActivate: (surface: RightPanelSurface) => void;
  onCloseSurface: (surface: RightPanelSurface) => void;
  onCloseOtherSurfaces: (surface: RightPanelSurface) => void;
  onCloseSurfacesToRight: (surface: RightPanelSurface) => void;
  onCloseAllSurfaces: () => void;
  onCopyFilePath: (relativePath: string) => void;
  availability: Record<RightPanelKind, RightPanelAvailability>;
  /** Whether a person may add a page here: the "+" and its cards. */
  launcher?: boolean | undefined;
  onAdd: (kind: Exclude<RightPanelLauncherKind, "terminal">) => void;
  onAddTerminal: () => void;
  /** Running + waiting subagents; badges the Agents card in the empty state. */
  liveAgentCount: number;
  children: ReactNode;
}

const CLOSE_PANEL = "Close the panel";

const SURFACE_DISABLED_REASONS = {
  terminal: "Opens from a project's chat",
  files: "Opens while a project is open",
  agents: "Opens from a chat",
  browser: "Opens from a Mate's chat",
  computer: "Opens from a Mate's chat",
  data: "Opens from a Mate's chat",
  git: "Opens from a Mate's chat",
  crew: "Opens from a Mate's chat in crew mode",
  mcp: "Opens from a chat",
  persona: "Update this Mate to give it a persona",
  express: "Adobe Express isn't set up in this build",
  design: "Opens from a Mate's chat",
  vault: "Opens from a Mate's chat",
  services: "Opens from a Mate's chat",
  overview: "Opens from the Chief's chat",
} as const satisfies Record<RightPanelLauncherKind, string>;

/**
 * Overlays that must win over the launcher's letter shortcuts, while they are open: a popup kept
 * mounted closed (the conversation header's actions menu is) carries `data-closed` and blocks
 * nothing, or no letter would ever open a page beside a conversation.
 */
const LAUNCHER_SHORTCUT_BLOCKING_LAYERS = [
  "dialog-popup",
  "alert-dialog-popup",
  "command-dialog-popup",
  "menu-popup",
  "select-popup",
  "popover-popup",
  "combobox-popup",
  "autocomplete-popup",
]
  .map((slot) => `[data-slot="${slot}"]:not([data-closed])`)
  .join(",");

type TabContextMenuAction = "copy-path" | "close" | "close-others" | "close-to-right" | "close-all";

type SurfaceShortcutEvent = Pick<
  KeyboardEvent,
  "altKey" | "ctrlKey" | "defaultPrevented" | "isComposing" | "key" | "metaKey"
>;

function surfaceShortcutActionForKey<
  const Action extends { available: boolean; shortcut: string | null },
>(actions: readonly Action[], event: SurfaceShortcutEvent): Action | null {
  if (event.defaultPrevented || event.isComposing) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  const key = event.key.toLowerCase();
  return (
    actions.find((action) => action.available && action.shortcut?.toLowerCase() === key) ?? null
  );
}

/**
 * A focused editable is a typing context whether or not it has text yet: an
 * empty chat composer at rest is still where the user's next keystrokes are
 * meant to land, and claiming launcher letters from it would redirect prompts
 * into whatever surface opens. The `:not` clause lets `closest` see past
 * non-editable islands (`contenteditable="false"`) to an editable host around
 * them, matching ComposerPendingUserInputPanel's typing guard.
 */
function surfaceShortcutTargetsTypingContext(
  target: { closest(selectors: string): unknown } | null,
): boolean {
  return (
    target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !=
    null
  );
}

/**
 * A page in the menu: its mark and its name, what it opens said in a tooltip by the pointer, or why
 * it cannot open; a check where it stands open in the panel (the app bar's side panel menu).
 */
function SurfaceMenuItem(props: {
  available: boolean;
  open: boolean;
  disabledReason: string;
  /** Its letter, only in a menu that answers to it. */
  shortcut: string | null;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  description: string;
  /** How the page stands, where its owner says it. */
  state?: ReactNode;
  /** A press stands over its end (`MenuEndLink`): its own marks keep clear of it. */
  endPress?: boolean;
}) {
  const said = props.available ? props.description : props.disabledReason;
  return (
    <Tooltip trackCursorAxis="both">
      <TooltipTrigger
        render={
          <MenuItem
            aria-description={said}
            aria-keyshortcuts={props.shortcut ?? undefined}
            className={!props.available ? "data-disabled:pointer-events-auto" : undefined}
            density="roomy"
            disabled={!props.available}
            onClick={props.onClick}
          />
        }
      >
        {props.icon}
        {props.label}
        {props.open || props.shortcut !== null || given(props.state) || props.endPress === true ? (
          <span className="ms-auto flex min-w-0 items-center gap-3">
            {props.state}
            {props.open ? <CheckIcon aria-label="Open" className="size-4 text-foreground" /> : null}
            {props.shortcut === null ? null : (
              <MenuShortcut className="pointer-coarse:hidden">{props.shortcut}</MenuShortcut>
            )}
            {props.endPress === true ? (
              <span aria-hidden="true" className="size-6 shrink-0" />
            ) : null}
          </span>
        ) : null}
      </TooltipTrigger>
      <TooltipPopup side="right" sideOffset={12}>
        {said}
      </TooltipPopup>
    </Tooltip>
  );
}

export type SurfaceAction = ReturnType<typeof launcherActions>[number] & {
  readonly icon: SurfaceLauncherIcon;
  readonly onClick: () => void;
  readonly badgeCount: number;
};

/**
 * Adobe's mark at a launcher card's glyph size, its tile rounded like the glyphs' strokes. A
 * picture, so a menu's glyph sizing (which reaches only svgs) never sizes it: it carries the
 * menu glyph's size itself, and a card's own class replaces it.
 */
function ExpressLauncherMark({ className }: { readonly className?: string }) {
  return <ExpressMark className={cn("size-4.5 shrink-0 sm:size-4", className, "rounded-mark")} />;
}

/** A launcher card's mark: a lucide glyph, or a product's own mark (Adobe Express's). */
type SurfaceLauncherIcon = ComponentType<{ readonly className?: string }>;

function surfaceLauncherIcon(kind: RightPanelLauncherKind): SurfaceLauncherIcon {
  switch (kind) {
    case "terminal":
      return TerminalSquare;
    case "files":
      return Files;
    case "agents":
      return Bot;
    case "browser":
      return AppWindow;
    case "computer":
      return Laptop;
    case "data":
      return Database;
    case "git":
      return GitBranch;
    case "crew":
      return Users;
    case "mcp":
      return Plug;
    case "persona":
      return PersonaIcon;
    case "express":
      return ExpressLauncherMark;
    case "design":
      return DesignIcon;
    case "vault":
      return KeyRound;
    case "services":
      return Server;
    case "overview":
      return ProjectsIcon;
  }
}

/** The launcher's cards for what a conversation can open, each with its mark and its presses. */
export function surfaceActions(input: {
  readonly availability: Record<RightPanelKind, RightPanelAvailability>;
  readonly onAdd: (kind: Exclude<RightPanelLauncherKind, "terminal">) => void;
  readonly onAddTerminal: () => void;
  readonly liveAgentCount: number;
}): SurfaceAction[] {
  return launcherActions(input.availability).map((action) => {
    const kind = action.kind;
    return {
      ...action,
      icon: surfaceLauncherIcon(kind),
      onClick: kind === "terminal" ? input.onAddTerminal : () => input.onAdd(kind),
      badgeCount: kind === "agents" ? input.liveAgentCount : 0,
    };
  });
}

/** How each page stands, by its kind; none where nobody says it. */
export type SurfacePageStates = Partial<Record<SurfaceAction["kind"], ReactNode>>;

const given = (node: ReactNode): boolean => node !== undefined && node !== null;

/** Which of the menu's groups a page stands in: what is seen together, what it is made of, the Mate itself. */
function surfaceMenuGroup(kind: SurfaceAction["kind"]): "show" | "work" | "mate" {
  switch (kind) {
    case "overview":
    case "browser":
    case "design":
      return "show";
    case "git":
    case "files":
    case "data":
    case "vault":
    case "services":
    case "terminal":
      return "work";
    case "mcp":
    case "persona":
    case "agents":
    case "computer":
    case "crew":
    case "express":
      return "mate";
  }
}

/** How long the pointer rests on a page before the menu says what it opens. */
const PAGE_SAID_MS = 700;

/**
 * The pages a conversation can open, one menu row each; `open` checks those standing open in the
 * panel. The tab strip's "+" and the app bar's side panel press list them; `letters` shows each
 * page's letter, where the menu opens a page by it. A page is explained only to a pointer that
 * rests on it: every row waits its own delay, never opening at once after another's. A line parts
 * the groups (`surfaceMenuGroup`) that have a page to list.
 */
export function SurfaceMenuItems(props: {
  readonly actions: readonly SurfaceAction[];
  readonly open?: ReadonlySet<string> | undefined;
  readonly letters?: boolean;
  /** How a page stands, at its row's end (a crew at work, the month's cost). */
  readonly states?: SurfacePageStates | undefined;
  /** The Mate's project on Platform: the Services row opens it from its end, in a new tab. */
  readonly platform?: string | undefined;
}) {
  return (
    <TooltipProvider delay={PAGE_SAID_MS} timeout={0}>
      <div className="grid gap-0.5">
        {props.actions.map((action, index) => {
          const Icon = action.icon;
          const above = props.actions[index - 1];
          const startsGroup =
            above !== undefined && surfaceMenuGroup(above.kind) !== surfaceMenuGroup(action.kind);
          const platform =
            action.kind === "services" && action.available ? props.platform : undefined;
          const item = (
            <SurfaceMenuItem
              available={action.available}
              disabledReason={
                action.waiting ? action.unavailableHint : SURFACE_DISABLED_REASONS[action.kind]
              }
              open={props.open?.has(action.kind) === true}
              shortcut={props.letters === true ? action.shortcut : null}
              onClick={action.onClick}
              // A product's mark is a picture: it takes the glyphs' own inset, so the names line up.
              icon={<Icon className="-mx-0.5" />}
              label={action.label}
              description={action.description}
              state={action.available ? props.states?.[action.kind] : undefined}
              endPress={platform !== undefined}
            />
          );
          return (
            <Fragment key={action.label}>
              {startsGroup ? <MenuSeparator className="my-0.5" /> : null}
              {platform === undefined ? (
                item
              ) : (
                <div className="relative">
                  {item}
                  <PlatformEndLink href={platform} />
                </div>
              )}
            </Fragment>
          );
        })}
      </div>
    </TooltipProvider>
  );
}

/** The Services row's end: the Mate's project on Platform, its mark, said by the pointer. */
function PlatformEndLink({ href }: { readonly href: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <MenuEndLink aria-label="Open in Platform" href={href} rel="noreferrer" target="_blank" />
        }
      >
        <ZeropsMark tone="current" />
      </TooltipTrigger>
      <TooltipPopup side="right" sideOffset={12}>
        Open in Platform
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * The same pages on a phone, as a sheet's rows tall enough for a finger: each its mark and its
 * name, with why where it cannot open, checked where it stands open; `onPicked` shuts the sheet as one opens.
 */
export function SurfaceSheetRows(props: {
  readonly actions: readonly SurfaceAction[];
  readonly open?: ReadonlySet<string> | undefined;
  readonly onPicked: () => void;
  readonly states?: SurfacePageStates | undefined;
  /** The Mate's project on Platform: the Services row opens it from its end, in a new tab. */
  readonly platform?: string | undefined;
}) {
  return (
    <div className="grid min-h-0 auto-rows-max overflow-y-auto px-2 pt-1 pb-3">
      {props.actions.map((action) => {
        const Icon = action.icon;
        const platform =
          action.kind === "services" && action.available ? props.platform : undefined;
        const row = (
          <Row
            aria-disabled={!action.available || undefined}
            key={action.label}
            lead={<Icon />}
            line={
              action.available
                ? undefined
                : action.waiting
                  ? action.unavailableHint
                  : SURFACE_DISABLED_REASONS[action.kind]
            }
            meta={
              props.open?.has(action.kind) === true ? (
                <CheckIcon aria-label="Open" className="size-4 text-foreground" />
              ) : (
                props.states?.[action.kind]
              )
            }
            onClick={() => {
              if (!action.available) return;
              props.onPicked();
              action.onClick();
            }}
            pressable
            render={<button type="button" />}
            size="touch"
            title={action.label}
          />
        );
        return platform === undefined ? (
          row
        ) : (
          <div
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1"
            key={action.label}
          >
            {row}
            <Button
              aria-label="Open in Platform"
              onClick={props.onPicked}
              render={<a href={platform} rel="noreferrer" target="_blank" />}
              size="icon-md"
              variant="ghost-muted"
            >
              <ZeropsMark tone="current" />
            </Button>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Renders the empty panel as a keyboard-first card launcher. A surface's
 * letter opens it outside typing contexts, while unavailable surfaces remain
 * visible with a one-line reason.
 */
export function RightPanelEmptyState(props: { actions: readonly SurfaceAction[] }) {
  // -1 means no highlight: it only appears on hover or arrow use.
  const [highlight, setHighlight] = useState(-1);
  // Only an arrow key scrolls the lit card into view: a hovered one is
  // already where the pointer is.
  const arrowMovedRef = useRef(false);

  const availableActions = props.actions.filter((action) => action.available);
  const highlightIndex =
    availableActions.length === 0 ? -1 : Math.min(highlight, availableActions.length - 1);

  // Letter shortcuts work while the launcher is visible, not only while it
  // is focused; focus moves around too easily (stray clicks) to carry them.
  // Capture phase so app-level key handlers cannot swallow the event first;
  // typing contexts and already-handled events are left alone.
  const shortcutActionsRef = useRef(availableActions);
  useEffect(() => {
    shortcutActionsRef.current = availableActions;
  });
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const action = surfaceShortcutActionForKey(shortcutActionsRef.current, event);
      if (!action) return;
      if (document.querySelector(LAUNCHER_SHORTCUT_BLOCKING_LAYERS)) return;
      const target = event.target;
      if (target instanceof Element && surfaceShortcutTargetsTypingContext(target)) return;
      event.preventDefault();
      event.stopPropagation();
      action.onClick();
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, []);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (availableActions.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      arrowMovedRef.current = true;
      setHighlight((highlightIndex + 1) % availableActions.length);
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      arrowMovedRef.current = true;
      setHighlight(
        highlightIndex === -1
          ? availableActions.length - 1
          : (highlightIndex - 1 + availableActions.length) % availableActions.length,
      );
      return;
    }
    if (event.key === "Enter") {
      // A focused card button owns its own activation; only open from the
      // highlight when the container itself has focus.
      if (event.target instanceof HTMLElement && event.target.closest("button")) return;
      const action = availableActions[highlightIndex];
      if (!action) return;
      event.preventDefault();
      action.onClick();
    }
  };

  // Stable identity so React only runs this callback ref on mount/unmount;
  // an inline arrow would re-attach and re-focus on every render.
  const launcherRef = useRef<HTMLDivElement | null>(null);
  const focusOnMount = useCallback((node: HTMLDivElement | null) => {
    launcherRef.current = node;
    node?.focus();
  }, []);

  // A one-column launcher outgrows a narrow panel and scrolls: the lit card
  // comes into view, or Enter would open a card the person can't see.
  useEffect(() => {
    if (highlightIndex === -1 || !arrowMovedRef.current) return;
    arrowMovedRef.current = false;
    launcherRef.current
      ?.querySelector("[data-surface-launcher-highlighted]")
      ?.scrollIntoView({ block: "nearest" });
  }, [highlightIndex]);

  const isHighlighted = (action: SurfaceAction) =>
    highlightIndex !== -1 && availableActions[highlightIndex] === action;

  // The card's head row: icon, name, the live count beside the name (never on
  // the icon, where it would cover both), and the key chip on the row's own
  // centre line so every card's chip sits on one rhythm.
  const cardHead = (action: SurfaceAction) => {
    const Icon = action.icon;
    return (
      <span className="flex w-full min-w-0 items-center gap-2">
        <Icon className="size-4 shrink-0" />
        <span className="truncate font-medium text-body">{action.label}</span>
        {action.badgeCount > 0 ? (
          <Badge aria-hidden tone="info">
            {action.badgeCount}
          </Badge>
        ) : null}
        {action.shortcut === null ? null : (
          // A key's letter says nothing to a finger.
          <Kbd className="ms-auto shrink-0 pointer-coarse:hidden">{action.shortcut}</Kbd>
        )}
      </span>
    );
  };

  // What a card says: its head over its words, on the card's padding.
  const cardBodyClass = "flex w-full min-w-0 flex-col items-start gap-1 p-3 @[22rem]:p-3.5";
  // Two lines held under every name, whether its words need one or two: every card is one height,
  // and none grows when a neighbour's words wrap. A phone's one column is wide enough for every
  // card's words on one line, so the second is not held there: nine rows fit a screen.
  const cardTextClass =
    "min-h-[2lh] text-muted-foreground text-caption leading-relaxed max-sm:min-h-0";

  return (
    <div
      ref={focusOnMount}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="Open a page"
      data-surface-launcher-keys={availableActions.map((action) => action.shortcut ?? "").join("")}
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-4 outline-none @container max-sm:scrollbar-none",
        // The panel topbar sits above this container; a matching room under the
        // cards keeps them centered against the full panel, not the leftover.
        "after:h-[calc(var(--workspace-topbar-height)+--spacing(6))] after:shrink-0",
      )}
    >
      {/* m-auto, not justify-center: a launcher taller than the panel scrolls
          from its title instead of losing the top under the tab bar. */}
      <div className="m-auto w-full max-w-lg">
        <div className="mb-4 text-center">
          <Text render={<h3 />} variant="heading">
            Open a page
          </Text>
          <Text className="mt-1" render={<p />} variant="note">
            Choose what to show beside the chat.
          </Text>
        </div>
        {/* Rows of one height, the tallest card's: words that need a third line in a narrow panel
            raise every card with them. */}
        <div className="grid auto-rows-fr grid-cols-1 gap-2 @[24rem]:grid-cols-2">
          {props.actions.map((action) =>
            action.available ? (
              <Card
                key={action.label}
                pressable
                variant="flat"
                className="min-w-0"
                onClick={action.onClick}
                // Move, not enter: a list the arrow keys scroll slides cards under a
                // resting pointer, and an enter would take the highlight back.
                onMouseMove={() => setHighlight(availableActions.indexOf(action))}
                onMouseLeave={() =>
                  setHighlight((current) =>
                    current === availableActions.indexOf(action) ? -1 : current,
                  )
                }
                data-surface-launcher-highlighted={isHighlighted(action) ? "" : undefined}
                data-highlighted={isHighlighted(action) ? "" : undefined}
              >
                <span className={cardBodyClass}>
                  {cardHead(action)}
                  <span className={cardTextClass}>{action.description}</span>
                </span>
              </Card>
            ) : (
              <div key={action.label} className="grid opacity-40">
                <Card className="min-w-0" variant="flat">
                  <span className={cardBodyClass}>
                    {cardHead(action)}
                    <span className={cardTextClass}>{action.unavailableHint}</span>
                  </span>
                </Card>
              </div>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

/** A design's tab name: its design.json name, else its folder's as a person names it. */
const designTabName = (surface: { readonly path: string; readonly name?: string }) =>
  surface.name ?? screenWords(surface.path.split("/").at(-1) ?? surface.path);

function surfaceTitle(
  surface: RightPanelSurface,
  terminalLabelsById: ReadonlyMap<string, string>,
  addresses: ReadonlyArray<AppAddress> | undefined,
): string {
  switch (surface.kind) {
    case "files":
      return "Files";
    case "file":
      return surface.relativePath.slice(surface.relativePath.lastIndexOf("/") + 1);
    case "terminal":
      return (
        terminalLabelsById.get(surface.activeTerminalId) ??
        getTerminalLabel(surface.activeTerminalId)
      );
    case "agents":
      // One word for them everywhere: the card says "subagents".
      return "Subagents";
    case "browser": {
      // On a Draft's copy or its Preview, it is that Draft's wherever it follows it (`copyFollow`).
      const copy = tabCopy(surface, addresses);
      if (copy !== undefined) return `#${String(copy.number)}`;
      const address =
        addresses === undefined || surface.url === undefined
          ? undefined
          : addressAtUrl(addresses, surface.url);
      return address?.tab ?? "Browser";
    }
    case "computer":
      return "Your computers";
    case "data":
      return "service" in surface ? surface.service : "Data";
    case "git":
      return "Code";
    case "crew":
      return "Crew";
    case "mcp":
      return "Tools";
    case "persona":
      return "Persona";
    case "express":
      return "Adobe Express";
    case "design":
      // A design's tab says its design.json name; until that is read, its folder's as a person
      // names it (`app/design/coffee-subscription` is "Coffee subscription"). No two designs are
      // named alike (`copyName`), so no two tabs read alike.
      return "path" in surface ? designTabName(surface) : "Design";
    case "vault":
      return "Vault";
    case "services":
      return "Services";
    case "overview":
      return PROJECTS_PAGE_NAME;
  }
}

/** The conversation's own change whose Draft a browser tab shows: that tab is named by its token. */
function browserDraft(
  browser: { readonly url?: string; readonly copy?: BrowserCopy },
  addresses: ReadonlyArray<AppAddress> | undefined,
  groupId: string | undefined,
) {
  if (groupId === undefined) return undefined;
  const copy = tabCopy(browser, addresses);
  return copy === undefined ? undefined : { groupId, number: copy.number };
}

function SurfaceIcon({ surface, theme }: { surface: RightPanelSurface; theme: "light" | "dark" }) {
  switch (surface.kind) {
    case "files":
      return <Files className="size-4 shrink-0" />;
    case "file":
      return (
        <PierreEntryIcon
          pathValue={surface.relativePath}
          kind="file"
          theme={theme}
          className="size-4"
        />
      );
    case "terminal":
      return <TerminalSquare className="size-4 shrink-0" />;
    case "agents":
      return <Bot className="size-4 shrink-0" />;
    case "browser":
      return <AppWindow className="size-4 shrink-0" />;
    case "computer":
      return <Laptop className="size-4 shrink-0" />;
    case "data":
      return <Database className="size-4 shrink-0" />;
    case "git":
      return <GitBranch className="size-4 shrink-0" />;
    case "crew":
      return <Users className="size-4 shrink-0" />;
    case "mcp":
      return <Plug className="size-4 shrink-0" />;
    case "persona":
      return <PersonaIcon className="size-4 shrink-0" />;
    case "express":
      return <ExpressMark className="size-4 shrink-0 rounded-mark" />;
    case "design":
      return <DesignIcon className="size-4 shrink-0" />;
    case "vault":
      return <KeyRound className="size-4 shrink-0" />;
    case "services":
      return <Server className="size-4 shrink-0" />;
    case "overview":
      return <ProjectsIcon className="size-4 shrink-0" />;
  }
}

/**
 * A tab that shows the conversation's own change, its Draft or its Draft's site: named by the
 * change's token, its stop's glyph for its icon and `#N` in that stop's ink before its title.
 */
function ChangeTabFace(props: {
  readonly change: { readonly groupId: string; readonly number: number };
  readonly active: boolean;
  readonly pending: boolean;
  readonly onActivate: () => void;
  readonly onClose: () => void;
}) {
  const { groupId, number } = props.change;
  const face = useChangeTokenFace(groupId, { number });
  return (
    <SurfaceTabFace
      {...props}
      icon={<ChangeStopGlyph face={face} />}
      name={
        <>
          <ChangeNumberInk face={face} />
          {face.title === undefined ? null : <span className="truncate">{face.title}</span>}
        </>
      }
      title={changeTokenWords(face)}
    />
  );
}

/**
 * A tab pressed with the pointer means its page: the keys go to what on it works by keys (the
 * design's canvas, `role="application"`), once the page stands. Pressed by the keyboard (Enter, the
 * row's arrows) the focus stays in the row. A terminal takes the keys by its own focus request.
 */
function keysToPage(event: ReactMouseEvent<HTMLElement>) {
  if (event.detail === 0) return;
  requestAnimationFrame(() => {
    const taker = [
      ...document.querySelectorAll<HTMLElement>('[data-right-panel-page] [role="application"]'),
    ].find((each) => each.getClientRects().length > 0 && each.closest("[inert]") === null);
    taker?.focus({ preventScroll: true });
  });
}

/**
 * A page's tab: its icon and its name, one press that opens it, never one that closes it. The open
 * one shows its close after its name; any other closes from its menu or a middle click. Folded
 * (`useTabFolded`), a tab other than the open one is its icon alone, its name in a tooltip. The last
 * tab closed takes the panel with it.
 */
function SurfaceTabFace(props: {
  readonly icon: ReactNode;
  readonly title: string;
  /** Its name drawn, where more than its title's words: a change's token. */
  readonly name?: ReactNode;
  readonly active: boolean;
  readonly pending: boolean;
  readonly onActivate: () => void;
  readonly onClose: () => void;
}) {
  const folded = useTabFolded();
  // Unsaved changes: a dot in the tab's own ink on its icon's corner, as an editor marks a file.
  const icon = (
    <span className="relative flex size-4 shrink-0 items-center justify-center">
      {props.icon}
      {props.pending ? <Dot corner="bottom-end" size="sm" tone="current" /> : null}
    </span>
  );
  const activate = (event: ReactMouseEvent<HTMLElement>) => {
    props.onActivate();
    keysToPage(event);
  };
  if (folded) {
    return (
      <Tooltip>
        <TooltipTrigger render={<TabPress aria-label={props.title} onClick={activate} />}>
          {icon}
        </TooltipTrigger>
        <TooltipPopup>{props.title}</TooltipPopup>
      </Tooltip>
    );
  }
  return (
    <>
      <TooltipWhole render={<TabPress onClick={activate} />} whole={props.title}>
        {icon}
        {props.name === undefined ? (
          <span className="truncate">{props.title}</span>
        ) : (
          <span className="flex min-w-0 items-center gap-1">{props.name}</span>
        )}
      </TooltipWhole>
      {props.active ? (
        <Button
          aria-label={`Close ${props.title}`}
          className="-me-1"
          onClick={props.onClose}
          size="icon-2xs"
          variant="ghost-muted"
        >
          <X />
        </Button>
      ) : null}
    </>
  );
}

export function RightPanelTabs(props: RightPanelTabsProps) {
  const ownsDesktopTitleBar = isElectron && props.mode === "inline";
  const { resolvedTheme } = useTheme();
  const [addSurfaceMenuOpen, setAddSurfaceMenuOpen] = useState(false);
  const hasSurfaces = props.surfaces.length > 0;
  const launcher = props.launcher ?? true;

  const addSurfaceActions = surfaceActions(props);

  const handleAddSurfaceMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const action = surfaceShortcutActionForKey(addSurfaceActions, event.nativeEvent);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    setAddSurfaceMenuOpen(false);
    action.onClick();
  };

  const handleTabContextMenu = useCallback(
    async (event: ReactMouseEvent, surface: RightPanelSurface) => {
      event.preventDefault();
      event.stopPropagation();

      const api = readLocalApi();
      if (!api) return;

      const surfaceIndex = props.surfaces.findIndex((entry) => entry.id === surface.id);
      if (surfaceIndex < 0) return;

      const items: ContextMenuItem<TabContextMenuAction>[] = [];
      if (surface.kind === "file") {
        items.push({ id: "copy-path", label: "Copy path" });
      }
      items.push(
        { id: "close", label: "Close" },
        {
          id: "close-others",
          label: "Close others",
          disabled: props.surfaces.length <= 1,
        },
        {
          id: "close-to-right",
          label: "Close to the right",
          disabled: surfaceIndex >= props.surfaces.length - 1,
        },
        {
          id: "close-all",
          label: "Close all",
          disabled: props.surfaces.length === 0,
        },
      );

      const action = await api.contextMenu.show(items, { x: event.clientX, y: event.clientY });
      switch (action) {
        case "copy-path":
          if (surface.kind === "file") props.onCopyFilePath(surface.relativePath);
          break;
        case "close":
          props.onCloseSurface(surface);
          break;
        case "close-others":
          props.onCloseOtherSurfaces(surface);
          break;
        case "close-to-right":
          props.onCloseSurfacesToRight(surface);
          break;
        case "close-all":
          props.onCloseAllSurfaces();
          break;
        case null:
          break;
      }
    },
    [props],
  );
  const handleTabMouseDown = useCallback((event: ReactMouseEvent) => {
    if (event.button !== 1) return;
    event.preventDefault();
  }, []);
  const handleTabAuxClick = useCallback(
    (event: ReactMouseEvent, surface: RightPanelSurface) => {
      if (event.button !== 1) return;
      event.preventDefault();
      event.stopPropagation();
      props.onCloseSurface(surface);
    },
    [props],
  );

  return (
    <PreviewPanelShell
      mode={props.mode}
      onRevealConversation={props.onRevealConversation}
      {...(props.maximized !== undefined ? { maximized: props.maximized } : {})}
      {...(props.wide === true ? { wide: true } : {})}
      {...(props.widthStorageKey !== undefined ? { widthStorageKey: props.widthStorageKey } : {})}
      {...(props.defaultWidth !== undefined ? { defaultWidth: props.defaultWidth } : {})}
      {...(props.inert === true && props.liveSurface !== true ? { inert: true } : {})}
      {...(props.aside === true ? { aside: true } : {})}
      {...(props.aloneWhereNarrow === true ? { aloneWhereNarrow: true } : {})}
    >
      <div
        {...(props.inert === true && props.liveSurface === true ? { inert: true } : {})}
        className={cn(
          // Its first tab starts on the edge every page's content does.
          "flex h-[var(--workspace-topbar-height)] min-h-[var(--workspace-topbar-height)] shrink-0 items-center gap-1 pl-5",
          // The sheet overlays from the viewport top, so its tab bar keeps
          // the titlebar's height: a compact row re-centers the layout
          // controls a few pixels higher and the cluster jumps on open.
          props.mode === "inline" && !props.layoutControls && props.onClosePanel === undefined
            ? "pr-28"
            : "pr-3",
          // Where Windows draws its own controls over the bar, the bar stops short of them.
          ownsDesktopTitleBar &&
            "wco:me-[calc(var(--workspace-native-controls-inset)+6rem)] wco:pr-0",
          props.mode === "inline" && props.maximized && COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
        )}
        data-right-panel-tabbar
      >
        <TabStrip
          action={
            hasSurfaces && launcher ? (
              <Menu open={addSurfaceMenuOpen} onOpenChange={setAddSurfaceMenuOpen}>
                <MenuTrigger
                  render={
                    <Button
                      aria-label="Add a page"
                      className="shrink-0"
                      size="icon-sm"
                      variant="ghost"
                    />
                  }
                >
                  <Plus />
                </MenuTrigger>
                <MenuPopup
                  align="start"
                  side="bottom"
                  sideOffset={6}
                  onKeyDownCapture={handleAddSurfaceMenuKeyDown}
                >
                  <SurfaceMenuItems actions={addSurfaceActions} letters />
                </MenuPopup>
              </Menu>
            ) : null
          }
          activeId={props.activeSurfaceId}
          dragRegion={ownsDesktopTitleBar}
          items={props.surfaces.map((surface) => ({
            id: surface.id,
            icon: <SurfaceIcon surface={surface} theme={resolvedTheme} />,
            label: surfaceTitle(surface, props.terminalLabelsById, props.addresses),
          }))}
          onSelect={(id) => {
            const surface = props.surfaces.find((candidate) => candidate.id === id);
            if (surface !== undefined) props.onActivate(surface);
          }}
        >
          {props.surfaces.map((surface) => {
            const active = surface.id === props.activeSurfaceId;
            const pending = props.pendingSurfaceIds.has(surface.id);
            const title = surfaceTitle(surface, props.terminalLabelsById, props.addresses);
            const drafted =
              surface.kind === "browser"
                ? browserDraft(surface, props.addresses, props.groupId)
                : undefined;
            return (
              <Tab
                active={active}
                key={surface.id}
                onAuxClick={(event) => handleTabAuxClick(event, surface)}
                onContextMenu={(event) => void handleTabContextMenu(event, surface)}
                onMouseDown={handleTabMouseDown}
                tabId={surface.id}
              >
                {drafted !== undefined ? (
                  <ChangeTabFace
                    active={active}
                    change={drafted}
                    onActivate={() => props.onActivate(surface)}
                    onClose={() => props.onCloseSurface(surface)}
                    pending={pending}
                  />
                ) : (
                  <SurfaceTabFace
                    active={active}
                    icon={<SurfaceIcon surface={surface} theme={resolvedTheme} />}
                    onActivate={() => props.onActivate(surface)}
                    onClose={() => props.onCloseSurface(surface)}
                    pending={pending}
                    title={title}
                  />
                )}
              </Tab>
            );
          })}
        </TabStrip>
        {props.layoutControls}
        {props.onClosePanel === undefined || hasSurfaces ? null : (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={CLOSE_PANEL}
                  className="shrink-0"
                  onClick={props.onClosePanel}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <X aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup side="bottom">{CLOSE_PANEL}</TooltipPopup>
          </Tooltip>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col" data-right-panel-surface-content>
        {props.activeSurfaceId === null && launcher ? (
          <RightPanelEmptyState actions={addSurfaceActions} />
        ) : (
          props.children
        )}
      </div>
    </PreviewPanelShell>
  );
}
