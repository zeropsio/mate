import { useMateVoice } from "../../zerops/mateVoiceContext";
import { taskTitle, type ConversationTask } from "../../zerops/automatedMate.logic";
import { useMateRow } from "~/zerops/useMateRow";
import { MateLinkMarker } from "../zerops/MateLinkMarker";
import { useTryMateAgain } from "../../zerops/accountEnvironments";
import type {
  EnvironmentId,
  EditorId,
  ProjectScript,
  ResolvedKeybindingsConfig,
  ThreadId,
} from "@t3tools/contracts";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ChevronDownIcon, EllipsisIcon, PanelBottomIcon } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { Button, InlineButton } from "../ui/button";
import { ChiefOverviewButton } from "../zerops/chief/ChiefOverviewButton";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "../ui/tooltip";
import ProjectScriptsControl, {
  type NewProjectScriptInput,
  type ProjectScriptActionResult,
} from "../ProjectScriptsControl";
import { OpenInPicker } from "./OpenInPicker";
import { useRemoteOpenState, type RemoteOpenMode } from "../../remoteOpen";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useT3ProjectFileScripts } from "~/hooks/useT3ProjectFileScripts";
import { useThreadActionMenu } from "~/hooks/useThreadActionMenu";
import { readLocalApi } from "~/localApi";
import { ProjectFavicon } from "../ProjectFavicon";
import { useThreadShell } from "../../state/entities";
import { useZeropsThreadActivity } from "~/zerops/useZeropsAgentActivity";
import { mateProjectPage, type ZeropsMateAt } from "~/zerops/mateIdentities";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { ZeropsProjectLink } from "../zerops/ZeropsProjectLink";
import { ConversationOpeningWaits } from "./ConversationOpeningStage";
import { AppBarSeat, MateAppBar, type AppBarSidePanel } from "./appBar/MateAppBar";
import { useRightPanelStore } from "~/rightPanelStore";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { MateFaceAsMark } from "../zerops/primitives";
import { registerThreadSyncSlot } from "./threadSyncSlot";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../WorkspaceBreadcrumb";
import { cn } from "~/lib/utils";
import { usePanelDraws } from "./conversationWatch";
import { useIsMobile, useMediaQuery } from "~/hooks/useMediaQuery";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";

interface ChatHeaderProps {
  activeThreadEnvironmentId: EnvironmentId;
  activeThreadId: ThreadId;
  activeThreadTitle: string;
  /**
   * The task this conversation works now (`conversationTask`): the Mate's subject on the strip is
   * its title, never the brief its first message carried; absent for any other.
   */
  activeThreadTask?: ConversationTask | undefined;
  /**
   * The conversation is still being read: the way out to Zerops waits for it, its place held (the
   * owner, 2026-10-12: "the 'open in zerops' doesn't need to be visible while loading").
   */
  conversationLoading?: boolean;
  /** Drafts have no server thread yet, so the title carries no action menu. */
  isServerThread: boolean;
  activeProjectName: string | undefined;
  activeProjectCwd: string | null;
  activeProjectFaviconPath: string | null;
  openInCwd: string | null;
  activeProjectScripts: ReadonlyArray<ProjectScript> | undefined;
  preferredScriptId: string | null;
  keybindings: ResolvedKeybindingsConfig;
  availableEditors: ReadonlyArray<EditorId> | undefined;
  rightPanelOpen: boolean;
  watching?: boolean;
  /**
   * The terminal drawer's toggle, where there is a terminal to open: on a phone the header's menu
   * carries it, its own button gone from beside the panel's (`PanelLayoutControls`).
   */
  terminalOpen?: boolean;
  onToggleTerminal?: (() => void) | undefined;
  onNewThreadInProject: () => void;
  onOpenProjectSettings?: (() => void) | undefined;
  onRunProjectScript: (script: ProjectScript) => void;
  onAddProjectScript: (input: NewProjectScriptInput) => Promise<ProjectScriptActionResult>;
  onUpdateProjectScript: (
    scriptId: string,
    input: NewProjectScriptInput,
  ) => Promise<ProjectScriptActionResult>;
  onDeleteProjectScript: (scriptId: string) => Promise<ProjectScriptActionResult>;
  /** The side panel's pages, for the app bar's last part (`MateAppBar`). */
  sidePanel: AppBarSidePanel;
}

