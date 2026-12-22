import type { TeamInvitePageView } from "~/components/settings/TeamInvitePage";

import type states from "./team-invite.states";
import { adminMembership, guestMembership } from "./team.fixtures";

type InviteProps = Parameters<typeof TeamInvitePageView>[0];
type Form = Extract<InviteProps["state"], { kind: "form" }>["form"];

const snap = {
  key: "g-snap",
  name: "Snap",
  projectIds: ["snap-prod", "snap-stage", "snap-spruce"],
};
const form = {
  organizationName: "Acme",
  viewerRole: "OWNER",
  projects: [
    { key: "g-brook", name: "Brook", projectIds: ["brook-prod", "brook-stage"] },
    { key: "legacy", name: "legacy-api", projectIds: ["legacy"] },
    { key: "g-shop", name: "Shop", projectIds: ["shop-prod"] },
    snap,
  ],
  actions: {
    confirm: async () => "confirmed" as const,
    send: async () => {
      throw new Error("Zerops didn't take the invitation.");
    },
  },
  onSent: () => {},
} satisfies Form;
const preselected = { ...form, from: snap.key };
const withAddress = { ...preselected, initialEmail: "marie.cerna@example.com" };

export const teamInviteFixtures = {
  invite: { state: { kind: "form", form } },
  "invite-from": { state: { kind: "form", form: preselected } },
  "invite-details": {
    state: { kind: "form", form: { ...withAddress, initialMembership: guestMembership } },
  },
  "invite-developer": { state: { kind: "form", form: withAddress } },
  "invite-as-admin": { state: { kind: "form", form: { ...form, viewerRole: "ADMIN" } } },
  "invite-refused": { state: { kind: "refused" } },
  "invite-reading": {
    state: {
      kind: "form",
      form: { ...form, organizationName: "this organization", viewerRole: undefined, projects: [] },
    },
  },
  "invite-no-projects": { state: { kind: "form", form: { ...form, projects: [] } } },
  "invite-only-project": { state: { kind: "form", form: { ...form, projects: [snap] } } },
  "invite-embedded": { state: { kind: "form", form: preselected }, embedded: true },
  "invite-org-wide": {
    state: { kind: "form", form: { ...form, initialMembership: adminMembership } },
  },
} satisfies Record<(typeof states.states)[number]["id"], InviteProps>;
