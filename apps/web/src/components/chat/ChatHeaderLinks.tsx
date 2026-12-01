/**
 * The Mate's public addresses in the conversation's top bar: one compact
 * control, its sites grouped by place as the panel's Browser groups them. A pick opens
 * it as its own tab in the panel's Browser; the row's arrow, or ⌘-click, opens
 * it in a new browser tab. Nothing is drawn while the Mate has no address. In a project with a
 * page, *Board* and *Project* stand before it, Sites opens the project's panel and *Versions*
 * opens the application's places in a separate tab.
 *
 * The owner, 2026-10-03: "I also question whether ability to open public
 * links shouldnt be in top bar of the main convo".
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { addressGroups, type AppAddress } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { AppWindowIcon, ChevronDownIcon, GlobeIcon, LayoutDashboardIcon } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";

import { useThreadShell } from "~/state/entities";
import type { MateProjectPage } from "~/zerops/mateIdentities";
import { previewWindowLocation } from "~/zerops/previewWindowLocation";
import { useKnownMate } from "~/zerops/useZeropsMates";
import type { ProjectSitesInput } from "../zerops/SidebarProjectSites";
import { ApplicationSites } from "../zerops/SidebarProjectSites";
import { Button } from "../ui/button";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardDoor } from "../zerops/projectAutomation/BoardDoor";
import { useBoardWaitingCount } from "../zerops/projectAutomation/ProjectAutomation";
import { MateAddressExternalLink, openMateAddress } from "../zerops/MateAddresses";
import { useConversationAddresses } from "../zerops/useConversationAddresses";
import { Text } from "~/components/ui/text";

/** The Sites button, the same whichever panel it opens. */
const sitesButton = (
  <Button
    aria-label="Open the Mate's sites"
    // A phone's line holds the Mate, what waits on the person, the menu and the panel's toggle:
    // Sites stands there only while the Mate's name is alone on it. A Review, a task's state or a
    // crew takes its room; the menu's row and the panel's Browser still lead to every address.
    className="max-sm:[[data-chat-header]:has([data-conversation-strip]_:is([data-chat-header-review],[data-zerops-surface=mate-task-session],[data-conversation-crew]))_&]:hidden"
    data-header-sites=""
    size="sm"
    variant="sidebar"
  />
);
const sitesWords = (
  <>
    <GlobeIcon className="size-3.5 shrink-0" />
    <span className="hidden text-line @3xl/header-actions:inline">Sites</span>
    <ChevronDownIcon className="size-3 shrink-0 opacity-70" />
  </>
);
/** The Sites button alone, without a panel to open: the design harnesses' header. */
export function SitesButtonView() {
  return cloneElement(sitesButton, undefined, sitesWords);
}
const projectWords = (
  <>
    <LayoutDashboardIcon aria-hidden="true" className="size-3.5 shrink-0" />
    {/* Its word as Sites has its own, given way together in a narrow header. */}
    <span className="hidden text-line @3xl/header-actions:inline">Project</span>
  </>
);
const versionsWords = (
  <>
    <AppWindowIcon aria-hidden="true" />
    <span className="hidden text-line @3xl/header-actions:inline">Versions</span>
  </>
);

/**
 * A link's room before the link is known to stand there: its own shape, unseen and out of reach,
 * so the header's line is already as wide as it will be and nothing on it moves when the link
 * arrives. The header never shows a link it would take back.
 */
function HeldLink({ children }: { readonly children: ReactNode }) {
  return (
    <span aria-hidden="true" className="invisible contents" data-header-link-held="" inert>
      {children}
    </span>
  );
}

/**
 * The header's links for the Mate that lives here, decided from who the Mate is (`page`,
 * `mateProjectPage`) on the first frame:
 *
 * - its project has a page: its application's *Board*, *Project* and *Versions* at once, and
 *   *Sites* once the menu has drawn it (`sites`), with its room held meanwhile;
 * - not known yet: every room held, nothing in them;
 * - no project page, or no Mate: the Mate's own addresses, where it has any.
 */
export function ChatHeaderLinks({
  environmentId,
  threadId,
  page,
  sites,
  projectInMenu = false,
}: {
  /** A phone's header carries the project's page in its menu (`ChatHeader`): no door, no room. */
  readonly projectInMenu?: boolean;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** Whether the Mate's project has its own page; absent where no Mate of a project lives here. */
  readonly page?: MateProjectPage | undefined;
  /** The application's Sites input, as read by the project page too. */
  readonly sites?: ProjectSitesInput | undefined;
}) {
  const navigate = useNavigate();
  const threadRef = scopeThreadRef(environmentId, threadId);
  const versionsMateId = useKnownMate(environmentId)?.projectId;
  const versionsThread = useThreadShell(page?.kind === "page" ? threadRef : null);
  const sitesControl =
    page?.kind === "page" ? (
      sites === undefined ? null : (
        <ApplicationSites
          sites={sites}
          surface="chat-header-sites"
          trigger={cloneElement(sitesButton, { "aria-label": "Open the project's sites" })}
        >
          {sitesWords}
        </ApplicationSites>
      )
    ) : (
      <ConversationSitesMenu threadRef={threadRef} />
    );
  return (
    <HeaderLinksView
      board={
        page?.kind === "page" && !projectInMenu ? <HeaderBoardDoor groupId={page.groupId} /> : null
      }
      onOpenProject={(groupId) => {
        void navigate({ to: "/group/$groupId/flow", params: { groupId } });
      }}
      page={page}
      projectInMenu={projectInMenu}
      sites={sitesControl}
      versionsLink={
        page?.kind === "page" ? (
          <Link
            {...previewWindowLocation(
              page.groupId,
              undefined,
              versionsMateId === undefined
                ? undefined
                : {
                    from: "conversation",
                    mateProjectId: versionsMateId,
                    conversationId: threadId,
                    ...(versionsThread !== null &&
                    versionsThread.lease == null &&
                    versionsThread.worktreePath === null
                      ? { worksInWorkspace: true }
                      : {}),
                  },
            )}
            target="_blank"
            rel="noreferrer"
          />
        ) : undefined
      }
    />
  );
}

