import {
  appBirthsOf,
  hqOperationOf,
  type AppEnvironmentsRead,
  type SharedBirth,
} from "@t3tools/client-runtime/data";
import type {
  HqDeletionPart,
  HqDeletionPlan,
  HqOperation,
  HqStructure,
} from "@t3tools/client-runtime/zerops/hq";
import { expect, it } from "vite-plus/test";

import { refusedStart, forgetRemoval, removalKey } from "~/zerops/pressAttempt";
import { renameAttemptFor } from "./ZeropsRenameProjectDialog.logic";
import { landingAfterProjectDelete } from "./ZeropsDeleteMateDialog.logic.ts";
import {
  chooseDeletionFate,
  deletionAnswered,
  deletionAskedAgain,
  deletionHoldPasses,
  deletionReadFault,
  deletionOffer,
  deletionPageMate,
  deletionPageState,
  deletionPageWords,
  deletionPlanView,
  deletionProjectOf,
  deletionReturn,
  deletionReviewFor,
  deletionUnanswered,
  deletionWaitingPerson,
  deletionParts,
  deletionStandingWords,
  keptWithoutMate,
  mateDeletionStart,
  partStateWords,
  type ApplicationHoldings,
  type DeletionBirth,
  type DeletionProject,
  type DeletionReview,
} from "./deletion.logic.ts";
// witness: apps/web/src/components/zerops/ZeropsDeleteMateDialog.logic.ts | if (place === "git") return { to: "/git" as const, search: { appId } }; → if (place === "gone") return { to: "/git" as const, search: { appId } };
it("MN111: a finished deletion lands where what stays lives: kept code in Git, a project with a Zerops part on its page, or the projects when nothing stays; breaks: the person sees a fresh deletion form for what they kept.", () => {
  expect(landingAfterProjectDelete("git", "bakery")).toEqual({
    to: "/git",
    search: { appId: "bakery" },
  });
  expect(landingAfterProjectDelete("menu", "bakery")).toEqual({
    to: "/projects/$projectKey",
    params: { projectKey: "bakery" },
  });
  expect(landingAfterProjectDelete("gone", "bakery")).toEqual({ to: "/zerops" });
});

const AT = "2026-11-25T10:00:00.000Z";
const MATE = { projectId: "Z_RYE", name: "Rye" };
const NO_ENVIRONMENTS: AppEnvironmentsRead = {
  environments: undefined,
  unread: [],
  jobsWhole: false,
};
const deletion = (operation?: Partial<HqOperation>) =>
  hqOperationOf(
    operation === undefined
      ? undefined
      : {
          id: "op-1",
          kind: "app_deletion",
          phase: "accepted",
          at: AT,
          acceptedAt: AT,
          ...operation,
        },
    "app_deletion",
  );
const bakery = (more: Partial<DeletionProject> = {}): DeletionProject => ({
  appId: "app-bakery",
  name: "bakery",
  placements: [
    { projectId: "Z_RYE", kind: "mate" },
    { projectId: "Z_STAGE", kind: "stage" },
  ],
  births: [],
  deleteApp: "allowed",
  keeps: ["Stage"],
  records: [],
  deletion: deletion(),
  ...more,
});
const birth = (projectId: string | null): DeletionBirth => ({
  id: `birth-${projectId ?? "new"}`,
  projectId,
  name: "Bran",
});
const zeropsRefusal = {
  step: "delete_project",
  code: "insufficientPermissions",
  at: AT,
  origin: "zerops",
  zerops: { words: "Forbidden." },
} as const;

const HOLDINGS: ApplicationHoldings = { utilities: [], openChanges: 2 };
const AGAIN = "The project changed. Review it again.";
/** HQ's rows for bakery: its Mate and Stage go, its Production and code stay unless chosen. */
const PARTS: ReadonlyArray<HqDeletionPart> = [
  {
    part: "mate",
    id: "Z_RYE",
    name: "bakery-rye",
    fate: "goes",
    may: [],
    line: "The Mate, its workspace and conversations go.",
  },
  {
    part: "stage",
    id: "Z_STAGE",
    name: "bakery-stage",
    fate: "goes",
    may: ["goes", "stays"],
    line: "The project, services and data go.",
  },
  {
    part: "production",
    id: "Z_LIVE",
    name: "bakery-live",
    fate: "stays",
    may: ["stays", "goes"],
    line: "Stays online.",
  },
  {
    part: "repo",
    id: "web",
    name: "web",
    fate: "stays",
    may: ["stays", "goes"],
    line: "The repository stays.",
  },
];
const planOf = (more: Partial<HqDeletionPlan> = {}): HqDeletionPlan => ({
  appId: "app-bakery",
  act: "app_deletion",
  parts: PARTS,
  may: { act: "app_deletion", basis: "b1" },
  summary: "Delete the selected parts of bakery.",
  ...more,
});
/** The parts with some of them changed, by their id. */
const partsWith = (changes: Readonly<Record<string, Partial<HqDeletionPart>>>) =>
  PARTS.map((part) => ({ ...part, ...changes[part.id ?? ""] }));
const asked = () => deletionReviewFor(undefined, "bakery", "facts");
const answered = (plan = planOf(), held: DeletionReview = asked()) =>
  deletionAnswered(held, held.ask, plan);
const view = (review: DeletionReview, project = bakery(), holdings = HOLDINGS) =>
  deletionPlanView({
    project,
    plan: review.plan ?? planOf(),
    review,
    mateNames: { Z_RYE: { name: "Rye" } },
    holdings,
  });
const row = (shown: ReturnType<typeof view>, id: string) =>
  shown.rows.find((each) => each.id === id)!;

