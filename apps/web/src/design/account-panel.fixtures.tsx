import type { ComponentProps } from "react";

import type { AccountPanelProps } from "~/components/zerops/AccountPanel";
import { AccountPanel } from "~/components/zerops/AccountPanel";
import type { LedMate } from "~/components/zerops/chief/ChiefLeads";
import type { CapsuleChief, CapsulePerson } from "~/components/zerops/SidebarCapsule";
import { AccountCapsule } from "~/components/zerops/SidebarZeropsAccount";

import { ORGANIZATION_PAGES, YOUR_PAGES } from "./settings-bar.fixtures";

const nothing = () => {};

const NORTHWIND = { id: "o1", membershipId: "m1", name: "Northwind", roleCode: "OWNER" };
const ATELIER = { id: "o2", membershipId: "m2", name: "Atelier Fox", roleCode: "ADMIN" };
const SANDBOX = { id: "o3", membershipId: "m3", name: "Nina's sandbox", roleCode: "OWNER" };

export const NINA: CapsulePerson = {
  name: "Nina Hart",
  picture: null,
  organization: "Northwind",
  organizationPicture: null,
};

/** A square picture of two colours, as an uploaded one: the second on the first. */
const picture = (ground: string, shape: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="${ground}"/><circle cx="20" cy="17" r="9" fill="none" stroke="${shape}" stroke-width="5"/></svg>`,
  )}`;

/** The person and two of their organizations with pictures, one of them pale; the third has none. */
export const PICTURED = {
  person: {
    ...NINA,
    picture: picture("#c98f6b", "#3b2a20"),
    organizationPicture: picture("#ffffff", "#37d67a"),
  },
  organization: { ...NORTHWIND, picture: picture("#ffffff", "#37d67a") },
  others: [{ ...ATELIER, picture: picture("#6c5ce7", "#ffffff") }, SANDBOX],
};

export const CHIEF: CapsuleChief = {
  name: "Nina's Chief Mate",
  works: false,
  dot: "unread",
  setup: null,
  current: false,
  onOpen: nothing,
};

/** No Chief yet: its half of the capsule offers it. */
export const CHIEF_OFFERED: CapsuleChief = { ...CHIEF, dot: null, setup: "offer" };

/** The person's own Mates, nine of them. */
export const LED: ReadonlyArray<LedMate> = [
  { projectId: "rhea", tint: "violet", shape: "gem" },
  { projectId: "milo", tint: "coral", shape: "pentagon" },
  { projectId: "iris", tint: "sky", shape: "pick" },
  { projectId: "bodhi", tint: "amber", shape: "hexagon" },
  { projectId: "juno", tint: "olive", shape: "clover" },
  { projectId: "odile", tint: "rose", shape: "flower" },
  { projectId: "fen", tint: "sand", shape: "seal" },
  { projectId: "wren", tint: "violet", shape: "squircle" },
  { projectId: "pim", tint: "sky", shape: "gem" },
];

/** An owner of one organization among three, with a Chief, nothing wrong. */
export const PANEL: Omit<AccountPanelProps, "capsule" | "switching" | "onSwitching"> = {
  name: "Nina Hart",
  email: "nina@northwind.example",
  organization: NORTHWIND,
  organizationRole: "Owner",
  waits: { o2: { count: 0, muted: false }, o3: { count: 0, muted: false } },
  mutes: { wished: {}, failure: null, onMute: nothing },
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
        {({ capsule, close, switching, onSwitching }) => (
          <AccountPanel
            {...PANEL}
            capsule={capsule}
            onLeave={close}
            onSwitching={onSwitching}
            switching={switching}
            upright={upright}
            {...panel}
          />
        )}
      </AccountCapsule>
    </span>
  );
}
