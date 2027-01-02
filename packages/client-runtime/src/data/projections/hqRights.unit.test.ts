import { hqOffer, type HqDecision } from "@t3tools/shared/hqOffers";
import type { HqProjectMay } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { seedHqNavigation, type SeededHq } from "../__fixtures__/hqNavigation.ts";
import { liveProjects, ORG } from "../__fixtures__/account.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { accountOf } from "../__fixtures__/operations.ts";
import { detailScopeOf } from "../demand.ts";
import { hqOrganizationFamily } from "../families/hqNavigation.ts";
import { pressRight, projectPress } from "../../zerops/hq/projectPress.ts";
import { hqOfferWords } from "../../zerops/hq/refusals.ts";
import { readsOfState } from "../store.ts";
import { appLinks } from "./hqArtifacts.ts";
import { hqNavigation } from "./hqNavigation.ts";
import { applicationRights, placementRights } from "./hqRights.ts";
import {
  organizationOffer,
  organizationOfferStates,
  organizationRight,
  projectOperator,
} from "./permissionFacts.ts";
import { newProjectOfOrganization } from "./project/newProject.ts";
import { offersOfProject } from "./project/projectOffers.ts";
import { mateOperator, pressOn } from "./projectPress.ts";

const yes = (...acts: ReadonlyArray<string>): HqProjectMay => acts.map((act) => ({ act }));
const no = (act: string, not: string, line?: string) => ({
  act,
  not,
  ...(line === undefined ? {} : { line }),
});

const zoeScope = detailScopeOf(ORG, { family: "project", listing: "project", ownerId: "zoe" });

/** Shop with Ada's Mate and a Stage, and Mia's Mate in no application. */
const reads = (
  may: {
    readonly org?: HqProjectMay;
    readonly app?: HqProjectMay;
    readonly ada?: HqProjectMay;
    readonly adaMate?: HqProjectMay;
    readonly stage?: HqProjectMay;
    readonly mia?: HqProjectMay;
  },
  role = "ADMIN",
) => {
  const said = (list: HqProjectMay | undefined) => (list === undefined ? {} : { may: list });
  const structure: NonNullable<SeededHq["structure"]> = {
    ...said(may.org),
    apps: [
      {
        id: "shop",
        name: "Shop",
        ...said(may.app),
        projects: [
          {
            projectId: "ada",
            name: "Ada",
            kind: "mate",
            ...said(may.ada),
            mate: { face: "", ...said(may.adaMate) },
          },
          { projectId: "stage", name: "Stage", kind: "stage", mate: null, ...said(may.stage) },
        ],
        environments: [
          {
            id: "stage",
            name: "Stage",
            tier: "stage",
            target: { kind: "zerops", projectId: "stage" },
            sources: [],
            services: [],
            inFlight: false,
            creationsFailed: [],
            order: 1,
            keyHeld: true,
            keyInvalid: false,
            jobs: [],
            birth: null,
            release: null,
          } as never,
        ],
      },
    ],
    ungrouped: [{ projectId: "mia", name: "Mia", mate: { face: "" }, ...said(may.mia) }],
  };
  const store = accountOf([
    ...membershipInputs(role, role === "ADMIN"),
    ...liveProjects(ORG, [{ id: "ada" }, { id: "stage" }, { id: "mia" }]),
    // A colleague's Mate Zerops keeps from this reader, so HQ places it nowhere.
    { kind: "access", scope: zoeScope, family: "project", id: "zoe", access: "denied" },
  ]);
  seedHqNavigation(store, ORG, { structure });
  return readsOfState(store.state());
};
const appKey = { orgId: ORG, appId: "shop" };
const drawn = (...input: Parameters<typeof reads>) => {
  const { structure } = hqNavigation.derive(reads(...input), ORG);
  const app = structure!.apps[0]!;
  return {
    app: app.can,
    may: app.may,
    ada: app.projects.find(({ projectId }) => projectId === "ada")?.can,
    stage: app.environments?.[0]?.can,
    mia: structure!.ungrouped[0]?.can,
  };
};

