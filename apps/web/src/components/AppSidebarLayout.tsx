import { useMenuShortcut } from "~/zerops/menuAccount";
import { useAtomValue } from "@effect/atom-react";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useLocation, useNavigate, useParams } from "@tanstack/react-router";

import { resolveShortcutCommand } from "../keybindings";
import { isEditableFocused } from "../lib/editableFocus";
import { isTerminalFocused } from "../lib/terminalFocus";
import { isModelPickerOpen } from "../modelPickerVisibility";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { resolveThreadRouteRef } from "../threadRoutes";
import { primaryServerKeybindingsAtom } from "../state/server";
import MateSidebar from "./Sidebar";
import { MainAppLocationTracker } from "./sidebar/mainAppLocation";
import { useProjects } from "../state/entities";
import {
  resolveInitialThreadSidebarWidth,
  resolveThreadSidebarMaximumWidth,
  THREAD_MAIN_CONTENT_MIN_WIDTH,
  THREAD_SIDEBAR_MIN_WIDTH,
  THREAD_SIDEBAR_WIDTH_STORAGE_KEY,
  threadSidebarWidthPreference,
} from "../lib/threadSidebarWidth";
import {
  readSidebarOpen,
  Sidebar,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "./ui/sidebar";
import { HeldWordsSender } from "./zerops/HeldWordsSender";
import { OrganizationAnnouncer } from "./zerops/OrganizationKeys";
import { SidebarRevealBridge } from "./zerops/SidebarRevealBridge";
import { SidebarAccountMenuProvider } from "./zerops/SidebarZeropsAccount";

/** The browser full screen over this layout (`BrowserOverAppHost.tsx`), which the root mounts beside it. */
export { BrowserOverAppHost } from "./zerops/mateBrowser/BrowserOverAppHost";

// The window's width as its last resize left it. Reading `innerWidth` lays the page out first, so a
// render that read it (every render of the layout, through useSyncExternalStore) laid out the page
// in the middle of a draw: it is read once, then only when the window resizes.
let viewportWidth: number | undefined;
const viewportWidthListeners = new Set<() => void>();

function subscribeToViewportWidth(onChange: () => void): () => void {
  viewportWidthListeners.add(onChange);
  return () => viewportWidthListeners.delete(onChange);
}

function readViewportWidth(): number {
  if (viewportWidth === undefined) {
    viewportWidth = window.innerWidth;
    window.addEventListener("resize", () => {
      viewportWidth = window.innerWidth;
      for (const onChange of viewportWidthListeners) onChange();
    });
  }
  return viewportWidth;
}

function readInitialThreadSidebarWidth(): number {
  return resolveInitialThreadSidebarWidth(threadSidebarWidthPreference.read(), readViewportWidth());
}

function SidebarControl() {
  const usagePageOpen = useLocation({ select: (location) => location.pathname === "/usage" });
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const { isMobile, state, toggleSidebar } = useSidebar();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("[data-keybinding-capture]")
      ) {
        return;
      }
      if (
        resolveShortcutCommand(event, keybindings, { context: { usagePageOpen } }) !==
        "sidebar.toggle"
      )
        return;

      event.preventDefault();
      event.stopPropagation();
      toggleSidebar();
    };

    // Capture before focused editors consume commands such as Mod+B for rich-text formatting.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [keybindings, toggleSidebar, usagePageOpen]);

  // Closed on a wider window the menu is its rail, which carries the open button itself.
  if (!isMobile || state === "expanded") return null;

  // On a phone the composer is the screen's last thing: the opener is the
  // sheet's own toggle, in the corner where the open sheet's header holds it
  // and in the box every page header leaves for it
  // (`--workspace-titlebar-content-left`), as the right panel's toggle stands
  // at the other edge. The kit's 44 px touch target reaches toward the
  // screen's edge rather than over the header's first control. Fixed to the
  // screen, it steps below the status bar as `#root` does, so it stays on the
  // header's line in a home-screen install.
  return (
    <div
      className="fixed left-[var(--workspace-controls-left)] top-[calc(var(--workspace-controls-top)+var(--safe-area-top))] z-50 flex h-[var(--workspace-topbar-height)] items-center"
      data-sidebar-open-control=""
    >
      <SidebarTrigger
        aria-label="Open main sidebar"
        className="pointer-coarse:after:top-1/2 pointer-coarse:after:-left-2 pointer-coarse:after:-translate-y-1/2"
      />
    </div>
  );
}

