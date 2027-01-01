/**
 * The person and the organization the menu shows, as its capsule, the capsule's panel, the credit
 * line and the bar over every page behind them read them: one answer each, so no two of them count
 * or name the same thing apart.
 */
import { useAtomValue } from "@effect/atom-react";
import { organizationBillingAtom, type OrganizationBilling } from "@t3tools/client-runtime/data";
import { matesWaitingForSignIn } from "@t3tools/client-runtime/data/projections/mate";
import {
  zeropsAccountDisplay,
  zeropsInvitationsFromUser,
  zeropsRoleWords,
  type ZeropsOrganization,
  type ZeropsOrganizationInvitation,
} from "@t3tools/client-runtime/zerops";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { chiefMenuName } from "@t3tools/client-runtime/zerops/chief";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { shortcutLabelForCommand } from "~/keybindings";
import { useLoadFilled } from "~/lib/loadFills";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { hqPeopleAtom } from "~/state/zerops";

import { useProjection } from "./accountData";
import { useHqAssistants } from "./assistants";
import { useBellOn } from "./bellSettings";
import { hqCreditUrl } from "./hqCredit";
import { creditEndsLine, menuCredit, type MenuCredit } from "./menuAccount.logic";
import { useZeropsSessionOptional } from "./sessionContext";
import { useCreditOffers } from "./usePlatformCapabilities";
import { useViewerCalled } from "./useZeropsMateOwners";

/** Who is looking, and where. */
export interface MenuPerson {
  readonly name: string;
  readonly email: string | null;
  readonly picture: string | null;
  /** Their Chief's name in the menu: "Nina's Chief Mate". */
  readonly chiefName: string;
  /** The organization the menu shows; none until one is known. */
  readonly organization: string | null;
  readonly organizationPicture: string | null;
  /** Whether they are in an organization at all, and whether they run it. */
  readonly withOrganization: boolean;
  readonly administers: boolean;
  /** Their role is known, and it only reads what owners and admins change. */
  readonly onlyReads: boolean;
  /** HQ says their connected apps: the page for them is offered. */
  readonly connectsApps?: boolean;
}

/** The person signed in; null while nobody is: a signed-out shell has nobody to name. */
export function useMenuPerson(): MenuPerson | null {
  const session = useZeropsSessionOptional();
  const called = useViewerCalled();
  const connectsApps = useHqAssistants() !== null;
  if (session?.status !== "signed-in" || session.user === null) return null;
  const { activeOrganization, user } = session;
  const account = zeropsAccountDisplay(user, called);
  const organization = activeOrganization?.name.trim() ?? "";
  const administers = mayReadBilling(activeOrganization?.roleCode);
  return {
    name: account.fullName ?? account.name,
    email: user.email ?? null,
    picture: account.avatarUrl,
    chiefName: chiefMenuName(user),
    organization: organization === "" ? null : organization,
    organizationPicture: activeOrganization?.picture ?? null,
    withOrganization: activeOrganization !== null,
    administers,
    onlyReads: activeOrganization?.roleCode !== undefined && !administers,
    connectsApps,
  };
}

const NO_BILLING = Atom.make<OrganizationBilling | null>(null);
const NO_SIGN_INS = Atom.make<ReturnType<typeof matesWaitingForSignIn.derive>>({});

/** The organization's money where Zerops shows it to this person, with the menu's fill, never before. */
function useMenuBilling(): OrganizationBilling | null {
  const organization = useZeropsSessionOptional()?.activeOrganization ?? null;
  const reads = organization !== null && mayReadBilling(organization.roleCode);
  const billing = useAtomValue(reads ? organizationBillingAtom(organization.id) : NO_BILLING);
  return useLoadFilled("menu") ? billing : null;
}

/** Credit that ends within hours or has, and where a top-up is made; null while there is time. */
export function useCreditEnds(): {
  readonly words: string;
  /** HQ's page, for who may top up. */
  readonly topUp: string | null;
} | null {
  const billing = useMenuBilling();
  const { addCredit } = useCreditOffers();
  const organizationId = useZeropsSessionOptional()?.activeOrganization?.id;
  const words = billing === null ? null : creditEndsLine(billing);
  if (words === null) return null;
  return {
    words,
    topUp: addCredit && organizationId !== undefined ? hqCreditUrl(organizationId) : null,
  };
}

/** The key that opens and closes the menu, as this platform writes it. */
export function useMenuShortcut(): string | undefined {
  return (
    shortcutLabelForCommand(useAtomValue(primaryServerKeybindingsAtom), "sidebar.toggle") ??
    undefined
  );
}

/** What stands at the end of the panel's rows, each once it is known. */
export interface MenuAccountFacts {
  /** The people in the organization. */
  readonly people: number | null;
  readonly credit: MenuCredit | null;
  /** Whether this device's notifications are on, as its switch in Settings says. */
  readonly rings: boolean;
  /** The person's Mates whose coding agent waits for their sign-in, as Coding agents lists them. */
  readonly signIns: number;
}

export interface MenuAccount {
  readonly organization: ZeropsOrganization | null;
  /** The person's role in it: "Owner"; none while it is not known. */
  readonly organizationRole: string | null;
  readonly organizations: ReadonlyArray<ZeropsOrganization>;
  /** Organizations that invited the person and wait for them to accept. */
  readonly invitations: ReadonlyArray<ZeropsOrganizationInvitation>;
  readonly facts: MenuAccountFacts;
  readonly selectOrganization: (membershipId: string) => Promise<void>;
  readonly signOut: () => Promise<void>;
}

/** What the capsule's panel holds, read only while it is open. */
export function useMenuAccount(): MenuAccount | null {
  const session = useZeropsSessionOptional();
  const user = session?.status === "signed-in" ? session.user : null;
  const organization = session?.activeOrganization ?? null;
  const people = useAtomValue(hqPeopleAtom);
  const billing = useMenuBilling();
  const rings = useBellOn();
  const signIns = useProjection(
    matesWaitingForSignIn,
    organization === null || user === null ? null : { orgId: organization.id, viewer: user.id },
    NO_SIGN_INS,
  );
  const invitations = useMemo(() => (user === null ? [] : zeropsInvitationsFromUser(user)), [user]);
  if (session === null || user === null) return null;
  return {
    organization,
    organizationRole: (organization && zeropsRoleWords(organization)) ?? null,
    organizations: session.organizations,
    invitations,
    facts: {
      people: people === null ? null : Object.keys(people).length,
      credit: billing === null ? null : menuCredit(billing),
      rings,
      signIns: Object.keys(signIns).length,
    },
    selectOrganization: session.selectOrganization,
    signOut: session.signOut,
  };
}