// witness: packages/client-runtime/src/data/families/hqNavigation.ts | HqProjectMay.pipe(Schema.catchDecoding(() => Effect.succeedSome([]))) → HqProjectMay
it("PJ-RIGHT-WIRE: An organization whose list this build can't read keeps its record and every right in it stays unknown; breaks: one act in another shape empties the menu, or hands the reader the web's own guess", () => {
  const read = hqOrganizationFamily.hq!.decode(
    { build: "b", viewer: { firstSignedInAt: null, founder: false }, may: [{ act: 5 }] } as never,
    ORG,
  );
  expect(read).toMatchObject({ build: "b", may: [] });
  const unsaid = reads({ org: [] });
  expect(organizationOffer(unsaid.derived(organizationOfferStates, ORG), "structure").kind).toBe(
    "unknown",
  );
  expect(newProjectOfOrganization.derive(unsaid, ORG)).toEqual({ kind: "unread" });
});

// witness: packages/client-runtime/src/data/projections/hqArtifacts.ts | structure.may), "push_repo")?.allow; → structure.may), "add_mate")?.allow;
it("PJ-RIGHT-MAKER: Who may write a project's links is HQ's push right, never the web's guess from who made it; breaks: a person HQ refuses is offered a link they cannot save", () => {
  const writes = (app: HqProjectMay) => appLinks.derive(reads({ org: [], app }), appKey).writes;
  expect(writes(yes("push_repo"))).toBe(true);
  expect(writes([no("push_repo", "needs_operator")])).toBe(false);
  expect(writes([no("push_repo", "unread", "Zerops hasn't answered.")])).toBeUndefined();
  expect(writes([])).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/hq/projectPress.ts | if (own.some((told) => told.act === act)) return []; → if (own.length > 0) return [];
it("PJ-RIGHT-COMMON: A refusal HQ says once for the organization stands for every project in it, a project's own answer wins, and neither a yes nor an unread one is inherited; breaks: Add a Mate is offered or never resolves for a person HQ refuses everywhere", () => {
  const org = [no("add_mate", "no_create_projects"), no("structure", "admin_required")];
  const inherited = { org, app: yes("push_repo") };
  const press = (from: Parameters<typeof reads>[0], act: "add_mate" | "app_rename") =>
    projectPress({ may: drawn(from).may }, act);
  expect(press(inherited, "add_mate")).toMatchObject({ kind: "absent" });
  expect(press(inherited, "app_rename")).toMatchObject({ kind: "absent" });
  const own = { org, app: yes("add_mate") };
  expect(press(own, "add_mate")).toEqual({ kind: "offered" });
  for (const list of [yes("add_mate"), [no("add_mate", "unread", "Wait.")]])
    expect(pressRight(press({ org: list, app: [] }, "add_mate"))).toBe("unknown");
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | : applicationRights(org, may, putLive); → : applicationRights([], [], putLive);
it("PJ-RIGHT-SWITCH: HQ's answer decides the project, over the reader's own Zerops role either way; breaks: an Admin of Zerops whom HQ refuses is offered presses that fail, or a person HQ admits misses them", () => {
  const refused = drawn({
    org: [no("structure", "admin_required")],
    app: [
      no("add_mate", "no_create_projects"),
      no("push_repo", "needs_operator"),
      no("merge_change", "needs_operator"),
    ],
  }).app;
  expect(refused).toMatchObject({
    structure: { allow: false, reason: "admin_required" },
    add_mate: { allow: false },
    comment_change: { allow: false },
    merge_change: { allow: false },
    follow_repository: { allow: false },
    read_change: { allow: true },
  });
  const admitted = drawn(
    { org: yes("structure"), app: yes("add_mate", "push_repo", "merge_change") },
    "READ_ONLY",
  ).app;
  for (const verb of ["structure", "add_mate", "comment_change", "merge_change"] as const)
    expect(admitted?.[verb], verb).toEqual({ allow: true });
  expect(admitted).not.toHaveProperty("add_stage");
});

// witness: packages/client-runtime/src/data/projections/project/projectOffers.ts | org?.access?.allow → org?.structure?.allow
it("PJ-RIGHT-TEAM: Who decides who reaches a project is HQ's access right, apart from structure; breaks: the Access tab opens its edits by another right than HQ checks", () => {
  const edits = (org: HqProjectMay) =>
    offersOfProject.derive(reads({ org, app: [] }), appKey).editAccess;
  expect(edits([...yes("access"), no("structure", "admin_required")])).toBe(true);
  expect(edits([...yes("structure"), no("access", "admin_required")])).toBe(false);
  expect(edits(yes("structure"))).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/permissionFacts.ts | read.kind === "known" ? read.can : organizationOffers(facts) → organizationOffers(facts)
it("PJ-RIGHT-DOORS: The organization's settings, its team and handing Mates over open by HQ's rights; before any answer the membership last known draws them, and a right HQ leaves out opens nothing; breaks: an Admin HQ refuses edits settings that fail, or a reload flashes the page as another role's", () => {
  const admin = { roleCode: "ADMIN" };
  type Verb = Parameters<typeof organizationRight>[1];
  const right = (org: HqProjectMay | undefined, verb: Verb, role = "ADMIN") =>
    organizationRight(
      reads(org === undefined ? {} : { org }, role).derived(organizationOfferStates, ORG),
      verb,
      admin,
    );
  expect(right([no("structure", "admin_required"), ...yes("access")], "structure")).toBe(false);
  expect(right([no("structure", "admin_required"), ...yes("access")], "access")).toBe(true);
  expect(right(yes("structure", "access"), "hand_over", "READ_ONLY")).toBe(false);
  expect(right(undefined, "hand_over")).toBe(true);
  expect(right(undefined, "hand_over", "READ_ONLY")).toBe(false);
  expect(organizationRight({ kind: "unknown" }, "structure", admin)).toBe(true);
  expect(organizationRight({ kind: "unknown" }, "structure", { roleCode: "READ_ONLY" })).toBe(
    false,
  );
  expect(organizationRight({ kind: "unknown" }, "structure", undefined)).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/hqRights.ts |     replace_remote_token: structure, →
it("PJ-RIGHT-GIT: Connecting a project to GitHub and everything about its remote follow HQ's structure right, and a repository may be followed by either right; breaks: the GitHub tab offers a press HQ refuses", () => {
  const app = drawn({
    org: [no("structure", "admin_required")],
    app: yes("push_repo"),
  }).app;
  for (const verb of [
    "connect_remote",
    "replace_remote_token",
    "update_remote_address",
    "disconnect_remote",
    "add_git_environment",
  ] as const)
    expect(app?.[verb], verb).toEqual({ allow: false, reason: "admin_required" });
  expect(app?.follow_repository).toEqual({ allow: true });
});

// witness: packages/client-runtime/src/data/projections/hqRights.ts | return org.value.may; → return org.value.may ?? [];
it("PJ-RIGHT-UNSAID: Before HQ says what a person may do, their membership draws the organization's doors and no project's press is drawn; once it says the organization's, a project without its own list stays unknown; breaks: a reload flashes the page as another role's, or a guess of the web's fills a gap in HQ's answer", () => {
  const before = (role: string) => {
    const from = reads({}, role);
    return {
      org: organizationOffer(from.derived(organizationOfferStates, ORG), "structure").kind,
      make: newProjectOfOrganization.derive(from, ORG).kind,
      app: drawn({}, role).app,
      writes: appLinks.derive(from, appKey).writes,
    };
  };
  const unsaid = { app: undefined, writes: undefined };
  expect(before("ADMIN")).toEqual({ org: "allowed", make: "open", ...unsaid });
  expect(before("READ_ONLY")).toEqual({ org: "refused", make: "closed", ...unsaid });
  const gap = drawn({ org: yes("structure") });
  expect(gap.app?.add_mate).toBeUndefined();
  expect(gap.app?.comment_change).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/hqRights.ts |     add_production: putLive, →     add_production: undefined,
it("PJ-RIGHT-PUTLIVE: The Put live offer is HQ's verdict on the reader's start alone, refused with HQ's words and code or allowed, and unsaid where HQ sends none; breaks: a person HQ refuses the start is offered Put live, and refused only after answering who production is for", () => {
  const offer = (putLive: HqDecision | undefined) =>
    hqOffer(applicationRights(yes("structure"), yes("add_stage"), putLive), "add_production");
  const refused = {
    allow: false,
    reason: "Releasing needs more.",
    code: "not_app_merger",
  } as const;
  expect(offer(refused)).toMatchObject({ kind: "refused", reason: refused.reason });
  expect(offer({ allow: true }).kind).toBe("allowed");
  expect(offer(undefined).kind).toBe("unknown");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | return state.line ?? → return
it("PJ-RIGHT-WORDS: A right refused for a reason this build has no sentence for is refused with HQ's line, or with a plain sentence; breaks: a refused right reads as never answered, or as HQ being unreachable", () => {
  const words = (refusal: HqProjectMay[number]) =>
    hqOfferWords(hqOffer(drawn({ org: [], app: [refusal] }).app, "merge_change"));
  expect(words(no("merge_change", "a_new_reason", "Only Jan merges here."))).toBe(
    "Only Jan merges here.",
  );
  expect(words(no("merge_change", "a_new_reason"))).toBe(
    "This was refused for a reason this version of Mate cannot name yet.",
  );
});

// witness: packages/client-runtime/src/data/projections/hqRights.ts | observe_mate: rightDecision(may, "observe_mate"), → observe_mate: rightDecision(may, "edit_mate_record"),
it("PJ-MATERIGHT-MATE: What the reader may do with a Mate, in a project or in none, is HQ's answer on its own project; breaks: a Mate's menu offers Detach or Operate by the web's own reading of its grants", () => {
  const list = [...yes("observe_mate", "detach"), no("edit_mate_record", "not_project_admin")];
  const { ada, mia } = drawn({ org: [], ada: list, mia: list });
  for (const can of [ada, mia])
    expect(can).toMatchObject({
      observe_mate: { allow: true },
      detach: { allow: true },
      edit_mate_record: { allow: false },
    });
  expect(drawn({ org: [] }).ada).not.toHaveProperty("observe_mate");
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | const may = current ? mayOf(org, mate.may) : undefined; → const may = current ? mate.may : undefined;
it("PJ-MATERIGHT-BOTH: A hand-over HQ refuses for the whole organization is refused on each Mate, in the list and on the Mate itself, and its owner's own yes stands; breaks: Change owner is offered on one of the two screens alone", () => {
  const org = [no("hand_over", "not_owner_or_admin")];
  const both = (adaMate?: HqProjectMay) => {
    const from = reads({ org, ...(adaMate === undefined ? {} : { adaMate }) });
    return [
      hqNavigation
        .derive(from, ORG)
        .structure!.apps[0]!.projects.find(({ projectId }) => projectId === "ada")
        ?.mate?.may?.find(({ act }) => act === "mate_handover")?.not ?? null,
      pressRight(pressOn.derive(from, { orgId: ORG, projectId: "ada", act: "mate_handover" })),
    ];
  };
  // HQ leaves a list out where nothing is left on it.
  for (const list of [undefined, []]) expect(both(list)).toEqual(["not_owner_or_admin", "no"]);
  expect(both(yes("mate_handover"))).toEqual([null, "yes"]);
});

// witness: packages/client-runtime/src/data/projections/hqRights.ts | keep_deploy_token: rightDecision(may, "keep_deploy_token"), → keep_deploy_token: rightDecision(may, "redeploy"),
it("PJ-MATERIGHT-KEY: An environment's deploy token, redeploy and removal follow HQ's answer on the environment's own project; breaks: Replace the token is offered to a person who may only redeploy", () => {
  expect(
    drawn({
      org: [],
      stage: [
        ...yes("redeploy"),
        no("keep_deploy_token", "not_project_admin"),
        no("delete_project", "not_project_admin"),
      ],
      ada: yes("keep_deploy_token", "delete_project"),
    }).stage,
  ).toMatchObject({
    redeploy: { allow: true },
    keep_deploy_token: { allow: false },
    delete_project: { allow: false },
  });
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | environmentRights(placementMay(placements.get(projectId), id)), → ({ redeploy: { allow: true } }),
it("PJ-MATERIGHT-UNSAID: A Mate and an environment HQ sent no list of its own offer nothing, whatever the reader's Zerops role; breaks: a project whose rights are not read is offered a Delete", () => {
  for (const said of [drawn({}), drawn({ org: yes("structure") })]) {
    expect(said.ada).toEqual({ set_up: { allow: true } });
    expect(said.stage).toEqual({});
  }
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | placement?.appId !== undefined && placement.appId !== appId ? undefined : →
it("PJ-MATERIGHT-MOVE: A Mate that has moved to another project lends its rights to that one alone; breaks: the project it left still offers to detach it", () => {
  const ada = {
    projectId: "ada",
    name: "Ada",
    kind: "mate",
    may: yes("detach"),
    mate: { face: "" },
  };
  const store = accountOf([...membershipInputs("ADMIN"), ...liveProjects(ORG, [{ id: "ada" }])]);
  seedHqNavigation(store, ORG, {
    structure: {
      may: [],
      apps: [
        { id: "next", name: "Next", projects: [ada] },
        { id: "shop", name: "Shop", projects: [ada] },
      ],
      ungrouped: [],
    },
  });
  expect(
    hqNavigation
      .derive(readsOfState(store.state()), ORG)
      .structure!.apps.map(({ projects }) => projects[0]?.can?.detach?.allow),
  ).toEqual([true, undefined]);
});

// witness: packages/client-runtime/src/data/projections/hqRights.ts | set_up: web?.set_up, →
it("PJ-MATERIGHT-PLACE: Setting a Mate up, which HQ's list has no act for, keeps the web's own answer beside HQ's; breaks: a new Mate can't be set up once HQ sends its list", () => {
  expect(drawn({ org: [], ada: yes("detach") }).ada).toMatchObject({
    detach: { allow: true },
    set_up: { allow: true },
  });
});

// witness: packages/client-runtime/src/data/projections/hqRights.ts | kind === "plain" → true
it("PJ-MATERIGHT-DELETE: A Mate offers its own removal and never its project's, which a project without a Mate offers; breaks: removing a Mate's record reads as the right to delete its project", () => {
  const list = yes("edit_mate_record", "delete_project");
  const { ada } = drawn({ org: [], ada: list });
  expect(ada).toMatchObject({ edit_mate_record: { allow: true } });
  expect(ada).not.toHaveProperty("delete_project");
  expect(placementRights(list, "plain", undefined)).toEqual({ delete_project: { allow: true } });
});

const operates = (from: ReturnType<typeof reads>, projectId: string) =>
  from.derived(mateOperator, { orgId: ORG, projectId });

// witness: packages/client-runtime/src/data/projections/projectPress.ts | "observe_mate")?.allow → "detach")?.allow
it("PJ-MATERIGHT-ASK: Deciding what a Mate proposes and asking another Mate each follow HQ's answer on that Mate; breaks: working in one Mate lets its card send to a Mate HQ refuses", () => {
  const from = reads({
    org: [],
    ada: yes("observe_mate"),
    mia: [no("observe_mate", "not_mate_operator")],
  });
  expect([operates(from, "ada"), operates(from, "mia")]).toEqual([true, false]);
  expect(operates(reads({ org: [] }), "ada")).toBeUndefined();
  expect([operates(from, "zoe"), operates(from, "nobody")]).toEqual([false, undefined]);
  // An HQ that sends no list leaves it to the role in Zerops.
  expect(operates(reads({}), "ada")).toBe(true);
  expect(operates(reads({}, "READ_ONLY"), "ada")).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/permissionFacts.ts | operateMatePermission(facts, projectId), → undefined as { allow: boolean } | undefined,
it("PJ-MATERIGHT-ENTRY: Working in a project with one's own Zerops token is the Zerops role's, whatever HQ refuses; breaks: an HQ refusal takes a person's own values and vault away", () => {
  const refused = [no("observe_mate", "not_mate_operator")];
  const from = reads({ org: refused, ada: refused });
  expect(from.derived(projectOperator, { orgId: ORG, projectId: "ada" })).toBe(true);
  expect(operates(from, "ada")).toBe(false);
});
