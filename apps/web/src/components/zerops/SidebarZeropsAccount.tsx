/**
 * The menu's foot: whose work this is, whose organization's projects are
 * listed above, and everything the foot used to spend a glyph each on.
 *
 * Four unlabelled glyphs said nothing about the account and nothing about the
 * organization — and the organization decides every row in the menu, so a
 * person could read someone else's projects with nothing on screen saying so.
 * One row says both, in the two lines a messenger uses for a person, and the
 * places fold into its menu where a name is cheaper than a glyph.
 *
 * The viewer's photo, name and role ("Acme · Owner"), then one ··· whose menu holds Show and
 * Order, the organization, the places and Sign out — and the one quiet offer of a Chief
 * (`useChiefSetupEntry`). On the rail the photo alone opens it.
 */

import { useAtomValue } from "@effect/atom-react";
import { cn } from "~/lib/utils";
import {
  organizationBillingAtom,
  type BillingTone,
  type OrganizationBilling,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArrowUpRightIcon,
  Building2Icon,
  EllipsisIcon,
  LogOutIcon,
  WalletIcon,
} from "lucide-react";
import { zeropsHqOrigin } from "~/zerops/signInMode";
import { createContext, useContext, useId, useMemo, useState, type ReactNode } from "react";

import {
  zeropsInvitationsFromUser,
  type ZeropsOrganization,
  type ZeropsOrganizationInvitation,
  zeropsAccountDisplay,
  type ZeropsAccountDisplay,
} from "@t3tools/client-runtime/zerops";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";

import {
  PROJECT_ORDER_CHOICES,
  readMenuProjectOrder,
  useProjectOrder,
} from "~/zerops/projectOrderPreference";
import { MATE_SCOPE_CHOICES, useMateScope } from "~/zerops/mateScope";
import { useChiefSetupEntry } from "~/zerops/chiefSetup";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { useViewerCalled, useViewerCalledPending } from "~/zerops/useZeropsMateOwners";
import { fadeFillIn, useLoadFilled } from "~/lib/loadFills";
import { Button } from "../ui/button";
import { useSidebar } from "../ui/sidebar";
import {
  Menu,
  MenuGroupLabel,
  MenuItem,
  MenuItemText,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSwitch,
  MenuTrigger,
} from "../ui/menu";
import { PersonAvatar } from "./primitives";
import {
  organizationSwitchLanding,
  SIDEBAR_ACCOUNT_DESTINATIONS,
  sidebarAccountDestinationOf,
  sidebarAccountLines,
  sidebarAccountOrganizationChoices,
  sidebarAccountRoleLine,
  sidebarAccountRoleParts,
  type SidebarAccountDestination,
} from "./SidebarZeropsAccount.logic";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { Text } from "~/components/ui/text";

type AccountMenuControl = "rail" | "menu";
const AccountMenuContext = createContext<{
  readonly open: AccountMenuControl | null;
  readonly setOpen: (control: AccountMenuControl | null) => void;
} | null>(null);

/** The HQ gate replaces the sidebar tree, but must keep the account menu the person opened. */
export function SidebarAccountMenuProvider({ children }: { readonly children: ReactNode }) {
  const [open, setOpen] = useState<AccountMenuControl | null>(null);
  return <AccountMenuContext value={{ open, setOpen }}>{children}</AccountMenuContext>;
}

interface SidebarZeropsAccountProps {
  readonly account: ZeropsAccountDisplay;
  readonly organizations: ReadonlyArray<ZeropsOrganization>;
  /** Organizations that invited the account and wait for it to accept, listed but never chosen. */
  readonly invitations?: ReadonlyArray<ZeropsOrganizationInvitation>;
  readonly activeOrganization: ZeropsOrganization | null;
  /** The page open now, so the menu lights the row that names it. */
  readonly destination: SidebarAccountDestination["id"] | null;
  /** Icons stay the caller's: this module owns no icon map (design-system §3). */
  readonly destinationIcon: (id: SidebarAccountDestination["id"]) => ReactNode;
  readonly onSelectOrganization: (membershipId: string) => void;
  readonly onGo: (destination: SidebarAccountDestination) => void;
  readonly onSignOut: () => void;
  readonly signingOut?: boolean;
  readonly signOutError?: string | null;
  /** The rail: the picture alone, with the name only in the tooltip's place. */
  readonly collapsed?: boolean;
  /**
   * What the member list calls the person is still to come, and nothing is remembered of it
   * (`useViewerCalledPending`): the name's seat is held empty until it is known, or the menu fills.
   */
  readonly namePending?: boolean;
  /**
   * *Set up Chief*, where the account menu offers it (`useChiefSetupEntry`): its icon, the caller's, and
   * what a press opens.
   */
  readonly chief?: { readonly icon: ReactNode; readonly onSetUp: () => void } | undefined;
  /**
   * No list stands beside it — an account's first run, which holds nothing yet: how the list reads
   * (Show, Order) is not offered.
   */
  readonly unlisted?: boolean;
}

