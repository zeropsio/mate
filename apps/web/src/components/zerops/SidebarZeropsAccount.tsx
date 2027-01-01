/**
 * The menu's capsule wired to the session: the person and their Chief at the menu's head, and what
 * a press on the person opens over it (`AccountPanel`). One panel for the open menu and the closed
 * one: it stays open as the menu does either.
 */
import { zeropsGuiBase } from "@t3tools/client-runtime/zerops/gui";
import { useLocation } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useTheme } from "~/hooks/useTheme";
import { useMyMateFaces } from "~/zerops/mateFaces";
import { useMenuAccount, useMenuPerson, useMenuShortcut } from "~/zerops/menuAccount";
import {
  useMutedOrganizations,
  useOtherOrganizationsAgain,
  useOtherOrganizationsWaits,
} from "~/zerops/otherOrganizations";
import { useOrgRight } from "~/zerops/useHqOffers";
import { zeropsHqOrigin } from "~/zerops/signInMode";

import { settingsPlaceOf, settingsRoomPages } from "../settings/settingsRooms";
import { Button } from "../ui/button";
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { useSidebar } from "../ui/sidebar";
import { AccountPanel } from "./AccountPanel";
import { neededElsewhereWords } from "./OrganizationSwitch.logic";
import {
  type CapsuleChief,
  type CapsulePerson,
  CapsulePersonFace,
  SidebarCapsule,
  useCapsuleLit,
} from "./SidebarCapsule";
import { useOrganizations, useSwitchOrganization } from "./useOrganizationSwitch";

type AccountPanelControl = "rail" | "menu";
const AccountPanelContext = createContext<{
  readonly open: AccountPanelControl | null;
  readonly setOpen: (control: AccountPanelControl | null) => void;
  /** The panel's list of the person's organizations is open. */
  readonly switching: boolean;
  readonly setSwitching: (switching: boolean) => void;
} | null>(null);

/** Which panel is open and whether it lists the organizations: it opens on the pages every time. */
function useAccountPanelState() {
  const [state, setState] = useState<{
    readonly open: AccountPanelControl | null;
    readonly switching: boolean;
  }>({ open: null, switching: false });
  return useMemo(
    () => ({
      ...state,
      setOpen: (open: AccountPanelControl | null) => setState({ open, switching: false }),
      setSwitching: (switching: boolean) => setState((held) => ({ ...held, switching })),
    }),
    [state],
  );
}

/** The HQ gate replaces the menu's tree, but must keep the panel the person opened, as it stands. */
export function SidebarAccountMenuProvider({ children }: { readonly children: ReactNode }) {
  const panel = useAccountPanelState();
  return <AccountPanelContext value={panel}>{children}</AccountPanelContext>;
}

/** The capsule and its panel, whatever the panel holds. */
export function AccountCapsule({
  person,
  chief,
  upright = false,
  children,
}: {
  readonly person: CapsulePerson;
  readonly chief: CapsuleChief | null;
  /** In the closed menu. */
  readonly upright?: boolean;
  /** The panel, holding the capsule given, drawn where the pressed one stands. */
  readonly children: (panel: {
    readonly capsule: ReactNode;
    readonly close: () => void;
    readonly switching: boolean;
    readonly onSwitching: (switching: boolean) => void;
  }) => ReactNode;
}) {
  const shared = useContext(AccountPanelContext);
  const own = useAccountPanelState();
  const { open, setOpen, switching, setSwitching } = shared ?? own;
  const control = upright ? "rail" : "menu";
  const capsule = useRef<HTMLSpanElement>(null);
  const lit = useCapsuleLit();
  const close = () => setOpen(null);
  const label =
    (person.organization === null
      ? `${person.name}: your pages and Zerops`
      : `${person.name} in ${person.organization}: your pages and the organization's`) +
    (typeof person.neededElsewhere === "string" ? `. ${person.neededElsewhere}` : "");
  const face = (drawnOpen: boolean) => (
    <CapsulePersonFace alone={chief === null} open={drawnOpen} person={person} upright={upright} />
  );
  return (
    <Popover onOpenChange={(next) => setOpen(next ? control : null)} open={open === control}>
      <SidebarCapsule
        chief={chief}
        lit={lit}
        press={
          <PopoverTrigger
            render={
              <Button
                aria-label={label}
                className="group/half"
                data-zerops-surface="sidebar-account"
                shape="round"
                variant="bare"
                {...lit.of("person")}
              />
            }
          >
            {face(false)}
          </PopoverTrigger>
        }
        ref={capsule}
        upright={upright}
      />
      <PopoverPopup aria-label={label} anchor={capsule} variant="over">
        {children({
          close,
          switching,
          onSwitching: setSwitching,
          capsule: (
            <SidebarCapsule
              chief={
                chief === null
                  ? null
                  : {
                      ...chief,
                      onOpen: () => {
                        close();
                        chief.onOpen();
                      },
                    }
              }
              lit={lit}
              press={
                <PopoverClose
                  render={
                    <Button
                      aria-label="Close"
                      className="group/half"
                      shape="round"
                      variant="bare"
                      {...lit.of("person")}
                    />
                  }
                >
                  {face(true)}
                </PopoverClose>
              }
              upright={upright}
            />
          ),
        })}
      </PopoverPopup>
    </Popover>
  );
}

