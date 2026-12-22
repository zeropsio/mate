import type { TeamList } from "~/components/settings/TeamSettings";

import type states from "./team.states";

type TeamProps = Parameters<typeof TeamList>[0];
type TeamView = TeamProps["view"];
type TeamPerson = Extract<TeamView, { kind: "people" }>["people"][number];
type AccessOperationRow = NonNullable<TeamProps["operations"]>[number];

export const guestMembership = {
  roleCode: "NO_ACCESS",
  canCreateProjects: false,
  canViewFinances: false,
  canEditFinances: false,
} satisfies TeamPerson["membership"];
const developerMembership = { ...guestMembership, canCreateProjects: true };
export const adminMembership = { ...developerMembership, roleCode: "ADMIN" } as const;
const ownerMembership = {
  roleCode: "OWNER",
  canCreateProjects: true,
  canViewFinances: true,
  canEditFinances: true,
} as const;

const allRoles = ["owner", "admin", "developer", "guest"] as const;
export const adminRoles = ["developer", "guest"] as const;
const removal = { roles: allRoles, end: "remove" } as const;
const snap = { key: "g-snap", name: "Snap", groupId: "g-snap" };
const brook = { key: "g-brook", name: "Brook", groupId: "g-brook" };
const shop = { key: "g-shop", name: "Shop", groupId: "g-shop" };

export const ada = {
  key: "cu-me",
  userId: "me",
  name: "Ada Vale",
  email: "ada.vale@example.com",
  membership: ownerMembership,
  initials: "AV",
  avatarUrl: null,
  you: true,
  pending: false,
  role: "Owner",
  reach: { kind: "everything" },
  line: "Owner · everything",
  change: null,
} satisfies TeamPerson;

export const petra = {
  ...ada,
  key: "cu-petra",
  userId: "petra",
  name: "Petra Kralova",
  email: "petra.kralova@example.com",
  initials: "PK",
  you: false,
  change: { ...removal, clientUserId: "cu-petra", current: "owner" },
} satisfies TeamPerson;

export const pavel = {
  ...petra,
  key: "cu-pavel",
  userId: "pavel",
  name: "Pavel Novak",
  email: "pavel.novak@example.com",
  initials: "PN",
  membership: adminMembership,
  role: "Admin",
  line: "Admin · everything",
  change: { ...removal, clientUserId: "cu-pavel", current: "admin" },
} satisfies TeamPerson;

export const lucie = {
  ...pavel,
  key: "cu-lucie",
  userId: "lucie",
  name: "Lucie Horakova",
  email: "lucie.horakova@example.com",
  initials: "LH",
  change: { ...pavel.change, clientUserId: "cu-lucie" },
} satisfies TeamPerson;

export const jan = {
  key: "cu-jan",
  userId: "jan",
  name: "Jan Svoboda",
  email: "jan.svoboda@example.com",
  membership: developerMembership,
  initials: "JS",
  avatarUrl: null,
  you: false,
  pending: false,
  role: "Developer",
  reach: { kind: "projects", projects: [brook, snap], unnamed: 0 },
  line: "Developer · on Brook and Snap",
  change: { ...removal, clientUserId: "cu-jan", current: "developer" },
} satisfies TeamPerson;

export const eva = {
  ...jan,
  key: "cu-eva",
  userId: "eva",
  name: "Eva Dvorakova",
  email: "eva.dvorakova@example.com",
  initials: "ED",
  membership: guestMembership,
  role: "Guest",
  reach: { kind: "projects", projects: [brook, shop, snap], unnamed: 0 },
  line: "Guest · on 3 projects",
  change: { ...removal, clientUserId: "cu-eva", current: "guest" },
} satisfies TeamPerson;

export const tomas = {
  ...jan,
  key: "cu-tomas",
  userId: "tomas",
  name: "Tomas Benes",
  email: "tomas.benes@example.com",
  initials: "TB",
  membership: { ...developerMembership, roleCode: "BASIC_USER" },
  role: "Works on every project",
  reach: null,
  line: "Works on every project",
  change: { ...removal, clientUserId: "cu-tomas", current: null },
} satisfies TeamPerson;

export const iva = {
  ...eva,
  key: "cu-iva",
  userId: "iva",
  name: "Iva Mala",
  email: "iva.mala@example.com",
  initials: "IM",
  pending: true,
  reach: { kind: "projects", projects: [snap], unnamed: 0 },
  line: "Invited · waiting for them to join · Guest · on Snap",
  change: { ...eva.change, clientUserId: "cu-iva", end: "withdraw" },
} satisfies TeamPerson;

export const nova = {
  ...iva,
  key: "cu-nova",
  userId: "nova",
  name: "nova.storefront-operations@shops.example.com",
  email: "nova.storefront-operations@shops.example.com",
  initials: "NS",
  reach: null,
  line: "Invited · waiting for them to join · Guest",
  change: { ...iva.change, clientUserId: "cu-nova" },
} satisfies TeamPerson;

const newlyInvited = {
  ...nova,
  key: "cu-marie",
  userId: "marie",
  name: "Marie Cerna",
  email: "marie.cerna@example.com",
  initials: "MC",
  change: { ...nova.change, clientUserId: "cu-marie" },
} satisfies TeamPerson;