function shouldShowOpenInPicker(input: {
  readonly activeProjectName: string | undefined;
  readonly activeThreadEnvironmentId: EnvironmentId;
  readonly primaryEnvironmentId: EnvironmentId | null;
  readonly remoteOpenMode: RemoteOpenMode;
  /** Where a Mate lives, the way in is Zerops — see `ZeropsProjectLink`. */
  readonly whoLivesHere: ZeropsMateAt["kind"];
}): boolean {
  if (!input.activeProjectName) return false;
  // A Zerops container is nobody's SSH host: the editor picker would hand the
  // OS a deep link to a machine the person cannot reach. Its place in the
  // header goes to the project on the dashboard. While who lives here is not
  // known, neither is shown.
  if (input.whoLivesHere !== "nobody") return false;
  if (
    input.primaryEnvironmentId !== null &&
    input.activeThreadEnvironmentId === input.primaryEnvironmentId
  ) {
    return true;
  }
  // Remote environments get the picker in deep-link mode (or its explicit
  // "no SSH route" state). Non-primary local backends (e.g. WSL) keep it
  // hidden, matching pre-remote behavior.
  return input.remoteOpenMode !== "local-exec";
}

/**
 * Who heads a conversation's header: a Mate's line of conversations once the directory names the
 * Mate; upstream's breadcrumb where nobody lives; until the directory says, the strip's place held
 * empty — never the breadcrumb, to flip from. A Chief's is its conversation's title alone, and
 * nothing before it says anything: the menu's top row, lit while it is open, names the Chief.
 */
export function headerLead(
  whoLivesHere: ZeropsMateAt["kind"],
  mate: { readonly chief?: boolean | undefined } = {},
): "strip" | "reserved" | "breadcrumb" | "title" {
  switch (whoLivesHere) {
    case "mate":
      return mate.chief === true ? "title" : "strip";
    case "unknown":
      return "reserved";
    case "nobody":
      return "breadcrumb";
  }
}

