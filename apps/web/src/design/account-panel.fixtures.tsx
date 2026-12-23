import type { ComponentProps } from "react";

import type { AccountPanelProps } from "~/components/zerops/AccountPanel";
import { AccountPanel } from "~/components/zerops/AccountPanel";
import type { CapsuleChief, CapsulePerson } from "~/components/zerops/SidebarCapsule";
import { AccountCapsule } from "~/components/zerops/SidebarZeropsAccount";

import { ORGANIZATION_PAGES, YOUR_PAGES } from "./settings-bar.fixtures";

const nothing = () => {};

const NORTHWIND = { id: "o1", membershipId: "m1", name: "Northwind", roleCode: "OWNER" };
const ATELIER = { id: "o2", membershipId: "m2", name: "Atelier Fox", roleCode: "ADMIN" };
const SANDBOX = { id: "o3", membershipId: "m3", name: "Nina's sandbox", roleCode: "OWNER" };

export const NINA: CapsulePerson = { name: "Nina Hart", picture: null, organization: "Northwind" };

export const CHIEF: CapsuleChief = {
  name: "Nina's Chief Mate",
  works: false,
  dot: "unread",
  setup: null,
  current: false,
  onOpen: nothing,
};

/** An owner of one organization among three, with a Chief, nothing wrong. */
export const PANEL: Omit<AccountPanelProps, "capsule"> = {
  name: "Nina Hart",
  email: "nina@northwind.example",
  organization: NORTHWIND,
  organizationLine: "Northwind · Owner",
  organizations: [NORTHWIND, ATELIER, SANDBOX],
  invitations: [],
  onSelectOrganization: nothing,
  pages: { organization: ORGANIZATION_PAGES, you: YOUR_PAGES },
  current: null,
  facts: {
    people: 7,
    credit: { amount: "$1,284", tone: "quiet", live: true, words: null },
    rings: true,
    signIns: 2,
  },
  invites: true,
  appearance: "system",
  onAppearance: nothing,
  signOut: { busy: false, failed: false, onPress: nothing },
  places: {
    hq: "https://hq.example.test",
    platform: "https://platform.example.test",
    box: "https://box.example.test",
  },
  onLeave: nothing,
  menu: { shortcut: "⌘B", onToggle: nothing },
};

export interface AccountFixtureProps {
  readonly chief?: CapsuleChief | null;
  readonly person?: CapsulePerson;
  readonly panel?: Partial<Omit<AccountPanelProps, "capsule">>;
  readonly upright?: ComponentProps<typeof AccountCapsule>["upright"];
}

/** The capsule with its panel behind it, as the menu's head holds them. */
export function AccountFixture({
  chief = CHIEF,
  person = NINA,
  panel,
  upright = false,
}: AccountFixtureProps) {
  return (
    <span className="flex">
      <AccountCapsule chief={chief} person={person} upright={upright}>
        {({ capsule, close }) => (
          <AccountPanel {...PANEL} capsule={capsule} onLeave={close} upright={upright} {...panel} />
        )}
      </AccountCapsule>
    </span>
  );
}