export const runningChange = {
  id: "op-jan",
  kind: "role",
  userId: "jan",
  state: "running",
  phase: "Changing their role",
  mine: false,
} satisfies AccessOperationRow;

export const waitingChange = {
  id: "op-pavel",
  kind: "projects",
  userId: "pavel",
  state: "waiting",
  phase: "Giving their project access",
  failure: "Your Zerops sign-in ran out before it finished.",
  details: null,
  continueBy: "me",
  press: "Continue",
  mine: true,
} satisfies AccessOperationRow;

export const failedChange = {
  id: "op-iva",
  kind: "resend",
  userId: "iva",
  state: "failed",
  phase: "Sending the invitation again",
  failure: "Their invitation changed in Platform after this started, so nothing was sent again.",
  details: null,
  mine: false,
} satisfies AccessOperationRow;

const lostInvitation = {
  id: "op-nova",
  kind: "resend",
  userId: "nova",
  state: "failed",
  phase: "Sending the invitation",
  failure: "Zerops refused: The invitation could not be sent.",
  details: `{
  "step": "invite",
  "code": "tooManyInvitations",
  "at": "2026-11-22T10:00:00.000Z",
  "origin": "zerops",
  "zerops": {
    "words": "The invitation could not be sent.",
    "status": null
  }
}`,
  invitationLost: true,
  mine: false,
} satisfies AccessOperationRow;

export const failedTeam = {
  kind: "unreadable",
  line: "Couldn’t read this organization’s members.",
  refused: false,
} satisfies TeamView;

export const refusedTeam = {
  kind: "unreadable",
  line: "Zerops doesn’t show you this organization’s members.",
  refused: true,
} satisfies TeamView;

const ownerTeam = {
  kind: "people",
  people: [ada, petra, pavel, lucie, eva, jan, tomas, iva, nova],
  count: "7 people · 2 invited",
  invite: allRoles,
} satisfies TeamView;

const teamPresses = {
  onSendAgain: () => {},
  onContinue: async () => {},
  onDelete: async () => {},
} satisfies Partial<TeamProps>;

export const teamFixtures = {
  default: { ...teamPresses, view: ownerTeam },
  admin: {
    ...teamPresses,
    view: {
      ...ownerTeam,
      invite: adminRoles,
      people: [
        { ...pavel, you: true, change: null },
        { ...ada, you: false },
        { ...petra, change: null },
        { ...lucie, change: null },
        { ...eva, change: { ...eva.change, roles: adminRoles } },
        { ...jan, change: { ...jan.change, roles: adminRoles } },
        { ...tomas, change: { ...tomas.change, roles: adminRoles } },
        { ...iva, change: { ...iva.change, roles: adminRoles } },
        { ...nova, change: { ...nova.change, roles: adminRoles } },
      ],
    },
  },
  ops: {
    ...teamPresses,
    operations: [runningChange, waitingChange, failedChange, lostInvitation],
    view: {
      ...ownerTeam,
      people: [ada, petra, pavel, lucie, eva, jan, tomas, iva],
      count: "7 people · 1 invited",
    },
  },
  "read-only": {
    ...teamPresses,
    view: {
      ...ownerTeam,
      invite: [],
      people: [
        { ...jan, you: true, change: null },
        { ...ada, you: false },
        { ...petra, change: null },
        { ...pavel, change: null },
        { ...lucie, change: null },
        { ...eva, change: null },
        { ...tomas, change: null },
        { ...iva, change: null },
        { ...nova, change: null },
      ],
    },
  },
  reading: { view: { kind: "reading" } },
  failed: { view: failedTeam },
  refused: { view: refusedTeam },
  solo: { ...teamPresses, view: { ...ownerTeam, people: [ada], count: "1 person" } },
  empty: { ...teamPresses, view: { ...ownerTeam, people: [], count: "0 people" } },
  partial: {
    ...teamPresses,
    view: {
      ...ownerTeam,
      people: [ada, { ...jan, reach: null, line: "Developer" }],
      count: "2 people",
    },
  },
  search: { ...teamPresses, view: ownerTeam, initialQuery: "svoboda" },
  "search-empty": { ...teamPresses, view: ownerTeam, initialQuery: "Taylor" },
  "resend-sending": {
    ...teamPresses,
    view: ownerTeam,
    presses: { [iva.key]: { state: "sending" } },
  },
  "resend-refused": {
    ...teamPresses,
    view: ownerTeam,
    presses: {
      [iva.key]: {
        state: "refused",
        trouble: "Zerops sends an invitation only once you confirm it's you.",
      },
    },
  },
  "resend-unnamed": {
    ...teamPresses,
    view: {
      ...ownerTeam,
      people: [ada, { ...nova, userId: undefined }],
      count: "1 person · 1 invited",
    },
  },
  invited: {
    ...teamPresses,
    view: {
      ...ownerTeam,
      people: [...ownerTeam.people, newlyInvited],
      count: "7 people · 3 invited",
    },
    sent: [newlyInvited.email],
  },
} satisfies Record<(typeof states.states)[number]["id"], TeamProps>;