export function SidebarZeropsAccount({
  account,
  organizations,
  invitations = [],
  activeOrganization,
  destination,
  destinationIcon,
  onSelectOrganization,
  onGo,
  onSignOut,
  signingOut = false,
  signOutError = null,
  collapsed = false,
  namePending = false,
  chief,
  unlisted = false,
}: SidebarZeropsAccountProps) {
  const accountMenu = useContext(AccountMenuContext);
  const control = collapsed ? "rail" : "menu";
  const menuState =
    accountMenu === null
      ? {}
      : {
          open: accountMenu.open === control,
          onOpenChange: (open: boolean) => accountMenu.setOpen(open ? control : null),
        };
  const lines = sidebarAccountLines({ name: account.name, organization: activeOrganization });
  const credit = useAccountCredit(
    activeOrganization !== null && mayReadBilling(activeOrganization.roleCode)
      ? activeOrganization.id
      : null,
  );
  const role = sidebarAccountRoleParts(activeOrganization);
  // Not known when the foot first drew: its name comes with the menu's fill, not alone in the
  // moment the list is read.
  const menuFilled = useLoadFilled("menu");
  const [heldAtFirst] = useState(namePending);
  const nameHeld = heldAtFirst && !menuFilled;
  const menu = (
    <MenuPopup align={collapsed ? "start" : "end"} side="top" width="md">
      <SidebarZeropsAccountMenu
        account={account}
        activeOrganization={activeOrganization}
        destination={destination}
        destinationIcon={destinationIcon}
        invitations={invitations}
        onGo={onGo}
        onSelectOrganization={onSelectOrganization}
        onSignOut={onSignOut}
        organizations={organizations}
        signingOut={signingOut}
        signOutError={signOutError}
        chief={chief}
        unlisted={unlisted}
      />
    </MenuPopup>
  );

  // The rail: the picture alone opens the menu.
  if (collapsed) {
    return (
      <Menu {...menuState}>
        <MenuTrigger
          render={
            <Button
              aria-label={`Account: ${account.name}`}
              className="flex"
              data-zerops-surface="sidebar-account"
              variant="bare"
            />
          }
        >
          <PersonAvatar
            name={account.fullName ?? account.name}
            picture={account.avatarUrl}
            size={32}
          />
        </MenuTrigger>
        {menu}
      </Menu>
    );
  }

  // The viewer's photo, name and role are the one control, its ··· the sign that it opens: how the
  // list reads, the organization, the places, and the way out.
  return (
    <Menu {...menuState}>
      <MenuTrigger
        render={
          <Button
            // The button's name replaces its content for a screen reader: the balance and how it
            // stands are said here, as the colour says them on the line.
            aria-label={
              credit === null
                ? `Account: ${account.name}`
                : `Account: ${account.name}, credit ${credit.amount}${credit.words === null ? "" : `, ${credit.words}`}`
            }
            // Across the whole row up to the collapse button after it: a button sizes to its
            // content where nothing stretches it.
            className="group/foot my-1.5 h-13 w-full min-w-0 flex-1 justify-start text-start"
            data-zerops-surface="sidebar-account"
            size="lg"
            variant="sidebar"
          />
        }
      >
        <PersonAvatar
          name={account.fullName ?? account.name}
          picture={account.avatarUrl}
          size={32}
        />
        <span className="grid min-w-0 flex-auto">
          {/* A first visit: the seat, a line tall, until the name it will keep is known. */}
          <span className="min-w-0 truncate text-emphasis leading-5 font-medium text-sidebar-foreground">
            {nameHeld ? "\u00a0" : lines.name}
          </span>
          {/* An organization still being resolved is absent, never a placeholder: the foot must
              paint nothing it takes back. */}
          {role === null ? null : (
            <span
              className="truncate text-caption text-sidebar-muted-foreground"
              data-zerops-surface="sidebar-account-role"
            >
              {role.before}
              <span data-zerops-surface="sidebar-account-organization">{role.organization}</span>
              {role.after}
            </span>
          )}
        </span>
        {credit === null ? null : <AccountCredit credit={credit} />}
        <span
          aria-hidden="true"
          className="grid size-8 flex-none place-items-center text-sidebar-muted-foreground transition-colors duration-150 ease-out-strong group-hover/foot:text-sidebar-foreground group-data-popup-open/foot:text-sidebar-foreground"
        >
          <EllipsisIcon className="size-4" />
        </span>
      </MenuTrigger>
      {menu}
    </Menu>
  );
}

