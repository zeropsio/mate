/**
 * The menu's capsule wired to the session: the person and their Chief at the menu's head, and what
 * a press on the person opens over it (`AccountPanel`). One panel for the open menu and the closed
 * one: it stays open as the menu does either.
 */
import { zeropsGuiBase } from "@t3tools/client-runtime/zerops/gui";
import { useLocation } from "@tanstack/react-router";
import { createContext, type ReactNode, useContext, useMemo, useRef, useState } from "react";

import { useTheme } from "~/hooks/useTheme";
import { useMyMateFaces } from "~/zerops/mateFaces";
import { useMenuAccount, useMenuPerson, useMenuShortcut } from "~/zerops/menuAccount";
import { useOrganizations, useSwitchOrganization } from "./useOrganizationSwitch";
import { zeropsHqOrigin } from "~/zerops/signInMode";

import { settingsPlaceOf, settingsRoomPages } from "../settings/settingsRooms";
import { Button } from "../ui/button";
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { useSidebar } from "../ui/sidebar";
import { AccountPanel } from "./AccountPanel";
import { OrganizationListProvider, OrganizationSwitch } from "./OrganizationSwitch";
import {
  type CapsuleChief,
  type CapsulePerson,
  CapsulePersonFace,
  SidebarCapsule,
  useCapsuleLit,
} from "./SidebarCapsule";

type AccountPanelControl = "rail" | "menu";
const AccountPanelContext = createContext<{
  readonly open: AccountPanelControl | null;
  readonly setOpen: (control: AccountPanelControl | null) => void;
} | null>(null);

/** The HQ gate replaces the menu's tree, but must keep the panel the person opened. */
export function SidebarAccountMenuProvider({ children }: { readonly children: ReactNode }) {
  const [open, setOpen] = useState<AccountPanelControl | null>(null);
  const value = useMemo(() => ({ open, setOpen }), [open]);
  return (
    <AccountPanelContext value={value}>
      <OrganizationListProvider>{children}</OrganizationListProvider>
    </AccountPanelContext>
  );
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
  }) => ReactNode;
}) {
  const shared = useContext(AccountPanelContext);
  const [own, setOwn] = useState<AccountPanelControl | null>(null);
  const { open, setOpen } = shared ?? { open: own, setOpen: setOwn };
  const control = upright ? "rail" : "menu";
  const capsule = useRef<HTMLSpanElement>(null);
  const lit = useCapsuleLit();
  const close = () => setOpen(null);
  const label =
    person.organization === null
      ? `${person.name}: your pages and Zerops`
      : `${person.name} in ${person.organization}: your pages and the organization's`;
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
  // With more than one, the organization's mark stands on the switch and not on the photo too.
  const switches = useOrganizations().organizations.length > 1;
  if (person === null) return null;
  const upright = collapsed && !isMobile;
  const capsule = (
    <AccountCapsule chief={chief} person={{ ...person, marked: !switches }} upright={upright}>
      {({ capsule, close }) => (
        <LiveAccountPanel
          capsule={capsule}
          close={close}
          onSetUpChief={chief?.setup === "offer" ? chief.onOpen : undefined}
          upright={upright}
        />
      )}
    </AccountCapsule>
  );
  return switches ? (
    <span className={upright ? "grid justify-items-center gap-2" : "flex items-center gap-1.5"}>
      {capsule}
      <OrganizationSwitch upright={upright} />
    </span>
  ) : (
    capsule
  );
}

/** The panel over what is read only while it is open. */
function LiveAccountPanel({
  capsule,
  close,
  onSetUpChief,
  upright,
}: {
  readonly capsule: ReactNode;
  readonly close: () => void;
  /** Where the capsule offers a Chief: the page that sets one up. */
  readonly onSetUpChief: (() => void) | undefined;
  readonly upright: boolean;
}) {
  const person = useMenuPerson();
  const account = useMenuAccount();
  const myMates = useMyMateFaces();
  const shortcut = useMenuShortcut();
  const switchOrganization = useSwitchOrganization();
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
      invites={person.administers}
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
      name={person.name}
      onAppearance={setAppearanceMode}
      onLeave={leave}
      onSelectOrganization={switchOrganization}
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
      organizationLine={account.organizationLine}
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
    />
  );
}

const ZEROPS_BOX_URL = "https://box.zerops.io";
