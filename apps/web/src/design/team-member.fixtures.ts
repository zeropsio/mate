import type { TeamMemberPageView } from "~/components/settings/TeamMemberPage";
import type { TeamPerson } from "~/components/settings/teamSettings.logic";

import type states from "./team-member.states";
import {
  ada,
  adminRoles,
  eva,
  failedChange,
  failedTeam,
  iva,
  jan,
  pavel,
  lucie,
  nova,
  petra,
  refusedTeam,
  runningChange,
  tomas,
  waitingChange,
} from "./team.fixtures";

type MemberProps = Parameters<typeof TeamMemberPageView>[0];
type Detail = Extract<MemberProps["state"], { kind: "member" }>["detail"];
type TakeOver = NonNullable<Detail["takeOver"]>;

/** The person with their full access read, so the page offers to take them off the team. */
const removable = <P extends TeamPerson>(person: P) =>
  person.change === null || person.userId === undefined
    ? person
    : {
        ...person,
        change: {
          ...person.change,
          removal: {
            kind: "remove" as const,
            userId: person.userId,
            membership: person.change.clientUserId,
            status: person.pending ? ("WAITING_AUTHORIZATION" as const) : ("ACTIVE" as const),
            from: person.membership,
            seen: [],
          },
        },
      };

const member = {
  person: removable(jan),
  organizationName: "Acme",
  viewerRole: "OWNER",
  grants: { "snap-prod": "ADMIN", "brook-prod": "READ_ONLY", "snap-spruce": "OWNER" },
  projects: [
    { ownerUserId: null, projectId: "brook-prod", label: "Brook · production" },
    { ownerUserId: null, projectId: "brook-stage", label: "Brook · stage" },
    { ownerUserId: null, projectId: "shop-prod", label: "Shop · production" },
    { ownerUserId: jan.userId, projectId: "snap-spruce", label: "Snap · Spruce" },
    { ownerUserId: null, projectId: "snap-prod", label: "Snap · production" },
    { ownerUserId: null, projectId: "snap-stage", label: "Snap · stage" },
    { ownerUserId: null, projectId: "legacy", label: "legacy-api" },
  ],
  actions: {
    updateMembership: async () => {},
    saveAccess: async () => {},
    remove: async () => {},
    continueChange: async () => {},
    deleteChange: async () => {},
  },
  initialPickerOpen: false,
} satisfies Detail;

const emptyTakeOver = {
  member: jan.userId,
  memberName: jan.name,
  people: [
    { userId: ada.userId, name: ada.name },
    { userId: jan.userId, name: jan.name },
    { userId: pavel.userId, name: pavel.name },
    { userId: petra.userId, name: petra.name },
    { userId: eva.userId, name: eva.name },
    { userId: tomas.userId, name: tomas.name },
    { userId: lucie.userId, name: lucie.name },
  ],
  onAgain: () => {},
  onReplace: () => {},
  read: {
    list: { state: "known", stale: false, list: { items: [], otherTokens: 0 } },
    action: { kind: "idle" },
    replacing: {},
  },
} satisfies TakeOver;

const takeOver = {
  ...emptyTakeOver,
  read: {
    ...emptyTakeOver.read,
    list: {
      state: "known",
      stale: false,
      list: {
        items: [
          {
            tokenId: "key-spruce",
            kind: "mate-key",
            projectId: "snap-spruce",
            label: "Spruce",
            ownerUserId: jan.userId,
            inUse: true,
          },
          {
            tokenId: "key-stage",
            kind: "deploy-token",
            projectId: "snap-stage",
            label: "Snap · stage",
            inUse: false,
          },
          {
            tokenId: "key-shop",
            kind: "deploy-token",
            projectId: "shop-prod",
            label: "Shop · production",
            inUse: true,
          },
          {
            tokenId: "key-brook",
            kind: "mate-key",
            projectId: "brook-prod",
            label: "Brook",
            ownerUserId: ada.userId,
            inUse: true,
          },
        ],
        otherTokens: 1,
      },
    },
  },
} satisfies TakeOver;

const detail = { ...member, takeOver: emptyTakeOver };

/** The page after HQ refused a press on one of the tokens. */
const refusedTakeOver = (words: string) =>
  ({
    state: {
      kind: "member",
      detail: {
        ...detail,
        takeOver: {
          ...takeOver,
          read: {
            ...takeOver.read,
            action: { kind: "failed", words },
          },
        },
      },
    },
  }) satisfies MemberProps;
const admin = {
  ...member,
  person: removable(pavel),
  grants: { "shop-prod": "READ_ONLY" },
};

const invitedDetail = {
  ...member,
  person: removable(iva),
  grants: { "snap-prod": "READ_ONLY" },
};

