/**
 * The menu's capsule wired to the session: the person and their Chief at the menu's head, and what
 * a press on the person opens over it (`AccountPanel`). One panel for the open menu and the closed
 * one: it stays open as the menu does either.
 */
import { zeropsAccountDisplay, zeropsInvitationsFromUser } from "@t3tools/client-runtime/zerops";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { zeropsGuiBase } from "@t3tools/client-runtime/zerops/gui";
import { useAtomValue } from "@effect/atom-react";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { createContext, type ReactNode, useContext, useMemo, useRef, useState } from "react";

import { shortcutLabelForCommand } from "~/keybindings";
import { useTheme } from "~/hooks/useTheme";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { hqPeopleAtom } from "~/state/zerops";
import { useMenuBilling } from "~/zerops/accountCredit";
import { useRingsHere } from "~/zerops/bellDevice";
import { useChiefSetupEntry } from "~/zerops/chiefSetup";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { zeropsHqOrigin } from "~/zerops/signInMode";
import { useViewerCalled } from "~/zerops/useZeropsMateOwners";

import { settingsPlaceOf, settingsRoomPages } from "../settings/settingsRooms";
import { Button } from "../ui/button";
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { useSidebar } from "../ui/sidebar";
import { AccountPanel } from "./AccountPanel";
import {
  type CapsuleChief,
  type CapsulePerson,
  CapsulePersonFace,
  SidebarCapsule,
} from "./SidebarCapsule";
import {
  accountCreditFigure,
  organizationSwitchLanding,
  sidebarAccountRoleLine,
} from "./SidebarZeropsAccount.logic";
import { useViewerWaits } from "./useSidebarWaiting";

type AccountPanelControl = "rail" | "menu";
const AccountPanelContext = createContext<{
  readonly open: AccountPanelControl | null;
  readonly setOpen: (control: AccountPanelControl | null) => void;
} | null>(null);

/** The HQ gate replaces the menu's tree, but must keep the panel the person opened. */
export function SidebarAccountMenuProvider({ children }: { readonly children: ReactNode }) {
  const [open, setOpen] = useState<AccountPanelControl | null>(null);
  return <AccountPanelContext value={{ open, setOpen }}>{children}</AccountPanelContext>;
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
        press={
          <PopoverTrigger
            render={
              <Button
                aria-label={label}
                className="group/half"
                data-zerops-surface="sidebar-account"
                shape="round"
                variant="bare"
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
              press={
                <PopoverClose
                  render={
                    <Button
                      aria-label="Close"
                      className="group/half"
                      shape="round"
                      variant="bare"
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
  // Optional on purpose: the menu renders in the shell, and a shell that white-screens because no
  // session is mounted is worse than one with no capsule.
  const session = useZeropsSessionOptional();
  const called = useViewerCalled();
  const { isMobile } = useSidebar();
  if (session === null || session.status !== "signed-in") return null;
  const account = zeropsAccountDisplay(session.user, called);
  const name = account.fullName ?? account.name;
  const organization = session.activeOrganization?.name.trim() ?? "";
  const upright = collapsed && !isMobile;
  return (
    <AccountCapsule
      chief={chief}
      person={{
        name,
        picture: account.avatarUrl,
        organization: organization === "" ? null : organization,
      }}
      upright={upright}
    >
      {({ capsule, close }) => (
        <LiveAccountPanel capsule={capsule} close={close} name={name} upright={upright} />
      )}
    </AccountCapsule>
  );
}

/** The panel's facts, read only while it is open. */
function LiveAccountPanel({
  capsule,
  close,
  name,
  upright,
}: {
  readonly capsule: ReactNode;
  readonly close: () => void;
  readonly name: string;
  readonly upright: boolean;
}) {
  const session = useZeropsSessionOptional();
  const navigate = useNavigate();
  const router = useRouter();
  const { isMobile, setOpenMobile, toggleSidebar } = useSidebar();
  const current = useLocation({
    select: (location) => settingsPlaceOf(location.pathname)?.page.to ?? null,
  });
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const { appearanceMode, setAppearanceMode } = useTheme();
  const people = useAtomValue(hqPeopleAtom);
  const billing = useMenuBilling();
  const rings = useRingsHere() !== null;
  const { items } = useViewerWaits();
  const offersChief = useChiefSetupEntry();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const user = session?.status === "signed-in" ? session.user : null;
  const invitations = useMemo(() => (user === null ? [] : zeropsInvitationsFromUser(user)), [user]);
  if (session === null || user === null) return null;
  const { activeOrganization, organizations, selectOrganization, signOut } = session;
  const viewer = {
    withOrganization: activeOrganization !== null,
    administers: mayReadBilling(activeOrganization?.roleCode),
  };
  const leave = () => {
    close();
    if (isMobile) setOpenMobile(false);
  };
  return (
    <AccountPanel
      appearance={appearanceMode}
      capsule={capsule}
      current={current}
      email={user.email ?? null}
      facts={{
        people: people === null ? null : Object.keys(people).length,
        credit: billing === null ? null : accountCreditFigure(billing),
        rings,
        signIns: items.filter(({ kind }) => kind === "sign-in").length,
      }}
      invitations={invitations}
      invites={viewer.administers}
      menu={
        isMobile
          ? null
          : {
              shortcut: shortcutLabelForCommand(keybindings, "sidebar.toggle") ?? undefined,
              onToggle: () => {
                close();
                toggleSidebar();
              },
            }
      }
      name={name}
      onAppearance={setAppearanceMode}
      onLeave={leave}
      onSelectOrganization={(membershipId) => {
        // Read once the switch is in view, so the home lands the new organization's.
        const landing = organizationSwitchLanding({
          pathname: router.state.location.pathname,
          from: activeOrganization?.membershipId,
          to: membershipId,
        });
        void selectOrganization(membershipId).then(() => {
          if (landing !== null) void navigate({ to: landing });
        });
      }}
      onSetUpChief={
        offersChief
          ? () => {
              leave();
              void navigate({ to: "/chief" });
            }
          : undefined
      }
      organization={activeOrganization}
      organizationLine={sidebarAccountRoleLine(activeOrganization)}
      organizations={organizations}
      pages={{
        organization: settingsRoomPages("organization", viewer),
        you: settingsRoomPages("you", viewer),
      }}
      places={{ hq: zeropsHqOrigin(), platform: zeropsGuiBase(), box: ZEROPS_BOX_URL }}
      signOut={{
        busy: signingOut,
        failed: signOutError !== null,
        onPress: () => {
          setSigningOut(true);
          setSignOutError(null);
          void signOut()
            .catch((cause: unknown) => {
              setSignOutError(zeropsErrorMessage(cause));
            })
            .finally(() => {
              setSigningOut(false);
            });
        },
      }}
      upright={upright}
    />
  );
}

const ZEROPS_BOX_URL = "https://box.zerops.io";
