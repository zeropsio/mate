/**
 * A project's access facts as its reads answer them: the organization's members with their roles,
 * each place's grants, HQ's offers, open read requests and the access changes HQ runs. For the
 * cases of `projectAccess` and the Access tab's design flow.
 */
import type { AccessOperationRow } from "../../accessOperations.ts";
import { projectAccessOf, type ProjectAccessFacts } from "../projectAccess.ts";

type Member = ProjectAccessFacts["people"]["members"]["list"][number];
type ProjectGrants = NonNullable<ProjectAccessFacts["people"]["grants"][string]["grants"]>;

function member(id: string, fullName: string, roleCode = "NO_ACCESS"): Member {
  return { id, roleCode, canCreateProjects: true, status: "ACTIVE", user: { id, fullName } };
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

/** An Owner of a project with Production and one Mate; one person is given both. */
export const owner: ProjectAccessFacts = {
  appId: "wizzard",
  availability: "known",
  editAccess: true,
  people: {
    members: { known: true, status: "ready", refused: false, list: organizationMembers },
    grants: {
      production: { grants: production, status: "ready" },
      amos: { grants: amos, status: "ready" },
    },
    projects: [
      { projectId: "production", kind: "production", mate: false },
      { projectId: "amos", kind: "mate", mate: true, name: "Amos" },
    ],
    owners: { amos: "bo" },
    pictures: {},
    viewerUserId: "ada",
    viewer: { membershipId: "ada", roleCode: "OWNER" },
  },
  offers: {
    production: { state: "known", ...offers },
    amos: { state: "known", ...offers },
  },
  requests: { state: "known", requests: [] },
  changes: [],
  merging: { people: ["bo", "eli"], editable: true },
};

/** The same project read by the person given it: HQ offers them nothing to change. */
export const developer: ProjectAccessFacts = {
  ...owner,
  editAccess: false,
  people: {
    ...owner.people,
    viewerUserId: "horejsi-prsi",
    viewer: { membershipId: "horejsi-prsi", roleCode: "NO_ACCESS" },
  },
  offers: {
    production: { state: "known", ...noOffers },
    amos: { state: "known", ...noOffers },
  },
  merging: { people: null, editable: false },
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
  askedAt: "2026-12-09T08:00:00.000Z",
  may: { grant: true, decline: true },
};
const sara = {
  ...quinn,
  id: "request-sara",
  userId: "sara",
  askedAt: "2026-12-08T10:00:00.000Z",
};

/**
 * An Owner of a project with Production, a Stage and a Mate: 24 people given the Stage, some of
 * them Production and the Mate too, and two read requests waiting.
 */
export const harbor: ProjectAccessFacts = {
  ...owner,
  appId: "harbor",
  requests: { state: "known", requests: [quinn, sara] },
  people: {
    ...owner.people,
    projects: [
      { projectId: "production", kind: "production", mate: false },
      { projectId: "stage", kind: "stage", mate: false, name: "Stage" },
      { projectId: "finch", kind: "mate", mate: true, name: "Finch" },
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
  offers: {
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
  merging: { people: [], editable: true },
};

/** HQ waits on the reader to finish giving Quinn the read access asked for. */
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

/** An access change HQ runs on another project. */
export const otherProject: AccessOperationRow = {
  ...waiting,
  id: "another-project",
  projectIds: ["another-place"],
};

const EVERY_PRESS = { grants: true, requests: true, merging: true, invite: true };
const NO_PRESS = { grants: false, requests: false, merging: false, invite: false };

/** The Access tab's answers over these facts: an Owner's with every press, a reader's with none. */
export const accessAnswers = {
  owner: projectAccessOf(owner, EVERY_PRESS),
  developer: projectAccessOf(developer, NO_PRESS),
  harbor: projectAccessOf(harbor, EVERY_PRESS),
  reading: projectAccessOf({ ...harbor, requests: { state: "reading" } }, EVERY_PRESS),
  partial: projectAccessOf(
    {
      ...developer,
      people: {
        ...developer.people,
        grants: { ...developer.people.grants, production: { grants: undefined, status: "failed" } },
      },
    },
    NO_PRESS,
  ),
  unreadable: projectAccessOf(
    {
      ...developer,
      people: {
        ...developer.people,
        members: { known: false, status: "failed", refused: true, list: [] },
      },
    },
    NO_PRESS,
  ),
  empty: projectAccessOf(
    {
      ...owner,
      people: {
        ...owner.people,
        grants: {
          production: { grants: [], status: "ready" },
          amos: { grants: [], status: "ready" },
        },
      },
    },
    EVERY_PRESS,
  ),
  recovery: projectAccessOf({ ...harbor, changes: [waiting, otherProject] }, EVERY_PRESS),
};