export const ChatHeader = memo(function ChatHeader({
  activeThreadEnvironmentId,
  activeThreadId,
  activeThreadTitle,
  activeThreadTask,
  conversationLoading = false,
  isServerThread,
  activeProjectName,
  activeProjectCwd,
  activeProjectFaviconPath,
  openInCwd,
  activeProjectScripts,
  preferredScriptId,
  keybindings,
  availableEditors,
  rightPanelOpen,
  watching = false,
  terminalOpen = false,
  onToggleTerminal,
  onNewThreadInProject,
  onOpenProjectSettings,
  onRunProjectScript,
  onAddProjectScript,
  onUpdateProjectScript,
  onDeleteProjectScript,
  sidePanel,
}: ChatHeaderProps) {
  const headerActionsRef = useRef<HTMLDivElement | null>(null);
  const isMobile = useIsMobile();
  // Side panels can leave a desktop header narrower than a phone. Measured once laid out, before
  // that frame's paint, so a narrow header never draws its inline actions first; never read in the
  // commit, which forced the whole page's layout as a conversation opened (13 ms, 2026-12-24).
  const [isNarrowHeader, setIsNarrowHeader] = useState(false);
  useLayoutEffect(() => {
    const container = headerActionsRef.current?.parentElement;
    if (!container) return;
    const observer = new ResizeObserver(() =>
      flushSync(() => setIsNarrowHeader(container.clientWidth < 512)),
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  const actionsCollapsed = isMobile || isNarrowHeader;
  // A phone's header has room for one panel toggle: the terminal drawer's goes into the menu, as
  // CSS takes its button out below the same width (`PanelLayoutControls`). A Mate's header has no
  // drawer toggle: Terminal is a page in its side panel menu.
  const phone = useMediaQuery("max-sm");
  const [actionsOpen, setActionsOpen] = useState(false);
  const [actionsContainer] = useState(() => {
    const container = document.createElement("div");
    container.className = "contents";
    return container;
  });
  // Reparent the DOM host, not the React controls: rotating a phone or resizing
  // a window must not discard an unsaved script dialog.
  const mountInlineActions = useCallback(
    (node: HTMLDivElement | null) => {
      if (node && !actionsCollapsed) node.appendChild(actionsContainer);
    },
    [actionsContainer, actionsCollapsed],
  );
  const mountMenuActions = useCallback(
    (node: HTMLDivElement | null) => {
      if (node && actionsCollapsed) node.appendChild(actionsContainer);
    },
    [actionsContainer, actionsCollapsed],
  );
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const remoteOpenState = useRemoteOpenState(activeThreadEnvironmentId);
  // A Mate's conversation is headed by the Mate — its
  // app bar (`MateAppBar`), its face wearing the chat's state,
  // its name — not by the folder it runs in, and what the chat is about
  // stands only once somebody has spoken into it. Elsewhere the header is
  // upstream's: the project, then the thread.
  // While who lives here is not known, the header shows what both looks
  // share and leaves out what only one of them has.
  const whoLivesHere = useZeropsMate(activeThreadEnvironmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const { automated } = useMateRow(mate?.projectId);
  // Whether its project has a page, known from who the Mate is on the first frame.
  const projectPage = mate === undefined || mate.chief === true ? undefined : mateProjectPage(mate);
  const lead = headerLead(whoLivesHere.kind, { chief: mate?.chief });
  const terminalInMenu = phone && onToggleTerminal !== undefined && lead !== "strip";
  const showOpenInPicker =
    !watching &&
    shouldShowOpenInPicker({
      activeProjectName,
      activeThreadEnvironmentId,
      primaryEnvironmentId,
      remoteOpenMode: remoteOpenState.mode,
      whoLivesHere: whoLivesHere.kind,
    });
  const activeThreadRef = useMemo(
    () => scopeThreadRef(activeThreadEnvironmentId, activeThreadId),
    [activeThreadEnvironmentId, activeThreadId],
  );
  const mateActivity = useZeropsThreadActivity(activeThreadRef);
  // A Chief's conversation opens beside its organization's overview, until the person closes it:
  // beside, never over. Where the panel is a sheet (a phone), it covers the conversation, so only
  // the person opens it there.
  const chiefHere = mate?.chief === true && isServerThread;
  useEffect(() => {
    if (!chiefHere) return;
    if (window.matchMedia(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY).matches) return;
    const panels = useRightPanelStore.getState();
    const key = scopedThreadKey(activeThreadRef);
    if (key in panels.byThreadKey) return;
    panels.open(activeThreadRef, "overview");
  }, [chiefHere, activeThreadRef]);
  const linkVoice = useMateVoice();
  const tryMateAgain = useTryMateAgain();
  const activeThreadShell = useThreadShell(activeThreadRef);
  const spoken = activeThreadShell?.latestUserMessageAt != null;
  // A crewmate's chat is headed by the crewmate, and it is the crew engine's:
  // no archive, no new session, no commit from here.
  const crewOrigin = activeThreadShell?.crew ?? null;
  const overviewDraws = usePanelDraws({ kind: "overview" });
  // A Mate's chat is headed by what the Mate is on in it — the subject its
  // row shows for the main chat (`agentActivity.ts`): the last task as the
  // person put it, not the chat's title, which names its first task forever.
  // A task's conversation is named by its task, never by the brief its first message carried.
  const headline =
    activeThreadTask !== undefined
      ? taskTitle(activeThreadTask.source)
      : mate === undefined
        ? activeThreadTitle
        : (mateActivity?.subject ?? activeThreadTitle);
  const { openMenu } = useThreadActionMenu({
    threadRef: isServerThread && crewOrigin === null ? activeThreadRef : null,
    projectCwd: activeProjectCwd,
    automatedMate: automated,
  });
  const titleButtonRef = useRef<HTMLButtonElement | null>(null);
  const openMenuFromTitle = useCallback(() => {
    const rect = titleButtonRef.current?.getBoundingClientRect();
    if (!rect) return;
    openMenu({ x: rect.left, y: rect.bottom + 4 });
  }, [openMenu]);
  const handleHeaderContextMenu = useCallback(
    (event: ReactMouseEvent) => {
      if (watching || crewOrigin !== null) return;
      // The right-side controls (git, scripts, open-in) keep their own
      // behavior, and the crew's faces are other conversations; the Mate, the
      // task after it and the line's empty stretch open the thread menu.
      if ((event.target as HTMLElement).closest("[data-chat-header-actions]")) return;
      if ((event.target as HTMLElement).closest("[data-conversation-crew]")) return;
      if (!isServerThread && onOpenProjectSettings === undefined) return;
      event.preventDefault();
      if (!isServerThread) {
        const api = readLocalApi();
        if (!api) return;
        void api.contextMenu
          .show([{ id: "project-settings", label: "Project settings", icon: "settings" }], {
            x: event.clientX,
            y: event.clientY,
          })
          .then((action) => {
            if (action === "project-settings") onOpenProjectSettings?.();
          });
        return;
      }
      openMenu({ x: event.clientX, y: event.clientY });
    },
    [crewOrigin, isServerThread, onOpenProjectSettings, openMenu, watching],
  );
  // A Mate's conversation offers no project actions: the Mate runs what the
  // project needs.
  const showProjectScripts =
    !watching && whoLivesHere.kind === "nobody" && activeProjectScripts !== undefined;
  // t3.json's scripts are offered in the scripts control alone, which a Mate's conversation never
  // draws: its read waits for the control.
  const fileScripts = useT3ProjectFileScripts(
    activeThreadEnvironmentId,
    showProjectScripts ? activeProjectCwd : null,
  );
  const projectActionsInMenu = actionsCollapsed && (showProjectScripts || showOpenInPicker);
  const menuShown = projectActionsInMenu || terminalInMenu;
  if (!menuShown && actionsOpen) setActionsOpen(false);
  // What the chat is on; a click opens the thread's menu.
  const titleContent =
    !watching && isServerThread ? (
      <TooltipWhole
        render={
          <InlineButton
            ref={titleButtonRef}
            aria-label={`Thread actions for ${headline}`}
            aria-haspopup="menu"
            onClick={openMenuFromTitle}
            className="group/thread-title min-w-0 max-w-full shrink text-left"
            tone="plain"
          />
        }
        side="top"
        whole={headline}
      >
        <h2 className="min-w-0 truncate">{headline}</h2>
        <ChevronDownIcon
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/thread-title:opacity-100 group-focus-visible/thread-title:opacity-100 pointer-coarse:opacity-100"
        />
      </TooltipWhole>
    ) : (
      <TooltipWhole
        render={<h2 aria-label={headline} className="min-w-0 flex-1 truncate" />}
        side="top"
      >
        {headline}
      </TooltipWhole>
    );
  // Upstream's project actions fold into one menu on a narrow header; the
  // Mate's own controls stay where they are.
  const headerActions = (
    <>
      {showProjectScripts && activeProjectScripts && (
        <ProjectScriptsControl
          onRequestMenuClose={() => setActionsOpen(false)}
          presentation={actionsCollapsed ? "menu" : "toolbar"}
          scripts={activeProjectScripts}
          fileScripts={fileScripts}
          keybindings={keybindings}
          preferredScriptId={preferredScriptId}
          onRunScript={onRunProjectScript}
          onAddScript={onAddProjectScript}
          onUpdateScript={onUpdateProjectScript}
          onDeleteScript={onDeleteProjectScript}
        />
      )}
      {showOpenInPicker && (
        <>
          {actionsCollapsed && showProjectScripts && <MenuSeparator />}
          <OpenInPicker
            presentation={actionsCollapsed ? "menu" : "toolbar"}
            environmentId={activeThreadEnvironmentId}
            keybindings={keybindings}
            availableEditors={availableEditors}
            openInCwd={openInCwd}
          />
        </>
      )}
    </>
  );
  return (
    // A Chief's face is the product's own mark here as in its conversation.
    <MateFaceAsMark.Provider value={mate?.chief === true}>
      <div
        className={cn(
          "@container/header-actions flex min-w-0 flex-1 items-center",
          // Across the app bar, what follows it takes its gap only while it shows something, so
          // Release ends where the header's edge begins.
          lead === "strip" ? "gap-0" : "gap-1 sm:gap-3",
        )}
        onContextMenu={handleHeaderContextMenu}
      >
        {lead === "reserved" ? (
          <div aria-hidden="true" className="min-w-0 flex-1" data-header-lead-reserved />
        ) : lead === "title" ? (
          // A Chief's conversation: only the controls at the header's end; its last question is
          // the conversation itself.
          <div aria-hidden="true" className="min-w-0 flex-1" />
        ) : lead === "strip" ? (
          // The app bar, across the conversation. It stands while an opening stage says the
          // Mate (`MateAppBarStandIn` before the route places the conversation), and its face takes
          // the stage's face.
          <>
            <AppBarSeat>
              {mate === undefined ? null : (
                <MateAppBar
                  key={activeThreadEnvironmentId}
                  crewmateHandle={crewOrigin?.crewmate ?? null}
                  environmentId={activeThreadEnvironmentId}
                  mate={mate}
                  sidePanel={sidePanel}
                  threadId={isServerThread ? activeThreadId : null}
                  watching={watching}
                />
              )}
            </AppBarSeat>
            {linkVoice.surface === "header" ? (
              // A link that is only reconnecting says so here, in the status's seat: no banner.
              <span className="ms-3 flex shrink-0">
                <MateLinkMarker
                  cause={linkVoice.details}
                  onTryNow={
                    linkVoice.actions.includes("try-now")
                      ? () => tryMateAgain(activeThreadEnvironmentId)
                      : undefined
                  }
                  words={linkVoice.text ?? "Reconnecting…"}
                />
              </span>
            ) : null}
          </>
        ) : (
          <WorkspaceBreadcrumb ariaLabel="Thread breadcrumb" className="flex-1">
            {/* The project always leads the header: knowing which project a
            thread lives in is priority zero, and the thread title alone
            doesn't answer it. */}
            {!watching && whoLivesHere.kind === "nobody" && activeProjectName ? (
              <>
                <WorkspaceBreadcrumbItem>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <InlineButton
                          aria-label={`New thread in ${activeProjectName}`}
                          onClick={onNewThreadInProject}
                          className="min-w-0 shrink"
                          tone="muted"
                        />
                      }
                    >
                      <ProjectFavicon
                        environmentId={activeThreadEnvironmentId}
                        cwd={activeProjectCwd ?? ""}
                        faviconPath={activeProjectFaviconPath}
                        className="size-3.5"
                      />
                      <span className="max-w-40 truncate">{activeProjectName}</span>
                    </TooltipTrigger>
                    <TooltipPopup side="top">New thread in {activeProjectName}</TooltipPopup>
                  </Tooltip>
                </WorkspaceBreadcrumbItem>
                <WorkspaceBreadcrumbSeparator />
              </>
            ) : null}
            {crewOrigin !== null || (whoLivesHere.kind !== "nobody" && !spoken) ? null : (
              <WorkspaceBreadcrumbItem current className="flex-1">
                {titleContent}
              </WorkspaceBreadcrumbItem>
            )}
          </WorkspaceBreadcrumb>
        )}
        {/* The sync indicator's seat: always this size, so a thread catching up
          with its server spins here and moves nothing (`threadSyncSlot.ts`). A
          Mate's bar holds its own, outside its row (`AppBarView`). */}
        {lead === "strip" ? null : (
          <span
            className="flex size-4 shrink-0 items-center justify-center"
            data-thread-sync-slot="true"
            ref={registerThreadSyncSlot}
          />
        )}
        <ConversationOpeningWaits
          as="div"
          ref={headerActionsRef}
          data-chat-header-actions
          // Every action here arrives with the conversation at the opening's hand-off, never a
          // step ahead of it (`ConversationOpeningWaits`).
          className={cn(
            "flex shrink-0 items-center justify-end",
            // A Mate's header is a row of borderless buttons, 4 px apart like
            // the panel toggles beside it — held so while its Mate is not named yet.
            lead === "breadcrumb" ? "gap-2 @3xl/header-actions:gap-3" : "gap-1",
            lead === "strip" && "has-[button:not(.hidden)]:ms-3",
            // Reserve two panel toggles (28px at sm) with their 4px gap and
            // 1px edge inset, plus the gap the actions keep between themselves so
            // the terminal toggle does not sit against the last action. The page
            // header adds 8px more right padding at sm. A phone shows the panel's
            // toggle alone (32px): the terminal's is in the menu.
            rightPanelOpen || lead === "strip"
              ? "pr-0"
              : lead === "breadcrumb"
                ? "pr-10.25 sm:pr-15.25 @3xl/header-actions:pr-16.25"
                : "pr-9.25 sm:pr-14.25",
          )}
        >
          <Menu open={menuShown && actionsOpen} onOpenChange={setActionsOpen}>
            <MenuTrigger
              className={menuShown ? undefined : "hidden"}
              render={<Button aria-label="More header actions" size="icon-sm" variant="sidebar" />}
            >
              <EllipsisIcon className="size-4" />
            </MenuTrigger>
            <div ref={mountInlineActions} className="contents" />
            <MenuPopup
              data-chat-header-actions
              keepMounted
              aria-label="Header actions"
              align="end"
              finalFocus={menuShown ? undefined : false}
            >
              <div ref={mountMenuActions} className="contents" />
              {createPortal(headerActions, actionsContainer)}
              {terminalInMenu ? (
                <>
                  {projectActionsInMenu ? <MenuSeparator /> : null}
                  <MenuItem data-header-terminal onClick={onToggleTerminal}>
                    <PanelBottomIcon />
                    {terminalOpen ? "Hide terminal" : "Terminal"}
                  </MenuItem>
                </>
              ) : null}
            </MenuPopup>
          </Menu>
          {mate === undefined ? null : (
            <ConversationOpeningWaits
              aria-hidden={conversationLoading ? true : undefined}
              className={conversationLoading ? "invisible contents" : "contents"}
            >
              {mate.chief === true && overviewDraws ? (
                // A Chief's way out is its organization: the overview's cards beside it.
                <ChiefOverviewButton threadRef={activeThreadRef} />
              ) : projectPage?.kind === "none" ? (
                // Only a Mate in no project: a project's page carries the way there.
                <ZeropsProjectLink projectUrl={mate.projectUrl} />
              ) : null}
            </ConversationOpeningWaits>
          )}
        </ConversationOpeningWaits>
      </div>
    </MateFaceAsMark.Provider>
  );
});