/**
 * An organization that invited the account: listed beside the ones it can switch to, so the
 * invitation is seen, but never chosen. Only the invitation email can accept it
 * (`zeropsInvitationsFromUser`), so the row says where to go instead.
 */
function InvitationRow({ invitation }: { readonly invitation: ZeropsOrganizationInvitation }) {
  const descriptionId = useId();
  return (
    <MenuRadioItem
      aria-describedby={descriptionId}
      data-zerops-account-invitation={invitation.id}
      disabled
      value={`invitation:${invitation.id}`}
      variant="check"
    >
      <MenuItemText
        description={INVITATION_HINT}
        descriptionId={descriptionId}
        label={invitation.name}
      />
    </MenuRadioItem>
  );
}

const INVITATION_HINT = "Invited — accept from the Zerops email";

/**
 * The menu's body: who, then how the list above reads, then which
 * organization, then where to go, then the way out. Split from the trigger so
 * it can be rendered — and read — without a popup being open.
 */
export function SidebarZeropsAccountMenu({
  account,
  organizations,
  invitations = [],
  activeOrganization,
  destination,
  destinationIcon,
  onSelectOrganization,
  onGo,
  onSignOut,
  signingOut = false,
  signOutError = null,
  chief,
  unlisted = false,
}: Omit<SidebarZeropsAccountProps, "collapsed">) {
  const choices = sidebarAccountOrganizationChoices(organizations);
  const projectOrder = useProjectOrder();
  const [mateScope, setMateScope] = useMateScope();
  return (
    <>
      <div className="flex items-center gap-3 px-2 py-2" data-zerops-account-identity="true">
        <PersonAvatar
          name={account.fullName ?? account.name}
          picture={account.avatarUrl}
          size={32}
        />
        <div className="min-w-0">
          <Text render={<p />} truncate variant="heading">
            {account.fullName ?? account.name}
          </Text>
          {/* What they are in the organization the list shows, as the prototype
              said it; the address where no organization is known yet. */}
          {(sidebarAccountRoleLine(activeOrganization) ?? account.email) === null ? null : (
            <Text render={<p />} truncate variant="note">
              {sidebarAccountRoleLine(activeOrganization) ?? account.email}
            </Text>
          )}
        </div>
      </div>

      {unlisted ? null : (
        <>
          {/* How the list above reads — whose Mates, and in which order the
              projects — both set once and left alone, so they live here rather
              than as chrome over the list; moving one project is the project's own
              heading and menu. *Custom* starts from the menu's order
              (`projectOrderPreference.ts`). */}
          <MenuSeparator />
          {/* Each a switch, as the approved prototype drew them: its label, then
              its choices on one track with the chosen one raised — a list of
              radio rows only greyed the chosen one, which read as the pointer
              (the owner, 2026-09-28: "much more shit"). Still the menu's own
              radio items, so the keys and the reader treat them as before; the
              menu stays open to show the list changing under it. */}
          <MenuSwitch
            label="Show"
            onValueChange={(value) => {
              const choice = MATE_SCOPE_CHOICES.find((entry) => entry.value === value);
              if (choice !== undefined) setMateScope(choice.value);
            }}
            value={mateScope}
          >
            {MATE_SCOPE_CHOICES.map((choice) => (
              <MenuRadioItem
                closeOnClick={false}
                data-zerops-account-scope={choice.value}
                key={choice.value}
                value={choice.value}
                variant="segment"
              >
                {choice.label}
              </MenuRadioItem>
            ))}
          </MenuSwitch>
          <MenuSwitch
            label="Order"
            onValueChange={(value) => {
              const choice = PROJECT_ORDER_CHOICES.find((entry) => entry.value === value);
              if (choice !== undefined) projectOrder.choose(choice.value, readMenuProjectOrder());
            }}
            value={projectOrder.order}
          >
            {PROJECT_ORDER_CHOICES.map((choice) => (
              <MenuRadioItem
                closeOnClick={false}
                data-zerops-account-order={choice.value}
                key={choice.value}
                value={choice.value}
                variant="segment"
              >
                {choice.label}
              </MenuRadioItem>
            ))}
          </MenuSwitch>
        </>
      )}

      {choices.length === 0 && invitations.length === 0 ? null : (
        <>
          <MenuSeparator />
          <MenuRadioGroup
            onValueChange={(value) => {
              onSelectOrganization(value as string);
            }}
            value={activeOrganization?.membershipId ?? ""}
          >
            <MenuGroupLabel>Organization</MenuGroupLabel>
            {/* The one the list shows wears a check, as the prototype drew it:
                a grey fill alone read as the pointer resting there. */}
            {choices.map((organization) => (
              <MenuRadioItem
                closeOnClick
                key={organization.membershipId}
                value={organization.membershipId}
                variant="check"
              >
                {organization.name}
              </MenuRadioItem>
            ))}
            {invitations.map((invitation) => (
              <InvitationRow invitation={invitation} key={invitation.id} />
            ))}
          </MenuRadioGroup>
        </>
      )}

      <MenuSeparator />
      {/* A Chief is optional: offered here once, quietly, while the person may set one up and
          has none; once it exists it is the menu's top row instead. */}
      {chief === undefined ? null : (
        <MenuItem data-zerops-account-chief="" onClick={chief.onSetUp}>
          {chief.icon}
          <span className="min-w-0 flex-1 truncate">Set up Chief</span>
          <Text variant="note">One Mate for every project</Text>
        </MenuItem>
      )}
      {SIDEBAR_ACCOUNT_DESTINATIONS.filter(
        // Billing is its owners' and admins' alone: nobody else is offered the page.
        (entry) => entry.id !== "billing" || mayReadBilling(activeOrganization?.roleCode),
      ).map((entry) => (
        <MenuItem
          data-zerops-account-destination={entry.id}
          key={entry.id}
          onClick={() => {
            onGo(entry);
          }}
        >
          {destinationIcon(entry.id)}
          <span className="min-w-0 flex-1 truncate">{entry.label}</span>
          {destination === entry.id ? (
            <span className="text-2xs text-muted-foreground">Open</span>
          ) : null}
        </MenuItem>
      ))}
      {/* HQ is a place of its own (hq.zerops.io: billing, top-ups, tokens), so it opens beside Mate. */}
      <MenuItem
        data-zerops-account-hq=""
        render={<a href={zeropsHqOrigin()} rel="noreferrer" target="_blank" />}
      >
        <Building2Icon />
        <span className="min-w-0 flex-1 truncate">Zerops HQ</span>
        <ArrowUpRightIcon className="text-muted-foreground" />
      </MenuItem>

      <MenuSeparator />
      {/* Sign-out keeps the menu open so the busy and failed states show
            where the click landed; success unmounts the row with the session. */}
      <MenuItem
        closeOnClick={false}
        disabled={signingOut}
        onClick={onSignOut}
        variant={signOutError === null ? "default" : "destructive"}
      >
        <LogOutIcon />
        {signOutError === null ? "Sign out" : "Sign out failed. Try again"}
      </MenuItem>
    </>
  );
}