// witness: apps/web/src/components/zerops/deletion.logic.ts | if (deletion.kind === "going" || deletion.kind === "waiting") → if (deletion.kind === "going" || deletion.kind === "waiting" || (deletion.kind === "failed" && deletion.id !== facts.past))
it("MN83: A Mate's or a project's Delete offers exactly what the person may delete: a Mate that is not its project's last goes alone, the last Mate of a project the person may not delete goes alone keeping the project, and the last Mate of one they may delete opens the project's page with it; a project HQ deletes or waits on shows that, and a failed project deletion leaves a Mate's Delete open while its project's Delete shows the failure; breaks: a Mate's Delete opens a failed project deletion instead of deleting the Mate", () => {
  const other = { projectId: "Z_OAT", kind: "mate" };
  const plain = { projectId: "Z_PLAIN", kind: "plain" };
  const cases: ReadonlyArray<readonly [string, Parameters<typeof deletionOffer>[0], string]> = [
    [
      "another Mate",
      { mate: MATE, project: bakery({ placements: [...bakery().placements, other] }) },
      "mate",
    ],
    [
      "a plain project",
      { mate: MATE, project: bakery({ placements: [...bakery().placements, plain] }) },
      "project",
    ],
    ["a birth", { mate: MATE, project: bakery({ births: [birth(null)] }) }, "mate"],
    ["no project", { mate: MATE }, "mate"],
    [
      "not organization Admin",
      { mate: MATE, project: bakery({ deleteApp: "refused" }) },
      "last-mate-only",
    ],
    ["last Mate", { mate: MATE, project: bakery() }, "project"],
    ["project Delete", { project: bakery({ placements: [] }) }, "project"],
    ["running", { mate: MATE, project: bakery({ deletion: deletion({}) }) }, "standing"],
    [
      "running, another Mate",
      {
        mate: MATE,
        project: bakery({ placements: [...bakery().placements, other], deletion: deletion({}) }),
      },
      "standing",
    ],
    [
      "waiting",
      {
        project: bakery({
          deletion: deletion({
            failure: { ...zeropsRefusal, code: "token_expired", origin: "hq" },
            continueBy: "person",
          }),
        }),
      },
      "standing",
    ],
    [
      "waiting, last Mate without project Delete",
      {
        mate: MATE,
        project: bakery({
          deleteApp: "refused",
          deletion: deletion({
            failure: { ...zeropsRefusal, code: "token_expired", origin: "hq" },
            continueBy: "person",
          }),
        }),
      },
      "standing",
    ],
    ["failed", { project: bakery({ deletion: deletion({ failure: zeropsRefusal }) }) }, "standing"],
    [
      "failed, another Mate",
      {
        mate: MATE,
        project: bakery({
          placements: [...bakery().placements, other],
          deletion: deletion({ failure: zeropsRefusal }),
        }),
      },
      "mate",
    ],
    [
      "failed, another birth",
      {
        mate: MATE,
        project: bakery({ births: [birth(null)], deletion: deletion({ failure: zeropsRefusal }) }),
      },
      "mate",
    ],
    [
      "failed, another Mate without project Delete",
      {
        mate: MATE,
        project: bakery({
          placements: [...bakery().placements, other],
          deleteApp: "refused",
          deletion: deletion({ failure: zeropsRefusal }),
        }),
      },
      "mate",
    ],
    [
      "failed, last Mate without project Delete",
      {
        mate: MATE,
        project: bakery({ deleteApp: "refused", deletion: deletion({ failure: zeropsRefusal }) }),
      },
      "last-mate-only",
    ],
    [
      "failed, last Mate with project Delete",
      { mate: MATE, project: bakery({ deletion: deletion({ failure: zeropsRefusal }) }) },
      "standing",
    ],
    [
      "past failure",
      {
        project: bakery({ placements: [], deletion: deletion({ failure: zeropsRefusal }) }),
        past: "op-1",
      },
      "project",
    ],
    [
      "different failure",
      {
        project: bakery({ deletion: deletion({ id: "op-2", failure: zeropsRefusal }) }),
        past: "op-1",
      },
      "standing",
    ],
    [
      "Mate is birth",
      { mate: MATE, project: bakery({ placements: [], births: [birth(MATE.projectId)] }) },
      "project",
    ],
  ];
  for (const [label, facts, kind] of cases) expect(deletionOffer(facts).kind, label).toBe(kind);
  const failed = deletion({ failure: zeropsRefusal });
  const single = deletionOffer({
    mate: MATE,
    project: bakery({ placements: [...bakery().placements, other], deletion: failed }),
  });
  expect(mateDeletionStart(single, "org", "new")).toEqual({
    kind: "start-mate-deletion",
    orgId: "org",
    id: "new",
    projectId: MATE.projectId,
  });
  const last = deletionOffer({
    mate: MATE,
    project: bakery({ deleteApp: "refused", deletion: failed }),
  });
  expect(mateDeletionStart(last, "org", "new")).toEqual({
    kind: "start-mate-deletion",
    orgId: "org",
    id: "new",
    projectId: MATE.projectId,
    keptGit: "keep",
  });
  const restricted = deletionOffer({
    mate: MATE,
    project: bakery({ deleteApp: "refused", keeps: ["Zerops project", "Stage"] }),
  });
  expect(restricted.kind === "last-mate-only" && restricted.stays).toContain(
    "its code, Zerops project and Stage",
  );
  expect(mateDeletionStart(deletionOffer({ project: bakery() }), "org", "new")).toBeUndefined();
});
// witness: apps/web/src/components/zerops/deletion.logic.ts | failedDeletion: offer.deletion, → failedDeletion: undefined,
it("MN110: An Admin who cannot press Delete again sees a failed project deletion above a fresh form, while a reader offered Delete again or unable to delete the project sees the failure; breaks: an Admin cannot start a fresh deletion after the project deletion failed.", () => {
  const failed = deletion({ failure: zeropsRefusal });
  const retryable = deletion({ failure: zeropsRefusal, offers: ["again"] });
  const cases = [
    { project: bakery({ deletion: failed }), mate: MATE, kind: "form", failure: failed },
    {
      project: bakery({ placements: [], deletion: failed }),
      mate: undefined,
      kind: "form",
      failure: failed,
    },
    { project: bakery({ deletion: retryable }), mate: MATE, kind: "standing", failure: undefined },
    {
      project: bakery({ placements: [], deleteApp: "refused", deletion: failed }),
      mate: undefined,
      kind: "standing",
      failure: undefined,
    },
  ] as const;
  for (const row of cases) {
    const state = deletionPageState({ structureRead: true, project: row.project, mate: row.mate });
    expect(state.kind).toBe(row.kind);
    if (state.kind === "form") {
      expect(state.offer.kind).toBe("project");
      expect(state.offer.mate).toEqual(row.mate);
      expect(state.failedDeletion).toEqual(row.failure);
    } else if (state.kind === "standing") {
      expect(state.offer.deletion).toEqual(row.project.deletion);
    }
  }

  const mateStep = { part: "mate", projectId: MATE.projectId, state: "pending" } as const;
  const another = { projectId: "Z_OAT", kind: "mate" };
  const projectCases = [
    {
      project: bakery({
        placements: [...bakery().placements, another],
        deletion: failed,
        steps: [mateStep],
      }),
      kind: "form",
      expectedMate: MATE,
    },
    {
      project: bakery({
        placements: [...bakery().placements, another],
        deletion: retryable,
        steps: [mateStep],
      }),
      kind: "standing",
      expectedMate: undefined,
    },
    {
      project: bakery({
        placements: [...bakery().placements, another],
        deletion: retryable,
        steps: [mateStep],
      }),
      past: "op-1",
      kind: "form",
      expectedMate: MATE,
    },
    {
      project: bakery({ deleteApp: "refused", deletion: failed, steps: [mateStep] }),
      kind: "standing",
      expectedMate: undefined,
    },
    {
      project: bakery({ deletion: failed, steps: [mateStep] }),
      kind: "form",
      expectedMate: MATE,
    },
    {
      project: bakery({ deletion: retryable, steps: [mateStep] }),
      past: "op-1",
      kind: "form",
      expectedMate: MATE,
    },
  ] as const;
  for (const row of projectCases) {
    const mateId = deletionPageMate({ project: row.project, address: undefined });
    expect(mateId).toBe(MATE.projectId);
    const state = deletionPageState({
      structureRead: true,
      project: row.project,
      mate: undefined,
      formMate: mateId === undefined ? undefined : MATE,
      past: "past" in row ? row.past : undefined,
    });
    expect(state.kind).toBe(row.kind);
    if (state.kind === "form") {
      expect(state.offer.mate).toEqual(row.expectedMate);
    } else if (state.kind === "standing") {
      expect(state.offer.deletion).toEqual(row.project.deletion);
    }
  }
});
// witness: apps/web/src/components/zerops/deletion.logic.ts | project.deletion.kind === "failed" && step.state !== "gone" → project.deletion.kind === "waiting" && step.state !== "gone"
it("MN86: A project's deletion lists a part as deleting only while it runs: waiting, the part it stopped at reads stopped there; ended failed, every part not gone reads still here, the one it stopped at included; breaks: a stopped deletion still reads as deleting its Stage", () => {
  const steps = [
    { part: "mate", projectId: "Z_RYE", state: "gone" },
    { part: "stage", projectId: "Z_STAGE", state: "deleting" },
    { part: "code", state: "pending" },
  ];
  const states = (operation: Partial<HqOperation>) =>
    deletionParts(bakery({ deletion: deletion(operation), steps })).map((part) => part.state);
  expect(states({})).toEqual(["gone", "deleting", "pending"]);
  expect(
    states({
      failure: { ...zeropsRefusal, code: "token_expired", origin: "hq" },
      continueBy: "u-theo",
    }),
  ).toEqual(["gone", "stopped", "pending"]);
  expect(states({ failure: zeropsRefusal })).toEqual(["gone", "here", "here"]);
  const named = deletionParts(
    bakery({
      steps: [
        { part: "mate", projectId: "gone", name: "member", state: "gone" },
        { part: "stage", projectId: "missing", name: "stage-name", state: "gone" },
        { part: "production", projectId: "missing", name: "production-name", state: "deleting" },
        { part: "stage", projectId: "Z_STAGE", state: "pending" },
      ],
    }),
  );
  expect(named.map((part) => part.label)).toEqual([
    "member",
    "Stage stage-name",
    "Production production-name",
    "A Stage",
  ]);
  const plain = deletionParts(
    bakery({
      deletion: deletion({ failure: zeropsRefusal }),
      steps: [
        { part: "plain", name: "plain-name", state: "deleting" },
        { part: "plain", state: "pending" },
        { part: "code", state: "pending", deleteRepos: ["docs", "web"] },
        { part: "code", state: "pending", deleteRepos: ["docs", "web"], nothingStays: true },
        { part: "code", state: "pending", deleteEnvironments: ["env"] },
      ],
    }),
  );
  expect(plain.map((part) => [part.label, part.state])).toEqual([
    ["Zerops project plain-name", "here"],
    ["A Zerops project", "here"],
    ["Its code in docs and web", "here"],
    ["Its code", "here"],
    ["Its environment records", "here"],
  ]);
});
// witness: apps/web/src/components/zerops/deletion.logic.ts | const again = deletion.again === true; → const again = true;
it("MN96: A project's deletion that ended failed offers Delete again only to a reader HQ offers it, and tells a reader who may not delete the project that only an Owner or an Admin can; breaks: an Admin presses a Delete again that Zerops refuses the same way, or a Member reads a stopped deletion with no word on who can go on.", () => {
  const token = { step: "token", code: "token_delete_refused", at: AT, origin: "hq" };
  const cases: ReadonlyArray<{
    readonly name: string;
    readonly deleteApp: DeletionProject["deleteApp"];
    readonly operation: Partial<HqOperation>;
    readonly again: boolean;
    readonly who: boolean;
  }> = [
    {
      name: "Owner after token refusal",
      deleteApp: "allowed",
      operation: { failure: token, offers: ["again"] },
      again: true,
      who: false,
    },
    {
      name: "Admin after token refusal",
      deleteApp: "allowed",
      operation: { failure: token, offers: [] },
      again: false,
      who: false,
    },
    {
      name: "Admin after stage refusal",
      deleteApp: "allowed",
      operation: { failure: zeropsRefusal, offers: ["again"] },
      again: true,
      who: false,
    },
    {
      name: "Member after token refusal",
      deleteApp: "refused",
      operation: { failure: token, offers: [] },
      again: false,
      who: true,
    },
    {
      name: "Member after stage refusal",
      deleteApp: "refused",
      operation: { failure: zeropsRefusal, offers: [] },
      again: false,
      who: true,
    },
    { name: "running", deleteApp: "refused", operation: {}, again: false, who: false },
    {
      name: "waiting",
      deleteApp: "refused",
      operation: { failure: token, continueBy: "maker", offers: ["continue"] },
      again: false,
      who: false,
    },
  ];
  for (const row of cases) {
    const standing = deletion(row.operation);
    if (standing.kind === "none" || standing.kind === "needs") throw new Error(row.name);
    const words = deletionStandingWords(bakery({ deleteApp: row.deleteApp }), standing);
    expect(words.again, row.name).toBe(row.again);
    expect(words.who !== null, row.name).toBe(row.who);
  }
});
// witness: apps/web/src/components/zerops/deletion.logic.ts | return part.part === "kept" ? "Let go" : "Gone"; → return "Gone";
it("MN88: A Production Mate did not make that leaves the project is a part the deletion lets go of: it reads letting go while its part runs and let go once done, the project's line says letting go of it, a failed deletion lists it as let go apart from what is gone and as still here while it stands; breaks: a Production the person kept reads Deleting or Gone, or a deletion Zerops stopped at its deploy token names every part but that one.", () => {
  const steps = [
    { part: "kept_production", projectId: "Z_LIVE", name: "acme-live", state: "deleting" },
    { part: "mate", projectId: "Z_RYE", name: "Rye", state: "pending" },
    { part: "code", state: "pending" },
  ];
  const tokenExpired = { step: "token", code: "token_expired", origin: "hq", at: AT };
  const tokenRefused = { step: "token", code: "token_delete_refused", origin: "hq", at: AT };
  const cases: ReadonlyArray<{
    readonly name: string;
    readonly steps: NonNullable<DeletionProject["steps"]>;
    readonly operation: Partial<HqOperation>;
    readonly parts: ReadonlyArray<readonly [string, string]>;
    readonly words: ReadonlyArray<string>;
    readonly line: string;
  }> = [
    {
      name: "letting go",
      steps,
      operation: {},
      parts: [
        ["kept", "Production acme-live"],
        ["mate", "Rye"],
        ["code", "Its code"],
      ],
      words: ["Letting go", "Waiting its turn", "Waiting its turn"],
      line: "Letting go of Production acme-live…",
    },
    {
      name: "waiting at the token",
      steps,
      operation: { failure: tokenExpired, continueBy: "u-theo" },
      parts: [
        ["kept", "Production acme-live"],
        ["mate", "Rye"],
        ["code", "Its code"],
      ],
      words: ["Stopped here", "Waiting its turn", "Waiting its turn"],
      line: "Deleting stopped at Production acme-live",
    },
    {
      name: "the token was refused",
      steps,
      operation: { failure: tokenRefused },
      parts: [
        ["kept", "Production acme-live"],
        ["mate", "Rye"],
        ["code", "Its code"],
      ],
      words: ["Still here", "Still here", "Still here"],
      line: "bakery was not deleted · Only an organization owner can delete this environment's deploy token. Still here: Production acme-live, Rye and its code.",
    },
    {
      name: "a Stage is also still here after the token was refused",
      steps: [
        steps[0]!,
        steps[1]!,
        { part: "stage", name: "acme-stage", state: "pending" },
        steps[2]!,
      ],
      operation: { failure: tokenRefused },
      parts: [
        ["kept", "Production acme-live"],
        ["mate", "Rye"],
        ["stage", "Stage acme-stage"],
        ["code", "Its code"],
      ],
      words: ["Still here", "Still here", "Still here", "Still here"],
      line: "bakery was not deleted · Only an organization owner can delete this environment's deploy token. Still here: Production acme-live, Rye, Stage acme-stage and its code.",
    },
    {
      name: "a later part was refused",
      steps: [
        { part: "kept_production", name: "acme-live", state: "gone" },
        { part: "mate", name: "Rye", state: "gone" },
        { part: "stage", name: "acme-stage", state: "deleting" },
        { part: "code", state: "pending" },
      ],
      operation: { failure: zeropsRefusal },
      parts: [
        ["kept", "Production acme-live"],
        ["mate", "Rye"],
        ["stage", "Stage acme-stage"],
        ["code", "Its code"],
      ],
      words: ["Let go", "Gone", "Still here", "Still here"],
      line: "bakery was not deleted · Zerops refused: Forbidden. Gone: Rye's workspace. Let go: Production acme-live. Still here: Stage acme-stage and its code.",
    },
    {
      name: "an unnamed Production",
      steps: [{ part: "kept_production", projectId: "Z_RYE", state: "deleting" }],
      operation: {},
      parts: [["kept", "A Production"]],
      words: ["Letting go"],
      line: "Letting go of a Production…",
    },
    {
      name: "a Production chosen for deletion",
      steps: [{ part: "production", name: "acme-live", state: "deleting" }],
      operation: {},
      parts: [["production", "Production acme-live"]],
      words: ["Deleting"],
      line: "Deleting Production acme-live…",
    },
  ];
  for (const row of cases) {
    const operation = deletion(row.operation);
    if (operation.kind !== "going" && operation.kind !== "waiting" && operation.kind !== "failed")
      throw new Error(`Unexpected deletion state in ${row.name}: ${operation.kind}`);
    const project = bakery({ steps: row.steps, deletion: operation });
    const parts = deletionParts(project);
    expect(
      parts.map((part) => [part.part, part.label]),
      row.name,
    ).toEqual(row.parts);
    expect(parts.map(partStateWords), row.name).toEqual(row.words);
    expect(deletionStandingWords(project, operation).line, row.name).toBe(row.line);
  }
  expect(partStateWords({ part: "kept", label: "A Production", state: "pending" })).toBe(
    "Waiting its turn",
  );
});
// witness: apps/web/src/components/zerops/deletion.logic.ts | deleteApp: DELETE_APP[pressRight(remove)], → deleteApp: remove.kind === "offered" ? "allowed" : "refused",
it("MN-DELETE-APP-HELD: A change that holds the project leaves its Delete to whoever may delete it, and nobody is told it is an Owner's before HQ knows their role; breaks: an Owner is refused as if they were not one while a rename runs", () => {
  const read = (not: string) =>
    deletionProjectOf(
      {
        apps: [
          {
            id: "app",
            name: "bakery",
            projects: [{ ...MATE, kind: "mate" }],
            may: [{ act: "app_deletion", not, line: "HQ's own line." }],
          },
        ],
      } as unknown as Pick<HqStructure, "can" | "apps">,
      "app",
      { kind: "none" },
      NO_ENVIRONMENTS,
      [],
    )!;
  expect(read("operation_in_flight").deleteApp).toBe("allowed");
  expect(read("unread").deleteApp).toBe("unknown");
  const stays = (project: DeletionProject) => {
    const offer = deletionOffer({ mate: MATE, project });
    return offer.kind === "last-mate-only" ? offer.stays : offer.kind;
  };
  expect(stays(read("operation_in_flight"))).toBe("project");
  expect(stays(read("not_org_admin"))).toContain("only an Owner or an Admin");
  expect(stays(read("unread"))).toContain("HQ's own line.");
  expect(stays(read("unread"))).not.toContain("only an Owner or an Admin");
});
// witness: apps/web/src/components/zerops/deletion.logic.ts | if (offer.kind !== "project" || project.deleteApp === "refused") → if (offer.kind !== "project")
it("MN91: A project's deletion page shows what the person may do there: its form to an Owner or an Admin, with the Mate it was opened from when that Mate works on the project, other Mates or none; why not to anyone else; HQ's run, wait or stop to every reader; and that the project is gone once HQ holds it no more; breaks: a Member's address opens a form HQ then refuses, an Admin's page over a project with several Mates refuses the deletion, or a stopped deletion is hidden from a colleague.", () => {
  const empty = bakery({ placements: [], keeps: [] });
  const waiting = deletion({
    failure: { ...zeropsRefusal, code: "token_expired", origin: "hq" },
    continueBy: "user",
  });
  const failed = deletion({ failure: zeropsRefusal });
  const cases = [
    { read: false, project: undefined, mate: undefined, kind: "reading" },
    { read: true, project: undefined, mate: undefined, kind: "gone" },
    { read: true, project: empty, mate: undefined, kind: "form" },
    { read: true, project: { ...empty, deleteApp: "refused" }, mate: undefined, kind: "refused" },
    { read: true, project: bakery(), mate: MATE, kind: "form" },
    {
      read: true,
      project: bakery({
        placements: [...bakery().placements, { projectId: "other", kind: "mate" }],
      }),
      mate: MATE,
      kind: "form",
    },
    { read: true, project: bakery({ deleteApp: "refused" }), mate: MATE, kind: "refused" },
    { read: true, project: bakery(), mate: undefined, kind: "form" },
    {
      read: true,
      project: { ...empty, deleteApp: "refused", deletion: deletion({}) },
      mate: undefined,
      kind: "standing",
    },
    {
      read: true,
      project: { ...empty, deleteApp: "refused", deletion: waiting },
      mate: undefined,
      kind: "standing",
    },
    {
      read: true,
      project: { ...empty, deleteApp: "refused", deletion: failed },
      mate: undefined,
      kind: "standing",
    },
    { read: true, project: { ...empty, deletion: failed }, mate: MATE, past: "op-1", kind: "form" },
  ] as const;
  for (const row of cases) {
    const state = deletionPageState({
      structureRead: row.read,
      project: row.project,
      mate: row.mate,
      past: "past" in row ? row.past : undefined,
    });
    expect(state.kind).toBe(row.kind);
    if ("past" in row) expect(state.kind === "form" && state.offer.kind).toBe("project");
  }
});
// witness: apps/web/src/components/zerops/deletion.logic.ts | if (project.deleteApp === "unknown") return { kind: "reading" }; → if (false) return { kind: "reading" };
it("MN-UNDECIDED: A project's deletion page waits while who may delete it is not decided yet, whether it was opened by its address before the person's Zerops read landed or reached from General once it had, and then shows an Owner its form and anyone else why not; breaks: an Owner who opens a production-only project's delete page by its address reads that only an Owner or an Admin can delete a project.", () => {
  const production = { projectId: "prod", kind: "production", name: "t1 - production", can: {} };
  const structureWith = (may: HqStructure["may"] | undefined) =>
    ({
      apps: [
        {
          may,
          id: "app",
          name: "t1",
          projects: [production],
          environments: [{ tier: "production", target: { kind: "zerops", projectId: "prod" } }],
        },
      ],
    }) as unknown as Pick<HqStructure, "can" | "apps">;
  const NONE = { kind: "none" } as const;
  const page = (
    may: HqStructure["may"] | undefined,
    deletion: Parameters<typeof deletionProjectOf>[2],
  ) =>
    deletionPageState({
      structureRead: true,
      project: deletionProjectOf(structureWith(may), "app", deletion, NO_ENVIRONMENTS, []),
      mate: undefined,
    }).kind;
  const failed = deletion({ failure: zeropsRefusal });
  const cases = [
    { path: "by its address, read not landed", may: undefined, deletion: NONE, kind: "reading" },
    {
      path: "from General, Owner",
      may: [{ act: "app_deletion" }],
      deletion: NONE,
      kind: "form",
    },
    {
      path: "either way, Member",
      may: [{ act: "app_deletion", not: "role", line: "Denied." }],
      deletion: NONE,
      kind: "refused",
    },
    { path: "failed deletion, read not landed", may: undefined, deletion: failed, kind: "reading" },
    {
      path: "failed deletion, Owner",
      may: [{ act: "app_deletion" }],
      deletion: failed,
      kind: "form",
    },
  ] as const;
  for (const row of cases) expect(page(row.may, row.deletion), row.path).toBe(row.kind);
  if (failed.kind !== "failed") throw new Error("failed");
  expect(deletionStandingWords(bakery({ deleteApp: "unknown" }), failed).who).toBeNull();
});
// witness: apps/web/src/components/zerops/deletion.logic.ts | return mate?.projectId ?? address; → return address;
it("MN98: Delete again over a project's deletion that ended failed makes its form with the Mate that deletion's start named, whatever the page's address names, and every other page takes its Mate from the address alone; breaks: an Owner finishing a deletion Zerops refused an Admin reads that a Mate still works on the project and cannot delete it, or a project's own Delete takes a Mate nobody chose.", () => {
  const tokenRefused = { step: "token", code: "token_delete_refused", at: AT, origin: "hq" };
  const failed = deletion({ failure: tokenRefused, offers: ["again"] });
  const mateStep = { part: "mate", projectId: MATE.projectId, state: "pending" };
  const cases = [
    { project: bakery(), address: MATE.projectId, expected: MATE.projectId },
    { project: bakery(), address: undefined, expected: undefined },
    {
      project: bakery({ deletion: deletion({}), steps: [mateStep] }),
      address: undefined,
      expected: undefined,
    },
    {
      project: bakery({
        deletion: deletion({ failure: tokenRefused, continueBy: "maker" }),
        steps: [mateStep],
      }),
      address: undefined,
      expected: undefined,
    },
    {
      project: bakery({ deletion: failed, steps: [mateStep] }),
      address: undefined,
      expected: MATE.projectId,
    },
    {
      project: bakery({ deletion: failed, steps: [mateStep] }),
      address: "other",
      expected: MATE.projectId,
    },
    {
      project: bakery({
        deletion: failed,
        steps: [{ part: "stage", projectId: "Z_STAGE", state: "pending" }],
      }),
      address: "other",
      expected: "other",
    },
    { project: bakery({ deletion: failed }), address: undefined, expected: undefined },
    { project: undefined, address: "other", expected: "other" },
  ];
  for (const { project, address, expected } of cases)
    expect(deletionPageMate({ project, address })).toBe(expected);

  const project = bakery({ deletion: failed, steps: [mateStep] });
  const pageCases = [
    { project, past: undefined, state: "standing" },
    { project, past: "op-1", state: "form" },
  ] as const;
  for (const row of pageCases) {
    const state = deletionPageState({
      structureRead: true,
      project: row.project,
      mate: undefined,
      formMate: MATE,
      past: row.past,
    });
    expect(state.kind).toBe(row.state);
    if (state.kind === "form") expect(state.offer).toMatchObject({ kind: "project", mate: MATE });
    else if (state.kind === "standing")
      expect(state.offer.deletion).toMatchObject({ kind: "failed", again: true });
  }
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | if (input.gone || !input.canGoBack) return { to: "/zerops", label: PROJECTS_PAGE_NAME }; → if (!input.canGoBack) return { to: "/zerops", label: PROJECTS_PAGE_NAME };
it("MN137: A gone project's deletion page returns to the page of all projects and its button names it, and a page that refuses the deletion goes Back where there is a page to go back to and to that page otherwise; breaks: the gone project's button opens the gone project's own page before it, or names a place it does not open.", () => {
  const rows = [
    { input: { gone: true, canGoBack: true }, away: { to: "/zerops", label: "Projects & Mates" } },
    { input: { gone: true, canGoBack: false }, away: { to: "/zerops", label: "Projects & Mates" } },
    { input: { gone: false, canGoBack: true }, away: { to: "back", label: "Back" } },
    {
      input: { gone: false, canGoBack: false },
      away: { to: "/zerops", label: "Projects & Mates" },
    },
  ] as const;
  for (const { input, away } of rows) expect(deletionReturn(input)).toEqual(away);
});
// witness: apps/web/src/components/zerops/deletion.logic.ts | return called ?? "the person who started it"; → return "the person who started it";
it("MN138: A project deletion HQ stopped names the person it waits for by what HQ calls them, the live page and the design flow alike, and says the person who started it while HQ has not said; breaks: a stopped deletion waits for an unnamed person whom HQ has named, or the design flow shows a name the live page never would.", () => {
  expect(deletionWaitingPerson("Theo")).toBe("Theo");
  expect(deletionWaitingPerson(undefined)).toBe("the person who started it");
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | birth.deletes === "held" → false
it("MN-ADOPTION-FIRST: Only an adopted birth is an adoption in the project's deletion, held while HQ still sets it up; breaks: a born project's Delete waits on a birth HQ takes itself", () => {
  const shared = (id: string, adopted: boolean, deletes: "birth" | "held") =>
    ({
      id,
      appId: "app-bakery",
      projectId: `Z_${id}`,
      intent: { projectName: `bakery-${id}`, placement: { name: id } },
      deletes,
      ...(adopted ? { adopted: true } : {}),
    }) as unknown as SharedBirth;
  const read = appBirthsOf(
    [shared("kept", true, "birth"), shared("held", true, "held"), shared("born", false, "held")],
    "app-bakery",
  );
  expect(read.map((each) => each.adoption)).toEqual(["goes", "held", undefined]);
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | staying.some(({ part }) => PROJECT_PARTS.has(part)) || → false ||
it("MN-PLAN: The project's deletion page draws HQ's parts as HQ answers them: each with its fate, its sentence and only the choices HQ gives it, a Production that goes behind its own slide, what goes, is let go of and stays, where the project ends, and a press that names HQ's basis with the person's choices alone; breaks: the page counts for itself what a deletion takes and HQ refuses the press, or a person deletes an online Production without having been asked for it", () => {
  const first = view({ ...answered(), projectName: "bakery" });
  expect(first.rows.map(({ badge, title, fate, may }) => [badge, title, fate, may])).toEqual([
    ["Mate", "Rye", "goes", []],
    ["Stage", "Stage bakery-stage", "goes", ["goes", "stays"]],
    ["Production", "Production bakery-live", "stays", ["stays", "goes"]],
    ["Repository", "web", "stays", ["stays", "goes"]],
  ]);
  expect(row(first, "Z_LIVE").line).toBe("Stays online.");
  expect(first.goes).toEqual(["Rye", "Stage bakery-stage"]);
  expect(first.stays).toEqual(["Production bakery-live", "Repository web", "Anything on GitHub"]);
  expect(first.summary).toBe("Delete the selected parts of bakery.");
  expect(first.becomes.place).toBe("menu");
  expect(first.missing).toBeNull();
  expect(first.start).toEqual({ basis: "b1", choices: [] });
  expect(view(answered()).start).toBeUndefined();

  const chosen = chooseDeletionFate(
    { ...answered(), projectName: "bakery" },
    row(first, "Z_LIVE"),
    "goes",
  );
  const choices = [{ part: "production", id: "Z_LIVE", fate: "goes" }];
  expect(chosen.choices).toEqual(choices);
  expect(row(view(chosen), "Z_LIVE")).toMatchObject({ fate: "stays", picked: "goes" });
  expect(view(chosen).start).toBeUndefined();
  const gone = deletionAnswered(
    chosen,
    chosen.ask,
    planOf({
      parts: partsWith({
        Z_LIVE: { fate: "goes", line: "Production goes offline.", confirm: "slide" },
      }),
      may: { act: "app_deletion", basis: "b2" },
    }),
  );
  const asks = view(gone);
  const live = row(asks, "Z_LIVE");
  expect([gone.moved, gone.projectName]).toEqual([false, "bakery"]);
  expect(asks.missing).toBe("Slide Production bakery-live to confirm it goes.");
  expect(asks.start).toBeUndefined();
  expect(live.warning).toContain("offline at once");
  expect(asks.becomes.place).toBe("git");
  const slid = view({ ...gone, slid: { [live.key]: live.slide!.says } });
  expect(slid.start).toEqual({ basis: "b2", choices });
  expect(chooseDeletionFate(gone, live, "stays").choices).toEqual([]);

  const nothing = answered(
    planOf({
      parts: [
        PARTS[0]!,
        { ...PARTS[3]!, fate: "goes", line: "The repository goes." },
        { part: "production", id: "Z_LIVE", fate: "let_go", may: ["let_go"], line: "Let go." },
        { part: "setup", fate: "goes", may: [], line: "Setup files go with the application." },
      ],
    }),
  );
  expect(view(nothing).becomes.place).toBe("gone");
  expect(view(nothing).letGo).toEqual(["A Production"]);
  expect(view(nothing).goes).toContain("2 open changes");
  const allStay = view(
    answered(
      planOf({ parts: partsWith({ Z_RYE: { fate: "stays" }, Z_STAGE: { fate: "stays" } }) }),
    ),
  );
  expect(allStay.missing).toBe("Nothing is set to go.");
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | codeStays.every(({ part, may }) => part === "environment" && may.length === 0) → false
it("MN-PLAN-PLACE: A project that outlives its deletion with only what the person cannot let go of stays in the menu, one that keeps code waits under Code, and one a Mate alone leaves stands by the kinds it still holds, a Mate's own Stage not among them; breaks: the page sends a person to look for the project where it is not", () => {
  const mateOnly = [PARTS[0]!];
  expect(view(answered(planOf({ parts: mateOnly }))).becomes.place).toBe("menu");
  expect(view(answered(planOf({ parts: [PARTS[0]!, PARTS[3]!] }))).becomes.place).toBe("git");
  const read = (
    kinds: ReadonlyArray<readonly [string, string]>,
    births: ReadonlyArray<DeletionBirth> = [],
  ) =>
    deletionProjectOf(
      {
        apps: [
          {
            id: "app",
            name: "bakery",
            may: [{ act: "app_deletion" }],
            projects: kinds.map(([projectId, kind]) => ({ projectId, kind })),
            environments: kinds.map(([projectId]) => ({
              tier: "stage",
              target: { kind: "zerops", projectId },
            })),
          },
        ],
      } as unknown as Pick<HqStructure, "can" | "apps">,
      "app",
      { kind: "none" },
      NO_ENVIRONMENTS,
      births,
    )!;
  const own = read([["Z_SPELT", "devstage"]]);
  expect(own.keeps).toEqual([]);
  expect(keptWithoutMate(own).place).toBe("git");
  const beside = read([
    ["Z_SPELT", "devstage"],
    ["Z_STAGE", "stage"],
  ]);
  expect(beside.keeps).toEqual(["Stage"]);
  expect(keptWithoutMate(beside).place).toBe("menu");
  const joined = read([["Z_SPELT", "mate"]], [{ ...birth("Z_SPELT"), adoption: "goes" }]);
  expect(joined.keeps).toEqual(["Zerops project"]);
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | ...(changed ? { moved: true, slid: {}, projectName: "" } : {}), →
it("MN-PLAN-MOVED: When the project changes under the review the page keeps the choices, says so and asks for the slide and the name again; an answer to an earlier question changes nothing, a changed row is slid again, and a choice HQ no longer knows never closes the page nor goes unsaid; breaks: a name typed over one plan starts another", () => {
  const live = { part: "production", id: "Z_LIVE", may: ["stays", "goes"] } as const;
  const chosen = chooseDeletionFate({ ...answered(), projectName: "bakery" }, live, "goes");
  const reviewed = {
    ...deletionAnswered(chosen, chosen.ask, planOf()),
    slid: { "production:Z_LIVE": "said" },
  };
  expect(deletionReviewFor(reviewed, "bakery", "facts")).toBe(reviewed);

  const asking = deletionReviewFor(reviewed, "bakery", "other facts");
  expect(asking.ask).toBe(reviewed.ask + 1);
  expect(view(asking).start).toBeUndefined();
  expect(deletionAnswered(asking, reviewed.ask, planOf())).toBe(asking);
  const same = deletionAnswered(asking, asking.ask, planOf());
  expect([same.moved, same.projectName]).toEqual([false, "bakery"]);
  const moved = deletionAnswered(
    asking,
    asking.ask,
    planOf({ may: { act: "app_deletion", basis: "b9" } }),
  );
  expect(moved).toMatchObject({
    moved: true,
    slid: {},
    projectName: "",
    choices: reviewed.choices,
  });
  expect(deletionPageWords("bakery").moved).toBe(AGAIN);

  const refused = deletionAskedAgain(reviewed, true);
  expect(refused).toMatchObject({ moved: true, slid: {}, projectName: "" });

  const slides = (line: string) =>
    planOf({ parts: partsWith({ Z_LIVE: { fate: "goes", confirm: "slide", line } }) });
  const before = answered(slides("One line."), chosen);
  const says = row(view(before), "Z_LIVE").slide!.says;
  const held = { ...before, slid: { "production:Z_LIVE": says } };
  expect(row(view(held), "Z_LIVE").slide!.confirmed).toBe(true);
  expect(row(view({ ...held, plan: slides("Another.") }), "Z_LIVE").slide!.confirmed).toBe(false);

  const invalid = { invalid: true, words: "Invalid." };
  const two = {
    ...chosen,
    choices: [{ part: "stage", id: "Z_STAGE", fate: "stays" as const }, ...chosen.choices],
  };
  const none = deletionUnanswered(two, two.ask, invalid);
  expect([none.choices, none.moved, none.slid, none.ask]).toEqual([[], true, {}, two.ask + 1]);
  expect(deletionUnanswered(none, none.ask, invalid).failure).toBe("Invalid.");
  expect(deletionReviewFor(reviewed, "bakery after", "facts")).toMatchObject({
    choices: [],
    projectName: "",
  });
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | refused: held.refused === undefined ? held.choices : undefined, → refused: undefined,
it("MN-PLAN-KEPT-BESIDE: When one of two Stages the person kept is gone, the other stays kept under HQ's next plan, which is asked for with it, and choices HQ refuses again are let go; breaks: a Stage the person kept is deleted because somebody removed another", () => {
  const setup = { part: "setup", fate: "stays", may: [], line: "Setup files stay." } as const;
  const keep = (id: string) => ({ part: "stage", id, fate: "stays" as const });
  const invalid = { invalid: true, words: "Invalid." };
  const held = { ...answered(), choices: [keep("Z_GONE"), keep("Z_STAGE")] };
  const asks = deletionUnanswered(held, held.ask, invalid);
  const read = deletionAnswered(asks, asks.ask, planOf({ parts: [...PARTS, setup] }));
  expect([read.choices, read.ask, read.moved]).toEqual([[keep("Z_STAGE")], asks.ask + 1, true]);
  expect(view({ ...read, projectName: "bakery" }).start).toBeUndefined();

  const whole = planOf({ parts: [...PARTS, setup] });
  const settled = deletionAnswered(read, read.ask, whole);
  expect([settled.choices, settled.ask, settled.answered]).toEqual([
    [keep("Z_STAGE")],
    read.ask,
    read.ask,
  ]);
  const again = deletionUnanswered(read, read.ask, invalid);
  const ended = deletionAnswered(again, again.ask, whole);
  expect([ended.choices, ended.ask, ended.answered]).toEqual([[], again.ask, again.ask]);

  // Without the person's choices Production stays, so HQ's plan keeps the code and offers it no fate.
  const live = { part: "production", id: "Z_LIVE", fate: "goes" as const };
  const web = { part: "repo", id: "web", fate: "stays" as const };
  const coded = { ...answered(), choices: [keep("Z_GONE"), live, web] };
  const asked = deletionUnanswered(coded, coded.ask, invalid);
  const between = PARTS.map((part) =>
    part.id === "web" ? { ...part, fate: "stays" as const, may: [] } : part,
  );
  expect(
    deletionAnswered(asked, asked.ask, planOf({ parts: [...between, setup] })).choices,
  ).toEqual([live, web]);
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | basis: basis ?? held.basis, → basis,
it("MN-PLAN-MOVED-HELD: A name typed over one plan is asked for again under another, also where HQ held the deletion between them; breaks: the name typed for one project state deletes the next", () => {
  const typed = {
    ...answered(planOf({ may: { act: "app_deletion", basis: "b1" } })),
    projectName: "bakery",
  };
  const asks = deletionAskedAgain(typed);
  const held = deletionAnswered(
    asks,
    asks.ask,
    planOf({ may: { act: "app_deletion", not: "unread", line: "HQ is still reading." } }),
  );
  const next = deletionAskedAgain(held);
  const other = planOf({ may: { act: "app_deletion", basis: "b2" } });
  expect(deletionAnswered(next, next.ask, other)).toMatchObject({ moved: true, projectName: "" });
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | offer: formOffer(offer), ...askedAgain(input.past) → offer: formOffer(offer), ...askedAgain(undefined)
it("MN-PLAN-AGAIN-PRESSED: Delete again pressed on a deletion that stopped asks with what its first press chose, as the failed page opened afresh does; breaks: Delete again takes the Stage and the code the first press kept", () => {
  const steps = [{ part: "code", deleteRepos: ["web"], state: "pending" }] as const;
  const project = bakery({ steps });
  const form = (past?: string) =>
    deletionPageState({ structureRead: true, project, mate: undefined, past });
  expect(form("op-1")).toMatchObject({ kind: "form", again: "op-1", recorded: steps });
  expect(form()).toMatchObject({ kind: "form", again: undefined, recorded: undefined });
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | (CODE_PARTS.has(part) || !CODE_PARTS.has(choice.part) || choice.fate === "stays") → (CODE_PARTS.has(part) || !CODE_PARTS.has(choice.part))
it("MN-PLAN-KEPT: A repository the person kept stays kept when they change a project's fate, and a part set to go again is slid again; breaks: code somebody asked to keep is deleted", () => {
  const web = { part: "repo", id: "web", may: ["goes", "stays"] } as const;
  const live = { part: "production", id: "Z_LIVE", may: ["stays", "goes"] } as const;
  const kept = { part: "repo", id: "web", fate: "stays" };
  const gone = { part: "production", id: "Z_LIVE", fate: "goes" };
  const slid = { "production:Z_LIVE": "said", "stage:Z_STAGE": "said" };
  const first = {
    ...chooseDeletionFate(chooseDeletionFate(answered(), live, "goes"), web, "stays"),
    slid,
  };
  expect(first.choices).toEqual([gone, kept]);
  const back = chooseDeletionFate(first, live, "stays");
  expect([back.choices, back.slid]).toEqual([[kept], { "stage:Z_STAGE": "said" }]);
  expect(chooseDeletionFate(back, live, "goes").choices).toEqual([kept, gone]);
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | if (held.recorded !== undefined && plan.parts.some(({ part }) => part === "setup")) { → if (held.recorded !== undefined) {
it("MN-PLAN-AGAIN: A deletion that stopped is reviewed again with what its person chose: a Stage and a repository they kept stay, a Production they chose goes, and HQ is asked about exactly that; breaks: Delete again takes what the first press kept", () => {
  const steps = [
    { part: "mate", projectId: "Z_RYE", state: "gone" },
    { part: "production", projectId: "Z_LIVE", state: "deleting" },
    { part: "code", deleteRepos: ["api"], state: "pending" },
  ];
  const asks = deletionReviewFor(undefined, "bakery:op-1", "facts", steps);
  const api = { ...PARTS[3]!, id: "api", name: "api" };
  // HQ names the setup last, and only where it read the whole project.
  const setup = { part: "setup", fate: "stays", may: [], line: "Setup files stay." } as const;
  const whole = (parts = PARTS) => planOf({ parts: [...parts, setup] });
  const read = deletionAnswered(asks, asks.ask, whole([...PARTS, api]));
  expect(read.choices).toEqual([
    { part: "stage", id: "Z_STAGE", fate: "stays" },
    { part: "production", id: "Z_LIVE", fate: "goes" },
    { part: "repo", id: "web", fate: "stays" },
  ]);
  expect([read.ask, read.answered, read.moved]).toEqual([asks.ask + 1, asks.ask, false]);
  expect(view({ ...read, projectName: "bakery" }).start).toBeUndefined();
  const once = deletionAnswered(read, read.ask, whole([...PARTS, api]));
  expect([once.choices, once.ask]).toEqual([read.choices, read.ask]);

  const unread = { act: "app_deletion", not: "unread", line: "HQ is still reading." } as const;
  const waits = deletionAnswered(asks, asks.ask, planOf({ parts: [], may: unread }));
  expect(deletionAnswered(waits, waits.ask, whole()).choices).toHaveLength(3);
  const right = { act: "app_deletion", not: "not_project_admin", line: "Ask an Admin." } as const;
  const held = deletionAnswered(asks, asks.ask, planOf({ parts: PARTS.slice(0, 1), may: right }));
  expect(deletionAnswered(held, held.ask, whole()).choices).toHaveLength(3);

  const kept = deletionReviewFor(undefined, "bakery:op-2", "facts", [
    { part: "kept_production", projectId: "Z_LIVE", state: "deleting" },
  ]);
  const choices = (may: HqDeletionPart["may"]) =>
    deletionAnswered(kept, kept.ask, whole(partsWith({ Z_LIVE: { may } }))).choices;
  const live = (fate: string) => ({ part: "production", id: "Z_LIVE", fate });
  expect(choices(["stays", "let_go"])).toContainEqual(live("let_go"));
  expect(choices(["stays", "goes"])).not.toContainEqual(live("goes"));

  // What the person chose before HQ could read the whole project holds over the first press.
  const stage = { part: "stage", id: "Z_STAGE", may: ["goes", "stays"] } as const;
  const steps3 = [...steps, { part: "stage", projectId: "Z_STAGE", state: "pending" }];
  const early = chooseDeletionFate(
    deletionReviewFor(undefined, "bakery:op-3", "facts", steps3),
    stage,
    "stays",
  );
  expect(deletionAnswered(early, early.ask, whole()).choices).toContainEqual({
    part: "stage",
    id: "Z_STAGE",
    fate: "stays",
  });
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | return named?.includes(id) === true ? [] : [{ part, id, fate: "stays" }]; → return named !== undefined ? [] : [{ part, id, fate: "stays" }];
it("MN-PLAN-AGAIN-NEWCODE: A repository made after a whole deletion stopped stays when it is asked for again; breaks: Delete again deletes code the person never chose to delete", () => {
  const steps = [
    { part: "code", deleteRepos: ["web"], nothingStays: true, state: "pending" },
  ] as const;
  const later = { ...PARTS[3]!, id: "later", name: "later" };
  const setup = { part: "setup", fate: "stays", may: [], line: "Setup files stay." } as const;
  const asks = deletionReviewFor(undefined, "bakery:op-1", "facts", steps);
  const { choices } = deletionAnswered(asks, asks.ask, planOf({ parts: [...PARTS, later, setup] }));
  expect(choices).toContainEqual({ part: "repo", id: "later", fate: "stays" });
  expect(choices).not.toContainEqual({ part: "repo", id: "web", fate: "stays" });
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | review.answered !== review.ask → false
it("MN-PLAN-UNREAD: While HQ has not answered, could not, or says the project cannot be deleted now, the page has no Delete and says HQ's reason; breaks: a person deletes by a plan HQ took back", () => {
  const typed = { ...answered(), projectName: "bakery" };
  const waiting = view(deletionAskedAgain(typed));
  expect([waiting.missing, waiting.start]).toEqual(["Reading what the project holds.", undefined]);
  const again = deletionAskedAgain(typed);
  const failed = view(deletionUnanswered(again, again.ask, { invalid: false, words: "No HQ." }));
  expect([failed.missing, failed.start]).toEqual(["No HQ.", undefined]);
  const held = view({
    ...answered(
      planOf({
        may: { act: "app_deletion", not: "unread", line: "HQ is still reading." },
        summary: "HQ is still reading.",
      }),
    ),
    projectName: "bakery",
  });
  expect([held.missing, held.offered, held.start]).toEqual([
    "HQ is still reading.",
    false,
    undefined,
  ]);
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | projectId === mate.projectId && elsewhere === true → projectId === mate.projectId && elsewhere === undefined
it("MN-MOVEDDELETE: Deleting a Mate another organization has starts its own deletion, says so to HQ, and warns that the code opens only where nothing else of the application stands; breaks: the person is led to the project's deletion, or HQ is asked to delete a project that is no longer here", () => {
  const moved = { projectId: "Z_RYE", kind: "mate", elsewhere: true } as const;
  const last = bakery({ placements: [moved], keeps: [] });
  const beside = bakery({ placements: [moved, { projectId: "Z_STAGE", kind: "stage" }] });
  const offers = [last, beside].map((project) => deletionOffer({ mate: MATE, project }));
  expect(offers).toEqual([
    { kind: "moved-mate", projectId: "Z_RYE", opensCode: true },
    { kind: "moved-mate", projectId: "Z_RYE", opensCode: false },
  ]);
  // One HQ keeps in no application reads the same from its own row.
  const alone = deletionOffer({ mate: { ...MATE, elsewhere: true } });
  expect(alone).toEqual(offers[1]);
  for (const offer of [offers[0]!, alone])
    expect(mateDeletionStart(offer, "org", "op-1")).toEqual({
      kind: "start-mate-deletion",
      orgId: "org",
      id: "op-1",
      projectId: "Z_RYE",
      elsewhere: true,
    });
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | input.opened === true && → false &&
it("MN-DELETE-FORM-STAYS: The form on the page stays while HQ does not say who may delete, and closes once HQ refuses; breaks: a lost connection takes away the form a person is filling in", () => {
  const page = (deleteApp: "unknown" | "refused", opened: boolean) =>
    deletionPageState({
      structureRead: true,
      project: bakery({ deleteApp }),
      mate: undefined,
      opened,
    }).kind;
  expect(page("unknown", false)).toBe("reading");
  expect(page("unknown", true)).toBe("form");
  expect(page("refused", true)).toBe("refused");
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | may.not === "unread" → may.not === "never"
it("MN-PLAN-READ-AGAIN: A plan HQ could not read whole offers to read it again, and one held by something else does not; breaks: the page says to read the project again and has nothing to press", () => {
  const plan = (not: string) =>
    answered(planOf({ may: { act: "app_deletion", not, line: "Read the project again." } }));
  const unread = plan("unread");
  expect(deletionReadFault(unread)).toBe("Read the project again.");
  expect(deletionReadFault(deletionAskedAgain(unread))).toBeNull();
  expect(deletionReadFault(plan("operation_in_flight"))).toBeNull();
  expect(deletionReadFault(answered())).toBeNull();
  const again = deletionAskedAgain(unread);
  expect(
    deletionReadFault(deletionUnanswered(again, again.ask, { invalid: false, words: "No HQ." })),
  ).toBe("No HQ.");
});

// witness: apps/web/src/components/zerops/deletion.logic.ts | held?.answered === held?.ask ? held?.plan?.may : undefined → held?.plan?.may
it("MN-PLAN-HOLD-PASSES: A plan held by a deploy or an open operation is asked again on its own once answered, one held by a missing right is not; breaks: Delete stays grey after the deploy ended until the page is loaded again", () => {
  const plan = (not: string) =>
    answered(planOf({ may: { act: "app_deletion", not, line: "Wait." } }));
  expect(deletionHoldPasses(answered())).toBe(false);
  expect(deletionHoldPasses(plan("project_write_in_flight"))).toBe(true);
  expect(deletionHoldPasses(plan("operation_in_flight"))).toBe(true);
  expect(deletionHoldPasses(deletionAskedAgain(plan("project_write_in_flight")))).toBe(false);
  expect(deletionHoldPasses(plan("not_structure_writer"))).toBe(false);
  expect(deletionHoldPasses(undefined)).toBe(false);
});

const refused = { stage: "refused", reason: "Moved" } as const;
const lost = { stage: "uncertain", next: "ask-owner-again" } as const;

// witness: apps/web/src/zerops/pressAttempt.ts | progress.stage === "refused" → progress.stage==="unsent"
it("MN-DELREFUSED: A refused application or Mate deletion takes a fresh ID while a lost answer keeps its ID", () => {
  for (const id of ["application", "mate"]) {
    expect(refusedStart(refused, id, id)).toBe(true);
    expect(refusedStart(lost, id, id)).toBe(false);
    expect(refusedStart(refused, id, "next")).toBe(false);
  }
});

// witness: apps/web/src/zerops/pressAttempt.ts | if (refusedStart(progress, id, ids.get(key))) ids.delete(key); → if(progress.stage==="done")ids.delete(key);
it("MN-PRODREFUSED: A refused Production removal takes a new ID for the next press", () => {
  const key = removalKey("project", true);
  const ids = new Map([[key, "first"]]);
  forgetRemoval(ids, "project", true, "first", lost);
  forgetRemoval(ids, "project", true, "other", refused);
  expect(ids.get(key)).toBe("first");
  forgetRemoval(ids, "project", true, "first", refused);
  expect(ids.get(key) ?? "next").toBe("next");
});

// witness: apps/web/src/zerops/pressAttempt.ts | held === id → held!==id
it("MN-RENAMEREFUSED: A refused rename can be tried again under a fresh ID with the same name", () => {
  const first = renameAttemptFor(null, "name", undefined, () => "first");
  const next = (progress: typeof lost | typeof refused) =>
    renameAttemptFor(
      refusedStart(progress, first.id, first.id) ? null : first,
      "name",
      undefined,
      () => "next",
    ).id;
  expect([next(lost), next(refused)]).toEqual(["first", "next"]);
});
