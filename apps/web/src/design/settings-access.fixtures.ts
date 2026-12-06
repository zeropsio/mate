import type { AccessOperationRow } from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import type { AccessView } from "~/components/settingsNext/access/AccessView";

import { minutesAgo } from "./time.fixtures";

type Props = ComponentProps<typeof AccessView>;
type Facts = Props["facts"];
type Member = Facts["people"]["members"]["list"][number];
type ProjectGrants = NonNullable<Facts["people"]["grants"][string]["grants"]>;

const noWrite = async () => {};

function member(
  id: string,
  fullName: string,
  roleCode = "NO_ACCESS",
  canCreateProjects = true,
): Member {
  return { id, roleCode, canCreateProjects, status: "ACTIVE", user: { id, fullName } };
}

const organizationMembers = [
  member("ada", "Ada Lind", "OWNER"),
  member("kai", "Kai Vale", "OWNER"),
  member("eli", "Eli Moss", "ADMIN"),
  member("jo", "Jo Lake", "ADMIN"),
  member("jules", "Jules Pike", "ADMIN"),
  member("kim", "Kim Park", "ADMIN"),
  member("leo", "Leo Hale", "ADMIN"),
  member("mia", "Mia Moor", "ADMIN"),
  member("noa", "Noa West", "ADMIN"),
  member("oli", "Oli Voss", "ADMIN"),
  member("pia", "Pia Hill", "ADMIN"),
  member("ren", "Ren Reed", "ADMIN"),
  member("sam", "Sam Wood", "ADMIN"),
  member("theo", "Theo Vale", "ADMIN"),
  { ...member("ulvi", "Ulvi Grey", "ADMIN"), status: "PENDING" },
  member("bo", "Bo Hale", "BASIC_USER"),
  member("horejsi-prsi", "horejsi-prsi"),
  member("cyril", "Cyril Stone"),
];

const places = [
  { projectId: "production", kind: "production" },
  { projectId: "amos", kind: "mate", name: "Amos" },
] as const;
const production: ProjectGrants = [{ clientUserId: "horejsi-prsi", roleCode: "READ_ONLY" }];
const amos: ProjectGrants = [{ clientUserId: "horejsi-prsi", roleCode: "ADMIN" }];
const noOffers = { may: { addMember: false }, members: {} };
const offers = {
  may: { addMember: true },
  members: {
    "horejsi-prsi": { changeGrant: true, addMember: false },
    cyril: { changeGrant: false, addMember: true },
  },
};

export const owner: Props = {
  organization: "Orchard",
  gitStages: [],
  onMerging: noWrite,
  grantActions: { saving: new Set(), troubles: {}, changeGrant: noWrite, addAccess: noWrite },
  requestActions: { busy: new Set(), troubles: {}, grant: noWrite, decline: noWrite },
  facts: {
    appId: "wizzard",
    availability: "known",
    people: {
      members: { known: true, status: "ready", refused: false, list: organizationMembers },
      grants: {
        production: { grants: production, status: "ready" },
        amos: { grants: amos, status: "ready" },
      },
      projects: places,
      owners: { amos: "bo" },
      pictures: {},
      viewerUserId: "ada",
      viewer: { membershipId: "ada", roleCode: "OWNER" },
    },
    access: {
      projects: {
        production: { state: "known", ...offers },
        amos: { state: "known", ...offers },
      },
      stages: {},
    },
    requests: { state: "known", requests: [] },
    changes: [],
    merging: { people: null, editable: true },
  },
};

export const developer: Props = {
  ...owner,
  facts: {
    ...owner.facts,
    people: {
      ...owner.facts.people,
      viewerUserId: "horejsi-prsi",
      viewer: { membershipId: "horejsi-prsi", roleCode: "NO_ACCESS" },
    },
    access: {
      ...owner.facts.access,
      projects: {
        production: { state: "known", ...noOffers },
        amos: { state: "known", ...noOffers },
      },
    },
    merging: { people: null, editable: false },
  },
};