/**
 * The row wired to the session and the router.
 *
 * Renders nothing while nobody is signed in: the foot of a signed-out menu
 * has no account to name, and the door is the whole screen anyway.
 */
export function SidebarZeropsAccountRow({
  destinationIcon,
  chiefIcon,
  collapsed = false,
  unlisted = false,
}: {
  readonly destinationIcon: (id: SidebarAccountDestination["id"]) => ReactNode;
  /** *Set up Chief*'s icon, where the account menu offers it. */
  readonly chiefIcon: ReactNode;
  /** The rail's photo alone; the open menu, peeking over the rail too, keeps its whole row. */
  readonly collapsed?: boolean;
  /** No list beside it: an account's first run (`SidebarZeropsAccount`). */
  readonly unlisted?: boolean;
}) {
  // Optional on purpose: the foot renders in the shell, and a shell that
  // white-screens because no session is mounted is worse than one with no
  // account row. Signed out, there is no account to name either way.
  const session = useZeropsSessionOptional();
  const called = useViewerCalled();
  const calledPending = useViewerCalledPending();
  const navigate = useNavigate();
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();
  const destination = useLocation({
    select: (location) => sidebarAccountDestinationOf(location.pathname),
  });
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const chiefOffer = useChiefSetupEntry();
  const signedInUser = session?.status === "signed-in" ? session.user : null;
  const invitations = useMemo(
    () => (signedInUser ? zeropsInvitationsFromUser(signedInUser) : []),
    [signedInUser],
  );

  if (session === null || session.status !== "signed-in") return null;
  const { user, organizations, activeOrganization, selectOrganization, signOut } = session;

  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <SidebarZeropsAccount
      account={zeropsAccountDisplay(user, called)}
      activeOrganization={activeOrganization}
      namePending={calledPending}
      collapsed={!isMobile && collapsed}
      destination={destination}
      destinationIcon={destinationIcon}
      invitations={invitations}
      onGo={(entry) => {
        closeMobile();
        void navigate({ to: entry.to });
      }}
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
      onSignOut={() => {
        setSigningOut(true);
        setSignOutError(null);
        void signOut()
          .catch((cause: unknown) => {
            setSignOutError(zeropsErrorMessage(cause));
          })
          .finally(() => {
            setSigningOut(false);
          });
      }}
      organizations={organizations}
      unlisted={unlisted}
      signingOut={signingOut}
      signOutError={signOutError}
      chief={
        chiefOffer
          ? {
              icon: chiefIcon,
              onSetUp: () => {
                closeMobile();
                void navigate({ to: "/chief" });
              },
            }
          : undefined
      }
    />
  );
}