/**
 * The capsule wired to the session. Nothing while nobody is signed in: a signed-out menu has no
 * account to name, and the door is the whole screen anyway.
 */
export function SidebarAccount({
  chief,
  collapsed = false,
}: {
  readonly chief: CapsuleChief | null;
  /** In the closed menu. */
  readonly collapsed?: boolean;
}) {
  const person = useMenuPerson();
  const { isMobile } = useSidebar();
  const { organizations } = useOrganizations();
  const neededElsewhere = neededElsewhereWords(organizations, useOtherOrganizationsWaits());
  if (person === null) return null;
  const upright = collapsed && !isMobile;
  return (
    <AccountCapsule chief={chief} person={{ ...person, neededElsewhere }} upright={upright}>
      {({ capsule, close, switching, onSwitching }) => (
        <LiveAccountPanel
          capsule={capsule}
          close={close}
          onSwitching={onSwitching}
          switching={switching}
          onSetUpChief={chief?.setup === "offer" ? chief.onOpen : undefined}
          upright={upright}
        />
      )}
    </AccountCapsule>
  );
}

/** The panel over what is read only while it is open. */
function LiveAccountPanel({
  capsule,
  close,
  switching,
  onSwitching,
  onSetUpChief,
  upright,
}: {
  readonly capsule: ReactNode;
  readonly close: () => void;
  readonly switching: boolean;
  readonly onSwitching: (switching: boolean) => void;
  /** Where the capsule offers a Chief: the page that sets one up. */
  readonly onSetUpChief: (() => void) | undefined;
  readonly upright: boolean;
}) {
  const person = useMenuPerson();
  const account = useMenuAccount();
  const invites = useOrgRight("access");
  const myMates = useMyMateFaces();
  const shortcut = useMenuShortcut();
  const switchOrganization = useSwitchOrganization();
  const waits = useOtherOrganizationsWaits();
  const mutes = useMutedOrganizations(waits);
  // The list opens on what waits now.
  const askAgain = useOtherOrganizationsAgain();
  useEffect(askAgain, [askAgain]);
  const { isMobile, setOpenMobile, toggleSidebar } = useSidebar();
  const current = useLocation({
    select: (location) => settingsPlaceOf(location.pathname)?.page.to ?? null,
  });
  const { appearanceMode, setAppearanceMode } = useTheme();
  const [signOut, setSignOut] = useState<"ready" | "busy" | "failed">("ready");
  if (person === null || account === null) return null;
  const leave = () => {
    close();
    if (isMobile) setOpenMobile(false);
  };
  return (
    <AccountPanel
      appearance={appearanceMode}
      capsule={capsule}
      current={current}
      email={person.email}
      facts={account.facts}
      invitations={account.invitations}
      invites={invites}
      menu={
        isMobile
          ? null
          : {
              shortcut,
              onToggle: () => {
                close();
                toggleSidebar();
              },
            }
      }
      mutes={mutes}
      name={person.name}
      onAppearance={setAppearanceMode}
      onLeave={leave}
      onSelectOrganization={switchOrganization}
      onSwitching={onSwitching}
      switching={switching}
      chiefOffer={
        onSetUpChief === undefined
          ? undefined
          : {
              mates: myMates,
              onSetUp: () => {
                leave();
                onSetUpChief();
              },
            }
      }
      organization={account.organization}
      organizationRole={account.organizationRole}
      organizations={account.organizations}
      pages={{
        organization: settingsRoomPages("organization", person),
        you: settingsRoomPages("you", person),
      }}
      places={{ hq: zeropsHqOrigin(), platform: zeropsGuiBase(), box: ZEROPS_BOX_URL }}
      signOut={{
        busy: signOut === "busy",
        failed: signOut === "failed",
        onPress: () => {
          setSignOut("busy");
          void account.signOut().then(
            () => setSignOut("ready"),
            () => setSignOut("failed"),
          );
        },
      }}
      upright={upright}
      waits={waits}
    />
  );
}

const ZEROPS_BOX_URL = "https://box.zerops.io";