const harborGrantees = [
  ["kofi", "Kofi Mensah"],
  ["lea", "Lea Moreau"],
  ["marek", "Marek Blaha"],
  ["nina", "Nina Rossi"],
  ["oskar", "Oskar Berg"],
  ["pavla", "Pavla Cerna"],
  ["quinn", "Quinn Murphy"],
  ["radek", "Radek Benes"],
  ["stella", "Stella Li"],
  ["tara", "Tara Hill"],
  ["uri", "Uri Klein"],
  ["val", "Val Silva"],
  ["wes", "Wes Bello"],
  ["xia", "Xia Yuan"],
  ["yuri", "Yuri Volk"],
  ["zara", "Zara Khan"],
  ["ruben", "Ruben Sato"],
  ["sacha", "Sacha King"],
  ["tai", "Tai Shaw"],
  ["uma", "Uma Dias"],
  ["vera", "Vera Tran"],
  ["wendy", "Wendy James"],
  ["xena", "Xena Allen"],
  ["zoya", "Zoya Novak"],
] as const;

const quinn = {
  id: "request-quinn",
  userId: "quinn",
  projectId: "production",
  askedAt: minutesAgo(120),
  may: { grant: true, decline: true },
};
const sara = { ...quinn, id: "request-sara", userId: "sara", askedAt: minutesAgo(1440) };

export const harbor: Props = {
  ...owner,
  organization: "Acme",
  facts: {
    ...owner.facts,
    appId: "harbor",
    requests: { state: "known", requests: [quinn, sara] },
    people: {
      ...owner.facts.people,
      projects: [
        { projectId: "production", kind: "production" },
        { projectId: "stage", kind: "stage", name: "Stage" },
        { projectId: "finch", kind: "mate", name: "Finch" },
      ],
      members: {
        known: true,
        status: "ready",
        refused: false,
        list: [
          member("rosa", "Rosa Stone", "OWNER"),
          ...organizationMembers.filter(({ roleCode }) => roleCode === "ADMIN").slice(0, 7),
          ...harborGrantees.map(([id, name]) =>
            id === "pavla" ? { ...member(id, name), status: "PENDING" } : member(id, name),
          ),
          member("sara", "Sara Lindqvist"),
        ],
      },
      viewer: { membershipId: "rosa", roleCode: "OWNER" },
      viewerUserId: "rosa",
      owners: { finch: "rosa" },
      grants: {
        production: {
          status: "ready",
          grants: [
            { clientUserId: "kofi", roleCode: "READ_ONLY" },
            { clientUserId: "nina", roleCode: "READ_ONLY" },
          ],
        },
        stage: {
          status: "ready",
          grants: harborGrantees.map(([id], index) => ({
            clientUserId: id,
            roleCode: index < 8 && id !== "marek" && id !== "pavla" ? "ADMIN" : "READ_ONLY",
          })),
        },
        finch: {
          status: "ready",
          grants: ["kofi", "lea", "nina", "oskar", "radek"].map((clientUserId) => ({
            clientUserId,
            roleCode: "ADMIN",
          })),
        },
      },
    },
    access: {
      ...owner.facts.access,
      projects: {
        production: {
          state: "known",
          ...offers,
          members: {
            sara: { changeGrant: false, addMember: true },
            kofi: { changeGrant: true, addMember: false },
            nina: { changeGrant: true, addMember: false },
          },
        },
        stage: {
          state: "known",
          ...offers,
          members: Object.fromEntries([
            ...harborGrantees.map(([id]) => [id, { changeGrant: true, addMember: false }] as const),
            ["sara", { changeGrant: false, addMember: true }],
          ]),
        },
      },
    },
    merging: { people: [], editable: true },
  },
};

export const waiting: AccessOperationRow = {
  id: "grant-production",
  kind: "readAccess",
  projectIds: ["production"],
  userId: "quinn",
  state: "waiting",
  phase: "Giving the read access they asked for",
  failure: "HQ needs your Zerops account again.",
  press: "Continue",
  continueBy: "rosa",
  mine: true,
};

export const otherProject: AccessOperationRow = {
  ...waiting,
  id: "another-project",
  projectIds: ["another-place"],
};

export const recovery: Props = {
  ...harbor,
  onContinue: noWrite,
  onDelete: noWrite,
  facts: { ...harbor.facts, changes: [waiting, otherProject] },
};

export const repositoryAccess: Props = {
  ...owner,
  gitStages: [{ id: "git-stage", label: "Git Stage" }],
  facts: {
    ...owner.facts,
    access: {
      ...owner.facts.access,
      stages: {
        "git-stage": {
          state: "known",
          repositories: [{ repo: "orchard", access: "listed", readers: ["ada-git", "bo-git"] }],
        },
      },
    },
  },
};