/**
 * The organization's balance at the end of the role line, where Zerops shows this account its
 * finances: quiet while all is well, amber while it runs low, red once it is out or Zerops is
 * about to stop a project for it — its words for a reader who does not see the colour. Shown
 * once known, never a placeholder: the foot paints nothing it takes back.
 */
interface AccountCreditFigure {
  readonly amount: string;
  readonly tone: BillingTone;
  /** How it stands, for a reader who does not see the colour; `null` while all is well. */
  readonly words: string | null;
}

const NO_BILLING = Atom.make<OrganizationBilling | null>(null);

/** The organization's balance where Zerops shows this account its finances; else `null`. */
function useAccountCredit(orgId: string | null): AccountCreditFigure | null {
  const billing = useAtomValue(orgId === null ? NO_BILLING : organizationBillingAtom(orgId));
  // A live fact of the menu's: it stands with the menu's fill, in the seat the line's end holds
  // for it, or fades into that seat alone when Zerops answers later (`loadFills`).
  const menuFilled = useLoadFilled("menu");
  if (!menuFilled || billing === null || billing.kind !== "known" || billing.total === null)
    return null;
  const standing =
    billing.tone === "out"
      ? billing.total < 0
        ? "credit below zero"
        : billing.total === 0
          ? "no credit left"
          : billing.soonest?.kind === "stopped"
            ? "a project was stopped for lack of credit"
            : "a project stops soon for lack of credit"
      : billing.tone === "low"
        ? "credit running low"
        : null;
  const words = billing.live ? standing : standing === null ? "not live" : `${standing}, not live`;
  return { amount: compactUsd(billing.total), tone: billing.tone, words };
}

/** The readout's ink by how the credit stands; it comes in, and changes tone, without a cut. */
const CREDIT_INK: Readonly<Record<BillingTone, string>> = {
  quiet:
    "flex flex-none items-center gap-1.5 text-body font-medium whitespace-nowrap tabular-nums motion-safe:transition-[opacity,color] motion-safe:duration-200 motion-safe:ease-out-strong motion-safe:starting:opacity-0 text-sidebar-foreground",
  low: "flex flex-none items-center gap-1.5 text-body font-medium whitespace-nowrap tabular-nums motion-safe:transition-[opacity,color] motion-safe:duration-200 motion-safe:ease-out-strong motion-safe:starting:opacity-0 text-status-attention-text",
  out: "flex flex-none items-center gap-1.5 text-body font-medium whitespace-nowrap tabular-nums motion-safe:transition-[opacity,color] motion-safe:duration-200 motion-safe:ease-out-strong motion-safe:starting:opacity-0 text-status-failed-text",
};

/**
 * The balance as the foot's one readout, on the row's centre line with its dots: Billing's own
 * mark, then the figure with its currency sign stepped back. Its colour is how it stands; the
 * button's name says it in words.
 */
function AccountCredit({ credit }: { readonly credit: AccountCreditFigure }) {
  const sign = credit.amount.indexOf("$") + 1;
  // A value, so quieter than the name; its mark and its currency sign step back so the digits are
  // what is read — unless credit needs the person, when the whole readout takes the tone.
  const step = credit.tone === "quiet" ? "text-sidebar-muted-foreground" : undefined;
  return (
    <span
      aria-hidden="true"
      className={CREDIT_INK[credit.tone]}
      data-zerops-surface="sidebar-account-credit"
      ref={fadeFillIn}
    >
      <WalletIcon className={cn("size-3.5 flex-none", step)} />
      <span>
        <span className={step}>{credit.amount.slice(0, sign)}</span>
        {credit.amount.slice(sign)}
      </span>
    </span>
  );
}

const WHOLE_USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** An amount at a glance: whole dollars from $100, cents below. */
function compactUsd(value: number): string {
  return Math.abs(value) >= 100 ? WHOLE_USD.format(value) : formatUsd(value);
}