// Moves through the app's route history like a browser's back/forward buttons.
function NavigationHistoryShortcuts() {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const routeThreadRef = useParams({
    strict: false,
    select: (params) => resolveThreadRouteRef(params),
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("[data-keybinding-capture]")
      ) {
        return;
      }
      const command = resolveShortcutCommand(event, keybindings, {
        context: {
          terminalFocus: isTerminalFocused(),
          terminalOpen: routeThreadRef
            ? selectThreadTerminalUiState(
                useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
                routeThreadRef,
              ).terminalOpen
            : false,
          editableFocus: isEditableFocused(event.target),
          modelPickerOpen: isModelPickerOpen(),
        },
      });
      if (command !== "navigation.back" && command !== "navigation.forward") return;

      event.preventDefault();
      event.stopPropagation();
      if (command === "navigation.back") window.history.back();
      else window.history.forward();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keybindings, routeThreadRef]);

  return null;
}

// Settings swaps the thread sidebar out of the tree. Keep the lightweight
// project projection subscribed so returning to a draft never renders the
// zero-project state while the environment snapshot reconnects.
function ProjectProjectionRetention() {
  useProjects();
  return null;
}

export function AppSidebarLayout({
  children,
  status,
}: {
  children: ReactNode;
  status?: ReactNode;
}) {
  const navigate = useNavigate();
  const isOnSettings = useLocation({
    select: ({ pathname }) => pathname === "/settings" || pathname.startsWith("/settings/"),
  });
  const [sidebarWidth, setSidebarWidth] = useState(readInitialThreadSidebarWidth);
  // Subscribed rather than read once: the clamp must track live window size,
  // and a clamped drag ends with an unchanged width, which skips the re-render
  // that would otherwise refresh a render-time snapshot.
  const viewportWidth = useSyncExternalStore(subscribeToViewportWidth, readViewportWidth);
  const sidebarMaximumWidth = resolveThreadSidebarMaximumWidth(viewportWidth);
  const shortcut = useMenuShortcut();
  // Closed on a desktop, the menu is a 76 px rail of tiles (`SidebarRail`) the open menu docks
  // from (`SidebarStage`).
  // A menu its person left closed comes back closed: the rail, as the first frame drew it.
  const [leftOpen] = useState(readSidebarOpen);
  const sidebarProviderStyle = {
    "--sidebar-width": `${sidebarWidth}px`,
    "--sidebar-width-icon": "76px",
  } as CSSProperties;

  // The Mac app's own menu: Settings…
  useEffect(
    () =>
      window.desktopBridge?.onOpenSettings(() => {
        if (!isOnSettings) void navigate({ to: "/settings" });
      }),
    [navigate, isOnSettings],
  );

  return (
    <SidebarProvider
      // The screen under the status bar (or the Mac app's strip) `#root` pads for: a whole screen's height below that
      // padding ran past the bottom by the status bar's height, cutting off the composer's edge
      // where a phone gives the status bar room (an installed app).
      // Beside a docked menu the menu and the page step clear of a sideways phone's notch together,
      // the menu's ground filling the strip.
      className="h-[calc(var(--app-height)_-_var(--safe-area-top))]! min-h-0! md:pl-safe-held md:before:fixed md:before:inset-y-0 md:before:left-0 md:before:w-[env(safe-area-inset-left)] md:before:bg-sidebar md:before:bg-(image:--surface-grain)"
      data-sidebar-rail=""
      defaultOpen={leftOpen}
      style={sidebarProviderStyle}
    >
      <ProjectProjectionRetention />
      <SidebarAccountMenuProvider>
        <Sidebar
          side="left"
          collapsible="icon"
          layered
          data-app-sidebar=""
          role="navigation"
          aria-label="Mates"
          resizable={{
            maxWidth: sidebarMaximumWidth,
            minWidth: THREAD_SIDEBAR_MIN_WIDTH,
            shouldAcceptWidth: ({ currentWidth, nextWidth, wrapper }) =>
              nextWidth <= currentWidth ||
              wrapper.clientWidth - nextWidth >= THREAD_MAIN_CONTENT_MIN_WIDTH,
            storageKey: THREAD_SIDEBAR_WIDTH_STORAGE_KEY,
            onResize: setSidebarWidth,
          }}
        >
          <MateSidebar />
          <SidebarRail shortcut={shortcut} />
        </Sidebar>
      </SidebarAccountMenuProvider>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="relative flex min-h-0 flex-1">{children}</div>
        {status}
      </div>
      <SidebarControl />
      {/* A reveal asked from outside the menu — the jump box's — brings it out. */}
      <SidebarRevealBridge />
      <HeldWordsSender />
      <OrganizationAnnouncer />
      <NavigationHistoryShortcuts />
      <MainAppLocationTracker />
    </SidebarProvider>
  );
}