export const teamMemberFixtures = {
  member: { state: { kind: "member", detail } },
  "member-admin": {
    state: {
      kind: "member",
      detail: {
        ...admin,
        takeOver: { ...emptyTakeOver, member: pavel.userId, memberName: pavel.name },
      },
    },
  },
  "member-invited": { state: { kind: "member", detail: invitedDetail } },
  "member-me": { state: { kind: "member", detail: { ...member, person: ada } } },
  "member-as-admin": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        viewerRole: "ADMIN",
        person: { ...jan, change: { ...jan.change, roles: adminRoles } },
      },
    },
  },
  "member-advanced": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        person: {
          ...jan,
          membership: { ...jan.membership, canViewFinances: true },
          change: { ...jan.change, current: null },
        },
      },
    },
  },
  "member-picker": { state: { kind: "member", detail: { ...detail, initialPickerOpen: true } } },
  "member-grants-failed": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        grants: null,
        grantsUnread: "Couldn't read their project access from Zerops.",
        onGrantsAgain: () => {},
      },
    },
  },
  "member-op-running": {
    state: { kind: "member", detail: { ...detail, operations: [runningChange] } },
  },
  "member-op-waiting": {
    state: {
      kind: "member",
      detail: { ...detail, operations: [{ ...waitingChange, userId: jan.userId }] },
    },
  },
  "member-op-failed": {
    state: {
      kind: "member",
      detail: { ...detail, operations: [{ ...failedChange, userId: jan.userId }] },
    },
  },
  "member-reading": { state: { kind: "reading" } },
  "member-team-failed": { state: failedTeam },
  "member-team-refused": { state: refusedTeam },
  "member-missing": { state: { kind: "missing" } },
  "member-read-only": {
    state: {
      kind: "member",
      detail: { ...member, person: { ...jan, change: null }, viewerRole: "NO_ACCESS" },
    },
  },
  "member-admin-read-only": {
    state: {
      kind: "member",
      detail: { ...admin, person: { ...lucie, change: null }, viewerRole: "ADMIN" },
    },
  },
  "member-admin-self": {
    state: {
      kind: "member",
      detail: {
        ...admin,
        person: { ...pavel, you: true, change: null },
        viewerRole: "ADMIN",
      },
    },
  },
  "member-owner": {
    state: {
      kind: "member",
      detail: {
        ...member,
        person: petra,
        grants: {},
        takeOver: { ...emptyTakeOver, member: petra.userId, memberName: petra.name },
      },
    },
  },
  "member-guest": {
    state: {
      kind: "member",
      detail: {
        ...member,
        person: eva,
        grants: { "snap-prod": "READ_ONLY", "brook-prod": "READ_ONLY", "shop-prod": "ADMIN" },
        takeOver: { ...emptyTakeOver, member: eva.userId, memberName: eva.name },
      },
    },
  },
  "member-wide-role": {
    state: {
      kind: "member",
      detail: {
        ...member,
        person: tomas,
        grants: { legacy: "NO_ACCESS" },
        takeOver: { ...emptyTakeOver, member: tomas.userId, memberName: tomas.name },
      },
    },
  },
  "member-address-only": {
    state: { kind: "member", detail: { ...invitedDetail, person: nova, grants: {} } },
  },
  "member-unnamed": {
    state: {
      kind: "member",
      detail: { ...invitedDetail, person: { ...nova, userId: undefined }, grants: {} },
    },
  },
  "member-grants-reading": { state: { kind: "member", detail: { ...detail, grants: null } } },
  "member-grants-refused": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        grants: null,
        grantsUnread: "Zerops didn't let you read their project access.",
      },
    },
  },
  "member-op-other": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        operations: [
          {
            ...waitingChange,
            userId: jan.userId,
            continueBy: pavel.userId,
            mine: false,
            endable: true,
          },
        ],
      },
    },
  },
  "member-take-over": { state: { kind: "member", detail: { ...detail, takeOver } } },
  "member-take-over-reading": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        takeOver: {
          ...emptyTakeOver,
          read: { ...emptyTakeOver.read, list: { state: "reading" } },
        },
      },
    },
  },
  "member-take-over-withheld": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        takeOver: {
          ...emptyTakeOver,
          read: { ...emptyTakeOver.read, list: { state: "withheld" } },
        },
      },
    },
  },
  "member-take-over-read-failed": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        takeOver: {
          ...emptyTakeOver,
          read: {
            ...emptyTakeOver.read,
            list: {
              state: "failed",
              words: "Zerops refused: Could not list their integration tokens.",
            },
          },
        },
      },
    },
  },
  "member-take-over-working": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        takeOver: {
          ...takeOver,
          read: {
            ...takeOver.read,
            action: { kind: "working", verb: "replace" },
          },
        },
      },
    },
  },
  "member-take-over-replacing": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        takeOver: {
          ...takeOver,
          read: {
            ...takeOver.read,
            action: { kind: "done", verb: "replace" },
            replacing: { "key-spruce": "mate_handover" },
          },
        },
      },
    },
  },
  "member-take-over-unconfirmed": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        takeOver: {
          ...takeOver,
          read: {
            ...takeOver.read,
            action: {
              kind: "unresolved",
              words:
                "This token may have been replaced. The list shows what is left once it is read again.",
            },
          },
        },
      },
    },
  },
  "member-take-over-write-failed": {
    state: {
      kind: "member",
      detail: {
        ...detail,
        takeOver: {
          ...takeOver,
          read: {
            ...takeOver.read,
            action: { kind: "failed", words: "Zerops refused: Could not delete this token." },
          },
        },
      },
    },
  },
  "member-take-over-awaits-mate": refusedTakeOver(
    "A new Mate has yet to connect with this key. Try again once it has, or in an hour if it hasn't.",
  ),
  "member-take-over-gone": refusedTakeOver("Mate no longer uses this token."),
} satisfies Record<(typeof states.states)[number]["id"], MemberProps>;