function ConversationSitesMenu({
  threadRef,
}: {
  readonly threadRef: Parameters<typeof openMateAddress>[0];
}) {
  const { addresses } = useConversationAddresses(threadRef.environmentId);
  return <MateSitesMenu addresses={addresses} threadRef={threadRef} />;
}

/** The Sites menu for a Mate without an application page. */
export function MateSitesMenu({
  addresses,
  threadRef,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly threadRef: Parameters<typeof openMateAddress>[0];
}) {
  const groups = addressGroups(addresses);
  if (groups.length === 0) return null;
  return (
    <Menu>
      <MenuTrigger render={sitesButton}>{sitesWords}</MenuTrigger>
      <MenuPopup align="end" aria-label="The Mate's sites" width="lg">
        {groups.map((group) => (
          <MenuGroup data-browser-site-group={group.place} key={group.place}>
            <MenuGroupLabel>{group.title}</MenuGroupLabel>
            {group.rows.map((address) => {
              const line = address.line.join(" · ");
              return (
                <MenuItem
                  data-mate-address={address.key}
                  key={address.key}
                  onAuxClick={(event) => openMateAddress(threadRef, address, event)}
                  onClick={(event) => openMateAddress(threadRef, address, event)}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-foreground">{address.tab}</span>
                    <Text truncate variant="note">
                      {address.host}
                    </Text>
                    {line && (
                      <Text title={line} truncate variant="note">
                        {line}
                      </Text>
                    )}
                  </span>
                  <MateAddressExternalLink address={address} />
                </MenuItem>
              );
            })}
          </MenuGroup>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** The application's Board, with how many of its tasks wait for the reader. */
function HeaderBoardDoor({ groupId }: { readonly groupId: string }) {
  return <BoardDoor count={useBoardWaitingCount(groupId)} groupId={groupId} place="header" />;
}

/**
 * The links as drawn, from what is known: `sites` is the Sites control where there is one to
 * press, `board` the application's Board door. A project with a page holds Sites' room until then;
 * a project not known yet holds every room.
 */
export function HeaderLinksView({
  page,
  sites,
  board = null,
  versionsLink,
  onOpenProject,
  projectInMenu = false,
}: {
  readonly projectInMenu?: boolean;
  readonly page: MateProjectPage | undefined;
  readonly sites: ReactNode;
  /** The application's Board door (`BoardDoor`), for a Mate whose project has a page. */
  readonly board?: ReactNode;
  readonly versionsLink?: ReactElement | undefined;
  readonly onOpenProject: (groupId: string) => void;
}) {
  if (page?.kind === "unknown") {
    return (
      <HeldLink>
        {projectInMenu ? null : (
          <>
            <BoardDoor count={undefined} groupId={null} place="header" />
            <Button size="sm" variant="sidebar">
              {projectWords}
            </Button>
          </>
        )}
        <Button size="sm" variant="sidebar">
          {sitesWords}
        </Button>
        <Button size="sm" variant="sidebar">
          {versionsWords}
        </Button>
      </HeldLink>
    );
  }
  if (page?.kind !== "page") return sites;
  const { groupId } = page;
  return (
    <>
      {board}
      {projectInMenu ? null : (
        <ProjectPageLink
          onOpen={() => {
            onOpenProject(groupId);
          }}
          projectName={page.projectName}
        />
      )}
      {sites ?? (
        <HeldLink>
          <Button size="sm" variant="sidebar">
            {sitesWords}
          </Button>
        </HeldLink>
      )}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label="Versions"
              data-zerops-surface="header-versions"
              render={versionsLink}
              size="sm"
              variant="sidebar"
            />
          }
        >
          {versionsWords}
        </TooltipTrigger>
        <TooltipPopup side="bottom">Open with Mate bar</TooltipPopup>
      </Tooltip>
    </>
  );
}

/**
 * The project's own page, one press from its Mate's conversation, just before Sites — the menu
 * row's door to it, with its icon (the owner, 2026-10-18: "we should add a link to project detail
 * somewhere to the app bar"). Drawn only for a Mate in a project: `onOpen` absent, no door.
 */
export function ProjectPageLink({
  projectName,
  onOpen,
}: {
  readonly projectName: string | undefined;
  readonly onOpen: (() => void) | undefined;
}) {
  if (onOpen === undefined) return null;
  const label = projectName === undefined ? "Open the project" : `Open ${projectName}`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            data-zerops-surface="header-project-page"
            onClick={onOpen}
            size="sm"
            variant="sidebar"
          />
        }
      >
        {projectWords}
      </TooltipTrigger>
      <TooltipPopup side="bottom">{label}</TooltipPopup>
    </Tooltip>
  );
}
