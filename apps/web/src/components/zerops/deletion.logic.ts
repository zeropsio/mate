/** Pure decisions for a Mate's or project's deletion and HQ's recorded deletion. */
import {
  asSentence,
  hqOperationOf,
  operationFailureDetails,
  operationFailureWords,
  type AppEnvironmentsRead,
  type HqAppDetailRead,
  type HqOperationStanding,
} from "@t3tools/client-runtime/data";
import type {
  ProjectRepositories,
  RepositoryRole,
} from "@t3tools/client-runtime/data/projections/project";
import type { HqOperation, HqStructure } from "@t3tools/client-runtime/zerops/hq";
import { hqOffer } from "@t3tools/shared/hqOffers";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";

import { PROJECTS_PAGE_NAME } from "./projects/projectsView.logic";
import { deleteMateConfirmed, lastMateGoes } from "./ZeropsDeleteMateDialog.logic";

/** A Stage or a Production of the project, as its deletion weighs it. */
export type DeletionEnvironment =
  | {
      readonly tier: "stage" | "production";
      readonly kind: "zerops";
      readonly projectId: string;
      /** Its Zerops project's name as HQ's structure gives it; `undefined` where it gives none. */
      readonly name: string | undefined;
      /** HQ's `delete_project` for the person: they administer its Zerops project. */
      readonly deletable: boolean;
      /** HQ proves Mate made it (`deleteProjectOnRemoval`): only such a Production may go. */
      readonly madeByMate: boolean;
      /** Another organization has it now: a deletion here only lets it go. */
      readonly elsewhere?: true;
    }
  | {
      readonly tier: "stage" | "production";
      readonly kind: "unavailable";
      readonly projectId: string;
      readonly name: string | undefined;
    };

/** Environment records without a known Zerops project, as HQ's environment reader holds them. */
type DeletionEnvironmentRecord =
  | {
      readonly kind: "git";
      readonly id: string;
      readonly tier: "stage" | "production";
      readonly name: string;
      readonly branch: string;
    }
  | {
      readonly kind: "outside";
      readonly id: string;
      readonly tier: "production";
      readonly name: string;
    }
  | {
      readonly kind: "unread";
      readonly id: string;
      readonly tier: "stage" | "production" | null;
      readonly name: string | null;
      /** HQ's id of it was not read, so no start can name it. */
      readonly unnamed?: true;
    };

/** The project a Delete is about, as HQ's structure holds it for the person. */
export interface DeletionProject {
  readonly appId: string;
  readonly name: string;
  /** HQ's placements in it, each by its kind there and its name. */
  readonly placements: ReadonlyArray<{
    readonly projectId: string;
    readonly kind: string;
    readonly name: string | undefined;
    readonly deletable: boolean;
    /** HQ's deletion of its Mate (`hqOperationOf` its `mate_deletion`); absent: none shown. */
    readonly mateDeletion?: HqOperationStanding;
    /** Another organization has it now: a deletion here only lets it go. */
    readonly elsewhere?: true;
  }>;
  /** The Mates on their way into it. */
  readonly births: ReadonlyArray<DeletionBirth>;
  /**
   * HQ's `delete_app` for the person (an Owner or an Admin of the organization); `unknown` until
   * their live Zerops read decides it, as on a page opened by its address before that read lands.
   */
  readonly deleteApp: "allowed" | "refused" | "unknown";
  readonly environments: ReadonlyArray<DeletionEnvironment>;
  /** Whether HQ supplied environment records for this reader. */
  readonly environmentRecordsRead: boolean;
  readonly environmentRecords: ReadonlyArray<DeletionEnvironmentRecord>;
  /** The tiers of its Stages and Productions Zerops does not list to the person. */
  readonly hidden: ReadonlyArray<"stage" | "production">;
  /** HQ's deletion of it (`hqOperationOf` its `app_deletion`). */
  readonly deletion: HqOperationStanding;
  /** That deletion's parts in run order, as HQ's navigation names them; absent: none named. */
  readonly steps?: HqOperation["steps"];
}

/** A Mate on its way into the project, as HQ's structure holds it. */
export interface DeletionBirth {
  readonly id: string;
  /** Its project, once it has one. */
  readonly projectId: string | null;
  /** The Mate's name its plan carries; absent where HQ's plan is unreadable. */
  readonly name: string | undefined;
  /** The Zerops project's name its plan carries, which HQ's deletion names its part by. */
  readonly projectName: string | undefined;
  /**
   * An adoption of an existing Zerops project under way: the Mate goes, that project stays. `held`
   * while HQ still sets it up and would refuse its Delete. Absent for a birth.
   */
  readonly adoption?: "goes" | "held";
}

export type DeletionFacts = { readonly past?: string | undefined } & (
  | {
      /** `elsewhere`: another organization has its project. */
      readonly mate: {
        readonly projectId: string;
        readonly name: string;
        readonly elsewhere?: true | undefined;
      };
      readonly project?: DeletionProject | undefined;
    }
  | {
      readonly mate?:
        | {
            readonly projectId: string;
            readonly name: string;
            readonly elsewhere?: true | undefined;
          }
        | undefined;
      readonly project: DeletionProject;
    }
);

/** Which surface a Delete opens. */
export type DeletionOffer =
  | { readonly kind: "mate"; readonly projectId: string; readonly stays: string | undefined }
  | { readonly kind: "last-mate-only"; readonly projectId: string; readonly stays: string }
  /**
   * The Mate alone, another organization having its project: nothing of it is deleted there.
   * `opensCode`: nothing else stands in the application, so its code opens to everyone here.
   */
  | { readonly kind: "moved-mate"; readonly projectId: string; readonly opensCode: boolean }
  | { readonly kind: "project"; readonly appId: string; readonly mate?: DeletionFacts["mate"] }
  | {
      readonly kind: "standing";
      readonly deletion: Extract<HqOperationStanding, { kind: "going" | "waiting" | "failed" }>;
    };

const MATE_KINDS: ReadonlySet<string> = new Set(["mate", "devstage"]);

/** A part another organization has, as the application's deletion says it. */
const MOVED_PART_GOES =
  "Goes from this organization. Nothing is deleted in the organization that has it now.";

/** Other Mates and births, excluding the Mate this page names. */
function otherHolders(project: DeletionProject, projectId: string | undefined) {
  return {
    placements: project.placements.filter(
      (placement) => MATE_KINDS.has(placement.kind) && placement.projectId !== projectId,
    ),
    births: project.births.filter((birth) => birth.projectId !== projectId),
  };
}

/** One Mate the project's deletion takes, by its row id: its project, or its birth while it has none. */
interface DeletionMate {
  readonly id: string;
  readonly name: string;
  readonly services?: number | undefined;
  /** HQ's deletion of it shown now: one that runs is not started again. */
  readonly deletion: HqOperationStanding;
  /**
   * Whether HQ holds it as a live Mate, which the project's deletion names among its Mates; one
   * still being set up it names by its birth.
   */
  readonly live: boolean;
  /** Another organization has its project now (`DeletionProject.placements`). */
  readonly elsewhere?: true;
  readonly adoption?: DeletionBirth["adoption"];
}

const NO_DELETION: HqOperationStanding = { kind: "none" };

/** Each Mate's name by its project id, as its row names it (`mateRow.name`). */
export type DeletionMateNames = Readonly<Record<string, { readonly name: string }>>;

/**
 * Every Mate that works on the project: the page's own first, then its placements, each by the name
 * its row gives it (`names`), then births.
 */
function matesInProject(
  project: DeletionProject,
  mate:
    | { readonly projectId: string; readonly name: string; readonly services?: number | undefined }
    | undefined,
  names: DeletionMateNames,
): ReadonlyArray<DeletionMate> {
  const mates: DeletionMate[] = [];
  const seen = new Set<string>();
  const placementOf = (projectId: string) =>
    project.placements.find(
      (placement) => MATE_KINDS.has(placement.kind) && placement.projectId === projectId,
    );
  const birthOf = (projectId: string) =>
    project.births.find((birth) => birth.projectId === projectId);
  const add = (entry: DeletionMate) => {
    if (seen.has(entry.id)) return;
    seen.add(entry.id);
    mates.push(entry);
  };
  const ofBirth = (birth: DeletionBirth, name: string): DeletionMate => ({
    id: birth.projectId ?? `birth:${birth.id}`,
    name,
    deletion: NO_DELETION,
    live: false,
    ...(birth.adoption === undefined ? {} : { adoption: birth.adoption }),
  });
  // An adopted project is placed as a Mate before its setup ends; until then it is the adoption's.
  const adoptionOf = (projectId: string) => {
    const birth = birthOf(projectId);
    return birth?.adoption === undefined ? undefined : birth;
  };
  if (mate !== undefined) {
    const birth =
      placementOf(mate.projectId) === undefined
        ? birthOf(mate.projectId)
        : adoptionOf(mate.projectId);
    const placed = placementOf(mate.projectId);
    add({
      ...(birth === undefined
        ? {
            id: mate.projectId,
            name: mate.name,
            deletion: placed?.mateDeletion ?? NO_DELETION,
            live: true,
            ...(placed?.elsewhere === true ? { elsewhere: true as const } : {}),
          }
        : ofBirth(birth, mate.name)),
      services: mate.services,
    });
  }
  for (const placement of project.placements)
    if (MATE_KINDS.has(placement.kind)) {
      const adoption = adoptionOf(placement.projectId);
      const name = names[placement.projectId]?.name ?? adoption?.name ?? "A Mate";
      add(
        adoption === undefined
          ? {
              id: placement.projectId,
              name,
              deletion: placement.mateDeletion ?? NO_DELETION,
              live: true,
              ...(placement.elsewhere === true ? { elsewhere: true as const } : {}),
            }
          : ofBirth(adoption, name),
      );
    }
  for (const birth of project.births) add(ofBirth(birth, birth.name ?? "A Mate being set up"));
  return mates;
}

/** A Mate goes alone when another Mate or birth stands, or the reader cannot delete the project. */
export function deletionOffer(facts: DeletionFacts): DeletionOffer {
  const { project } = facts;
  const mate =
    facts.mate !== undefined &&
    (project === undefined ||
      project.placements.some(
        (placement) =>
          MATE_KINDS.has(placement.kind) && placement.projectId === facts.mate?.projectId,
      ) ||
      project.births.some((birth) => birth.projectId === facts.mate?.projectId))
      ? facts.mate
      : undefined;
  // In no application there is no code to open.
  if (project === undefined && facts.mate?.elsewhere === true)
    return { kind: "moved-mate", projectId: facts.mate.projectId, opensCode: false };
  if (project === undefined)
    return { kind: "mate", projectId: facts.mate!.projectId, stays: undefined };
  const { deletion } = project;
  if (deletion.kind === "going" || deletion.kind === "waiting")
    return { kind: "standing", deletion };
  if (mate !== undefined) {
    const moved = project.placements.find(
      ({ projectId, elsewhere }) => projectId === mate.projectId && elsewhere === true,
    );
    if (moved !== undefined)
      return {
        kind: "moved-mate",
        projectId: mate.projectId,
        opensCode:
          project.births.length === 0 &&
          project.hidden.length === 0 &&
          project.placements.every(({ projectId }) => projectId === mate.projectId) &&
          project.environments.every(({ projectId }) => projectId === mate.projectId),
      };
    const { placements: others, births } = otherHolders(project, mate.projectId);
    if (others.length > 0 || births.length > 0) {
      return {
        kind: "mate",
        projectId: mate.projectId,
        stays: `${project.name} stays, with its code and its other Mates.`,
      };
    }
    if (project.deleteApp !== "allowed") {
      const review = deletionReview({
        project,
        mate,
        holdings: undefined,
        choice: everythingStays(project),
      });
      return {
        kind: "last-mate-only",
        projectId: mate.projectId,
        stays: `${mate.name} is the last Mate of ${project.name}. ${project.name} stays, with ${listWords(["its code", ...review.mateStaysParts])}: only an Owner or an Admin can delete a project.`,
      };
    }
  }
  if (deletion.kind === "failed" && deletion.id !== facts.past)
    return { kind: "standing", deletion };
  return { kind: "project", appId: project.appId, ...(mate === undefined ? {} : { mate }) };
}

const DELETE_PROJECT_WHO = "Only an Owner or an Admin can delete a project.";

/** The Mate named by a failed deletion's start, or the Mate the page's address names. */
export function deletionPageMate(input: {
  readonly project: DeletionProject | undefined;
  readonly address: string | undefined;
}): string | undefined {
  const { project, address } = input;
  if (project?.deletion.kind !== "failed") return address;
  const mate = project.steps?.find(
    ({ part, projectId }) => part === "mate" && projectId !== undefined,
  );
  return mate?.projectId ?? address;
}

/**
 * The page renders this answer, including an existing operation for every reader. The page deletes
 * the project with every Mate in it, so other Mates never close it: only who may delete it does.
 */
export function deletionPageState(input: {
  readonly structureRead: boolean;
  /** Zerops' list of the person's projects is still being read: a name it lacks says nothing yet. */
  readonly rosterReading?: boolean;
  readonly project: DeletionProject | undefined;
  /** The Mate in the address, absent for a project's own Delete. */
  readonly mate: { readonly projectId: string; readonly name: string } | undefined;
  /** The Mate named by a failed operation, or by the address otherwise. */
  readonly formMate?: DeletionFacts["mate"];
  readonly past?: string | undefined;
}):
  | { readonly kind: "reading" }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly project: DeletionProject; readonly line: string }
  | {
      readonly kind: "standing";
      readonly project: DeletionProject;
      readonly offer: Extract<DeletionOffer, { kind: "standing" }>;
    }
  | {
      readonly kind: "form";
      readonly project: DeletionProject;
      readonly offer: Extract<DeletionOffer, { kind: "project" }>;
      readonly failedDeletion?: Extract<HqOperationStanding, { kind: "failed" }> | undefined;
    } {
  if (!input.structureRead) return { kind: "reading" };
  if (input.project === undefined) return { kind: "gone" };
  const project = input.project;
  const pageMate = [input.formMate, input.mate].find(
    (named) =>
      named !== undefined &&
      (project.placements.some(
        (placement) => MATE_KINDS.has(placement.kind) && placement.projectId === named.projectId,
      ) ||
        project.births.some((birth) => birth.projectId === named.projectId)),
  );
  const formOffer = (offer: Extract<DeletionOffer, { kind: "project" }>) =>
    pageMate === undefined ? offer : { ...offer, mate: pageMate };
  const offer = deletionOffer({ project, past: input.past });
  if (offer.kind === "standing") {
    const decides = offer.deletion.kind === "failed" && !offer.deletion.again;
    // Whether this reader may delete it again is not decided yet: neither form nor refusal.
    if (decides && project.deleteApp === "unknown") return { kind: "reading" };
    if (decides && project.deleteApp === "allowed") {
      const fresh = deletionOffer({ project, past: offer.deletion.id });
      if (fresh.kind === "project")
        return {
          kind: "form",
          project,
          offer: formOffer(fresh),
          failedDeletion: offer.deletion,
        };
    }
    return { kind: "standing", project, offer };
  }
  // Who may delete it is not decided yet: the page waits rather than refuse an Owner on a guess.
  if (project.deleteApp === "unknown") return { kind: "reading" };
  if (offer.kind !== "project" || project.deleteApp === "refused")
    return { kind: "refused", project, line: DELETE_PROJECT_WHO };
  // Only a finished read makes a nameless Stage one the person has no access to.
  if (
    input.rosterReading === true &&
    project.environments.some(({ kind, name }) => kind === "zerops" && name === undefined)
  )
    return { kind: "reading" };
  return { kind: "form", project, offer: formOffer(offer) };
}

/**
 * HQ's structure of the project, as `deletionOffer` reads it, with its births as the person's
 * shared births answer them (`appBirthsOf`); `undefined` where it holds none.
 */
export function deletionProjectOf(
  structure: Pick<HqStructure, "can" | "apps"> | null | undefined,
  appId: string | undefined,
  deletion: HqOperationStanding,
  read: AppEnvironmentsRead,
  births: ReadonlyArray<DeletionBirth>,
): DeletionProject | undefined {
  const app = structure?.apps.find(({ id }) => id === appId);
  if (app === undefined) return undefined;
  const named = new Map(app.projects.map((project) => [project.projectId, project.name]));
  // A Stage a Mate works in is that Mate's own project: its row and its deletion are the Mate's.
  const mates = new Set(
    app.projects.flatMap(({ kind, projectId }) => (MATE_KINDS.has(kind) ? [projectId] : [])),
  );
  const represented = new Set<string>(
    (app.environments ?? []).flatMap(({ target }) =>
      target.kind === "zerops" ? [target.projectId] : [],
    ),
  );
  const hidden = new Set((app.hiddenEnvironments ?? []).map(({ id }) => id));
  const unavailable = app.projects.flatMap(({ kind, projectId, name }): DeletionEnvironment[] =>
    (kind === "stage" || kind === "production") &&
    !represented.has(projectId) &&
    !hidden.has(projectId)
      ? [{ tier: kind, kind: "unavailable" as const, projectId, name }]
      : [],
  );
  return {
    appId: app.id,
    name: app.name,
    placements: app.projects.map(({ projectId, kind, name, can, operation, mate }) => ({
      projectId,
      kind,
      name,
      deletable: hqOffer(can, "delete_project").kind === "allowed",
      ...(MATE_KINDS.has(kind) ? { mateDeletion: hqOperationOf(operation, "mate_deletion") } : {}),
      ...(mate?.elsewhereSince === undefined ? {} : { elsewhere: true as const }),
    })),
    births: [...births],
    deleteApp: hqOffer(structure?.can, "delete_app").kind,
    environments: [
      ...(app.environments ?? []).flatMap((environment): DeletionEnvironment[] => {
        const target = environment.target;
        return target.kind === "git" || mates.has(target.projectId)
          ? []
          : [
              {
                tier: environment.tier,
                kind: "zerops",
                projectId: target.projectId,
                name: named.get(target.projectId),
                deletable: hqOffer(environment.can, "delete_project").kind === "allowed",
                madeByMate: environment.deleteProjectOnRemoval === true,
                ...(environment.elsewhereSince === undefined ? {} : { elsewhere: true as const }),
              },
            ];
      }),
      ...unavailable,
    ],
    environmentRecordsRead: read.environments !== undefined,
    environmentRecords: [
      ...(read.environments ?? []).flatMap((environment): DeletionEnvironmentRecord[] =>
        environment.target.kind === "git"
          ? [
              {
                kind: "git",
                id: environment.id,
                tier: environment.tier,
                name: environment.name,
                branch: environment.target.branch,
              },
            ]
          : [],
      ),
      ...(read.outside === undefined
        ? []
        : [
            {
              kind: "outside" as const,
              id: read.outside.id,
              tier: read.outside.tier,
              name: read.outside.name,
            },
          ]),
      ...read.unread.map((environment, index): DeletionEnvironmentRecord => ({
        kind: "unread",
        id: environment.id ?? `unread:${String(index)}`,
        ...(environment.id === null ? { unnamed: true as const } : {}),
        tier: environment.tier,
        name: environment.name,
      })),
    ],
    hidden: (app.hiddenEnvironments ?? []).map((hidden) => hidden.tier),
    deletion,
    ...(app.operation?.steps === undefined ? {} : { steps: app.operation.steps }),
  };
}

/** What HQ holds of the project. */
export interface ApplicationHoldings {
  readonly repos: ReadonlyArray<{
    readonly name: string;
    readonly role: RepositoryRole;
    readonly canKeep: boolean;
    /** What a start says of the one it deletes: HQ leaves another of its name. */
    readonly createdAt?: string;
  }>;
  readonly openChanges: number;
}

/** Every repository the project's door lists, with its role, and the open changes on them. */
export function applicationHoldings(
  repositories: ProjectRepositories["all"],
  openChanges: HqAppDetailRead["openChanges"],
): ApplicationHoldings | undefined {
  if (repositories === undefined || openChanges === undefined) return undefined;
  return {
    repos: repositories.map((repo) => ({
      name: repo.name,
      role: repo.role,
      canKeep: repo.canKeep?.allow === true,
      ...(repo.createdAt === undefined ? {} : { createdAt: repo.createdAt }),
    })),
    openChanges: openChanges.length,
  };
}

/**
 * What the page's *Code* part shows: the holdings once both reads answered, HQ's reason where its
 * application read failed or was refused, and *Reading* only while neither has answered. A refused
 * read is an answer: the page never waits on it.
 */
export function deletionCodeRead(
  holdings: ApplicationHoldings | undefined,
  failure: string | undefined,
):
  | { readonly kind: "read"; readonly holdings: ApplicationHoldings }
  | { readonly kind: "failed"; readonly reason: string }
  | { readonly kind: "reading" } {
  if (holdings !== undefined) return { kind: "read", holdings };
  if (failure !== undefined) return { kind: "failed", reason: failure };
  return { kind: "reading" };
}

export interface DeletionChoice {
  readonly fates: Readonly<Record<string, "goes" | "stays">>;
  readonly repoFates: Readonly<Record<string, "goes" | "stays">>;
  readonly slid: Readonly<Record<string, boolean>>;
  readonly projectName: string;
  /** A stopped operation's code selection, including repositories read after the form opens. */
  readonly codeAgain?: {
    readonly nothingStays: boolean;
    readonly deleteRepos: ReadonlyArray<string>;
  };
}

export interface DeletionRow {
  readonly kind: "mate" | "plain" | "stage" | "production" | "environment" | "code" | "setup";
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly fate: "goes" | "stays";
  readonly switchable: boolean;
  readonly line: string;
  readonly summary: string;
  readonly slide?: {
    /** What it deletes, whole, for a screen reader. */
    readonly label: string;
    /** The words on its track, which stands under the part's name: its kind, never cut on a phone. */
    readonly words: string;
    readonly confirmedLabel: string;
    readonly missing: string;
    readonly confirmed: boolean;
  };
  readonly warning?: string;
}

type DeletionStartBody =
  | {
      readonly kind: "start-mate-deletion";
      readonly projectId: string;
      readonly keptGit?: "keep";
      /** The person was told another organization has its project, which HQ then leaves alone. */
      readonly elsewhere?: true;
    }
  | {
      readonly kind: "start-app-deletion";
      readonly appId: string;
      readonly stages: ReadonlyArray<string>;
      readonly mates?: ReadonlyArray<string>;
      readonly plains?: ReadonlyArray<string>;
      readonly productions?: ReadonlyArray<string>;
      /** Everything goes, as this review said; without it HQ keeps whatever the start does not name. */
      readonly nothingStays?: true;
      /** The code repositories that go. */
      readonly deleteRepos?: ReadonlyArray<string>;
      /** When each of them was made, as the review showed it. */
      readonly seenRepos?: Readonly<Record<string, string>>;
      /** The records of environments without a Zerops project that go, by HQ's environment id. */
      readonly deleteEnvironments?: ReadonlyArray<string>;
      /** Every Mate still being set up, by its birth: HQ refuses the start over one it does not name. */
      readonly openBirths?: ReadonlyArray<string>;
      readonly names?: Readonly<Record<string, string>>;
    };

/** Start with all project parts staying, as the Mate's own deletion does. */
export function everythingStays(project: DeletionProject): DeletionChoice {
  const ids = [
    ...project.placements
      .filter((placement) => placement.kind === "plain")
      .map((placement) => placement.projectId),
    ...project.environments.flatMap((environment) =>
      environment.kind === "zerops" ? [environment.projectId] : [],
    ),
  ];
  return {
    fates: Object.fromEntries(ids.map((id) => [id, "stays"])),
    repoFates: {},
    slid: {},
    projectName: "",
  };
}

/** Project ids and repository names are independent namespaces. */
export function chooseDeletionFate(
  choice: DeletionChoice,
  row: DeletionRow,
  fate: "goes" | "stays",
): DeletionChoice {
  if (row.kind === "code" || row.kind === "setup")
    return { ...choice, repoFates: { ...choice.repoFates, [row.id]: fate } };
  const slid = { ...choice.slid };
  if (fate === "stays") delete slid[row.id];
  return { ...choice, fates: { ...choice.fates, [row.id]: fate }, slid };
}

/** A failed deletion's recorded steps are the only source of its next choice. */
export function deletionChoiceAgain(
  project: DeletionProject,
  holdings: ApplicationHoldings | undefined,
): DeletionChoice {
  const steps: NonNullable<DeletionProject["steps"]> = project.steps ?? [];
  const named = new Set(
    steps.flatMap((step) => (step.projectId === undefined ? [] : [step.projectId])),
  );
  const code = steps.find((step) => step.part === "code");
  const deleteRepos = code?.deleteRepos ?? [];
  const choice = everythingStays(project);
  const fates: Record<string, "goes" | "stays"> = { ...choice.fates };
  for (const id of Object.keys(fates)) fates[id] = named.has(id) ? "goes" : "stays";
  const repoFates = Object.fromEntries(
    (holdings?.repos ?? []).map((repo) => [
      repo.name,
      (repo.role === "setup" ? code?.nothingStays === true : deleteRepos.includes(repo.name))
        ? ("goes" as const)
        : ("stays" as const),
    ]),
  );
  return {
    fates,
    repoFates,
    slid: {},
    projectName: "",
    codeAgain: { nothingStays: code?.nothingStays === true, deleteRepos },
  };
}

/** One answer for every row, the result, the holds and the exact start. */
export function deletionReview(input: {
  readonly project: DeletionProject;
  readonly mate?:
    | { readonly projectId: string; readonly name: string; readonly services?: number | undefined }
    | undefined;
  /** The names its Mate rows show; a review read only for what stays names none. */
  readonly mateNames?: DeletionMateNames;
  readonly holdings: ApplicationHoldings | undefined;
  readonly choice: DeletionChoice;
}) {
  const { project, mate, holdings, choice } = input;
  const rows: DeletionRow[] = [];
  const mates = matesInProject(project, mate, input.mateNames ?? {});
  /**
   * An adoption's Zerops project beside its Mate: `stays` in the application once HQ placed it as a
   * Mate; until then it is what its plain row says (`goes` when chosen), or in no application yet.
   */
  const joinedOf = (each: DeletionMate): "stays" | "goes" | "outside" => {
    const kinds = project.placements.filter((placement) => placement.projectId === each.id);
    if (kinds.some((placement) => MATE_KINDS.has(placement.kind))) return "stays";
    return kinds.some(
      (placement) =>
        placement.kind === "plain" &&
        placement.deletable &&
        placement.name?.trim() &&
        choice.fates[placement.projectId] === "goes",
    )
      ? "goes"
      : "outside";
  };
  for (const each of mates)
    rows.push({
      kind: "mate",
      id: each.id,
      title: each.name,
      badge: "Mate",
      fate: "goes",
      switchable: false,
      line:
        each.elsewhere === true
          ? MOVED_PART_GOES
          : each.adoption !== undefined
            ? `Goes first, with what its setup made.${joinedOf(each) === "goes" ? "" : " The Zerops project it joined stays."}`
            : `Goes first, with its conversations and its workspace in Platform${each.services === undefined || each.services === 0 ? "" : oneOrMany(each.services, " and its 1 service", ` and its ${String(each.services)} services`)}`,
      summary:
        each.elsewhere === true
          ? `${each.name}, only in this organization`
          : each.adoption !== undefined
            ? joinedOf(each) === "goes"
              ? `${each.name}, with what its setup made`
              : `${each.name}, but not the Zerops project it joined`
            : lastMateGoes(each.name, each.services),
    });
  // HQ's one deletion of the project deletes every live Mate it names first, in its own job, and
  // then every Mate still being born, each by its birth: the page's own Mate first, then the others. A Mate HQ
  // already deletes and an adoption under way are not named: HQ waits for the first and starts the
  // second's own Delete in the same write.
  const named = mates.filter((each) => each.live && each.deletion.kind !== "going");
  const last = named[0];
  // HQ keeps setup files on their own only with the last Mate's own deletion: the application's names
  // the repositories it keeps, and setup is none of them.
  const oneMate = named.length === 1 && mates.every((each) => each.live);
  const addPart = (part: {
    kind: "plain" | "stage" | "production";
    id: string;
    name: string | undefined;
    deletable: boolean;
    madeByMate: boolean;
    unavailable?: boolean;
    elsewhere?: boolean;
  }) => {
    const { kind, id, deletable, madeByMate } = part;
    const elsewhere = part.elsewhere === true;
    const name = part.name?.trim() ? part.name : undefined;
    const badge = kind === "plain" ? "Zerops project" : kind === "stage" ? "Stage" : "Production";
    const title =
      name === undefined
        ? kind === "plain"
          ? "A Zerops project"
          : kind === "stage"
            ? "A Stage"
            : "A Production"
        : `${badge} ${name}`;
    const switchable =
      !part.unavailable &&
      (kind === "production" && !madeByMate
        ? true
        : deletable && (elsewhere || name !== undefined));
    const defaultFate = (kind === "stage" || elsewhere) && switchable ? "goes" : "stays";
    const fate = switchable ? (choice.fates[id] ?? defaultFate) : "stays";
    const needsSlide =
      fate === "goes" &&
      !elsewhere &&
      name !== undefined &&
      (kind === "plain" || (kind === "production" && madeByMate));
    const letsGo = !elsewhere && kind === "production" && !madeByMate && fate === "goes";
    const line = part.unavailable
      ? "Details unavailable; it stays in this project."
      : elsewhere && (fate === "goes" || !switchable)
        ? fate === "goes"
          ? MOVED_PART_GOES
          : "Another organization has it now."
        : !switchable
          ? name === undefined
            ? "You have no access to it."
            : "You are not an Admin of it."
          : letsGo
            ? "Leaves this project. It keeps running in Platform: Mate did not make it."
            : fate === "stays"
              ? kind === "stage"
                ? "Stays in this project"
                : "Stays in this project and keeps running"
              : kind === "production"
                ? "Goes from Zerops, with its services and data"
                : "Goes from Zerops, with everything in it";
    const summary =
      fate === "stays"
        ? title
        : elsewhere
          ? `${title}, only in this organization`
          : letsGo
            ? `${title} stays in Platform and keeps running. Mate lets go of it.`
            : `${title} ${line.charAt(0).toLowerCase()}${line.slice(1)}`;
    rows.push({
      kind,
      id,
      title,
      badge,
      fate,
      switchable,
      line,
      summary,
      ...(needsSlide
        ? {
            slide: {
              label: `Slide to delete ${title}`,
              words: `Slide to delete ${badge}`,
              confirmedLabel: `Goes: ${badge}`,
              missing: `Slide ${title} to confirm it goes.`,
              confirmed: choice.slid[id] === true,
            },
          }
        : {}),
      ...(needsSlide && kind === "production" && name !== undefined
        ? { warning: productionDeletionWords(name).warning }
        : {}),
    });
  };
  for (const plain of project.placements.filter((placement) => placement.kind === "plain"))
    addPart({
      kind: "plain",
      id: plain.projectId,
      name: plain.name,
      deletable: plain.deletable,
      madeByMate: false,
    });
  for (const tier of ["stage", "production"] as const) {
    for (const env of project.environments)
      if (env.tier === tier)
        addPart({
          kind: tier,
          id: env.projectId,
          name: env.name,
          deletable: env.kind === "zerops" && env.deletable,
          madeByMate: env.kind === "unavailable" || env.madeByMate,
          unavailable: env.kind === "unavailable",
          elsewhere: env.kind === "zerops" && env.elsewhere === true,
        });
    const hiddenParts: DeletionProject["hidden"] = project.hidden;
    hiddenParts.forEach((hidden, index) => {
      if (hidden === tier)
        addPart({
          kind: tier,
          id: `hidden:${tier}:${String(index)}`,
          name: undefined,
          deletable: false,
          madeByMate: true,
        });
    });
  }
  const parts = rows.filter(
    (row) => row.kind === "plain" || row.kind === "stage" || row.kind === "production",
  );
  const joined = mates.some((each) => each.adoption !== undefined && joinedOf(each) === "stays");
  const partStays = joined || parts.some((row) => row.fate === "stays");
  const repos = holdings?.repos.filter((repo) => repo.role !== "setup") ?? [];
  for (const repo of repos) {
    const switchable = !partStays && repo.canKeep;
    const recorded = choice.codeAgain;
    const defaultFate =
      recorded !== undefined && !recorded.deleteRepos.includes(repo.name) ? "stays" : "goes";
    const chosenFate = Object.hasOwn(choice.repoFates, repo.name)
      ? choice.repoFates[repo.name]
      : undefined;
    const fate = partStays ? "stays" : switchable ? (chosenFate ?? defaultFate) : "goes";
    rows.push({
      kind: "code",
      id: repo.name,
      title: repo.name,
      badge: repo.role === "utility" ? "Utility copy" : "Repository",
      fate,
      switchable,
      line: partStays
        ? "Stays while the project keeps something in Platform."
        : fate === "goes"
          ? "Goes with its history and branches"
          : "Stays, with its history and branches",
      summary:
        fate === "goes" ? `Repository ${repo.name}, with its history` : `Repository ${repo.name}`,
    });
  }
  // A record whose id was not read cannot be named, so HQ keeps it, and the project's entry with it.
  const recordUnnamed =
    !project.environmentRecordsRead ||
    project.environmentRecords.some((record) => "unnamed" in record);
  if (holdings?.repos.some((repo) => repo.role === "setup")) {
    const repoStays =
      recordUnnamed || rows.some((row) => row.kind === "code" && row.fate === "stays");
    const switchable = oneMate && parts.length === 0 && repos.length === 0;
    const recorded = choice.codeAgain;
    const defaultFate = recorded !== undefined && !recorded.nothingStays ? "stays" : "goes";
    const chosenFate = Object.hasOwn(choice.repoFates, RECIPE_REPO)
      ? choice.repoFates[RECIPE_REPO]
      : undefined;
    const fate =
      partStays || repoStays ? "stays" : switchable ? (chosenFate ?? defaultFate) : "goes";
    rows.push({
      kind: "setup",
      id: RECIPE_REPO,
      title: "Setup files",
      badge: "Setup files",
      fate,
      switchable,
      line:
        fate === "stays"
          ? "Stay with the project."
          : "Go with the project: they describe its Stages and Productions",
      summary: "Its setup files",
    });
  }
  const stayedParts = parts.filter((row) => row.fate === "stays");
  const keptKinds = [
    ...(joined || stayedParts.some((row) => row.kind === "plain") ? ["Zerops project"] : []),
    ...(stayedParts.some((row) => row.kind === "stage") ? ["Stage"] : []),
    ...(stayedParts.some((row) => row.kind === "production") ? ["Production"] : []),
  ];
  const codeStays = rows.some(
    (row) => (row.kind === "code" || row.kind === "setup") && row.fate === "stays",
  );
  // These records leave only when HQ runs the application's final code step. A Mate-only
  // deletion, or an application deletion that leaves a Zerops project, does not run it.
  const actionGone = rows.filter((row) => row.fate === "goes");
  const matesAlone = mates.length > 0 && actionGone.every((row) => row.kind === "mate");
  const onlyMates = matesAlone && (partStays || codeStays);
  // One Mate alone goes by its own deletion, which keeps the records; several, or one beside a Mate
  // being born, go in the application's deletion, whose code step takes them where no project stays.
  const mateOnly = onlyMates && last !== undefined && oneMate;
  const recordsStay = partStays || mateOnly || (holdings === undefined && matesAlone);
  const recordRows: DeletionRow[] = project.environmentRecords.map((record) => {
    const stays = recordsStay || "unnamed" in record;
    const tier =
      record.tier === "stage"
        ? "Stage"
        : record.tier === "production"
          ? "Production"
          : "environment";
    const title =
      record.kind === "unread"
        ? `Unread ${tier} record${record.name === null ? "" : ` ${record.name}`}`
        : record.kind === "git"
          ? `${tier} ${record.name} on Git branch ${record.branch}`
          : `Outside Production ${record.name}`;
    const line =
      record.kind === "unread"
        ? `Details unavailable; it may already be listed above. Its record ${stays ? "stays" : "leaves Mate"}.`
        : stays
          ? "Its record stays in this project."
          : record.kind === "git"
            ? "Its record leaves Mate. Its Git branch is not touched."
            : "Its record leaves Mate. What runs outside Mate is not touched.";
    return {
      kind: "environment",
      id: record.id,
      title,
      badge: tier === "environment" ? "Environment" : tier,
      fate: stays ? "stays" : "goes",
      switchable: false,
      line,
      summary: stays ? title : `${title}. ${line}`,
    };
  });
  const firstCode = rows.findIndex((row) => row.kind === "code" || row.kind === "setup");
  rows.splice(firstCode < 0 ? rows.length : firstCode, 0, ...recordRows);
  const mateStaysParts = [...keptKinds];
  if (recordsStay) {
    for (const record of project.environmentRecords) {
      const name =
        record.tier === "stage" ? "Stage" : record.tier === "production" ? "Production" : undefined;
      if (name !== undefined && !mateStaysParts.includes(name)) mateStaysParts.push(name);
    }
  }
  const place: "menu" | "git" | "gone" = partStays
    ? "menu"
    : codeStays || recordUnnamed || holdings === undefined
      ? "git"
      : "gone";
  const becomes = {
    place,
    parts: keptKinds,
    line:
      place === "menu"
        ? `It stays in the menu with its ${listWords(keptKinds)}; Delete… in its Project settings deletes the rest any time.`
        : place === "git"
          ? "It leaves the menu and waits under Code, Kept code: add a Mate to it or delete it there any time."
          : "Nothing of it stays. This can't be undone.",
  };
  const gone = rows.filter((row) => row.fate === "goes");
  const goneRepos = gone.filter((row) => row.kind === "code" || row.kind === "setup");
  const stays = rows.filter((row) => row.fate === "stays").map((row) => row.summary);
  stays.push("Anything on GitHub");
  const goes = holdings === undefined ? undefined : gone.map((row) => row.summary);
  if (
    goes !== undefined &&
    holdings !== undefined &&
    holdings.openChanges > 0 &&
    goneRepos.length > 0
  )
    goes.push(
      goneRepos.length === holdings.repos.length
        ? `${String(holdings.openChanges)} open change${oneOrMany(holdings.openChanges, "", "s")}`
        : "Open changes in the repositories that go",
    );
  const asked = gone.find((row) => row.slide !== undefined && !row.slide.confirmed);
  const busy = mates.find((each) => each.adoption === "held");
  const missing =
    busy !== undefined
      ? `${busy.name} is being set up. Delete opens once it is done.`
      : holdings === undefined
        ? "Reading what the project holds."
        : actionGone.length === 0 && place !== "gone"
          ? "Nothing is set to go."
          : asked?.slide !== undefined
            ? asked.slide.missing
            : null;
  const names = Object.fromEntries(
    [
      ...project.births.flatMap(({ projectId, projectName }) =>
        projectId === null ? [] : [{ projectId, name: projectName }],
      ),
      ...project.placements,
      ...project.environments.flatMap((env) => (env.kind === "zerops" ? [env] : [])),
    ].flatMap(({ projectId, name }) => {
      const trimmed = name?.trim();
      return trimmed !== undefined && trimmed.length > 0 && trimmed.length <= 100
        ? [[projectId, trimmed]]
        : [];
    }),
  );
  const selected = (kind: DeletionRow["kind"]) =>
    gone.filter((row) => row.kind === kind).map((row) => row.id);
  const plains = selected("plain"),
    stages = selected("stage"),
    productions = selected("production");
  // Only what goes is said: HQ keeps what a start does not name, whatever is deleted meanwhile.
  const deleteRepos = selected("code").sort();
  const seenRepos = Object.fromEntries(
    (holdings?.repos ?? []).flatMap(({ name, createdAt }) =>
      createdAt !== undefined && deleteRepos.includes(name) ? [[name, createdAt]] : [],
    ),
  );
  const deleteEnvironments = selected("environment").sort();
  const openBirths = project.births.map((birth) => birth.id).sort();
  const start: DeletionStartBody | undefined =
    missing !== null
      ? undefined
      : mateOnly && last !== undefined
        ? {
            kind: "start-mate-deletion",
            projectId: last.id,
            keptGit: "keep",
            ...(last.elsewhere === true ? { elsewhere: true as const } : {}),
          }
        : {
            kind: "start-app-deletion",
            appId: project.appId,
            stages,
            ...(named.length === 0 ? {} : { mates: named.map((each) => each.id) }),
            ...(plains.length === 0 ? {} : { plains }),
            ...(productions.length === 0 ? {} : { productions }),
            ...(place === "gone" ? { nothingStays: true as const } : {}),
            ...(deleteRepos.length === 0 ? {} : { deleteRepos }),
            ...(Object.keys(seenRepos).length === 0 ? {} : { seenRepos }),
            ...(deleteEnvironments.length === 0 ? {} : { deleteEnvironments }),
            ...(openBirths.length === 0 ? {} : { openBirths }),
            ...(Object.keys(names).length === 0 ? {} : { names }),
          };
  return {
    rows,
    becomes,
    mateStaysParts,
    goes,
    stays,
    missing,
    ready: missing === null && deleteMateConfirmed(choice.projectName, project.name),
    start,
    submit: `Delete ${project.name}`,
  };
}

/** The warning for deleting a Production Mate made. */
function productionDeletionWords(name: string) {
  return {
    warning: `Deleting Production ${name} takes it offline at once and can't be undone.`,
  };
}

/** One operation, from the review or a Mate's own dialog. */
export function deletionStart(input: {
  readonly orgId: string;
  readonly id: string;
  readonly offer: DeletionOffer;
  readonly review?: ReturnType<typeof deletionReview> | undefined;
}): (DeletionStartBody & { readonly orgId: string; readonly id: string }) | undefined {
  const { orgId, id, offer, review } = input;
  if (offer.kind === "standing") return undefined;
  if (offer.kind === "moved-mate")
    return { kind: "start-mate-deletion", orgId, id, projectId: offer.projectId, elsewhere: true };
  if (offer.kind === "mate" || offer.kind === "last-mate-only")
    return {
      kind: "start-mate-deletion",
      orgId,
      id,
      projectId: offer.projectId,
      ...(offer.kind === "last-mate-only" ? { keptGit: "keep" as const } : {}),
    };
  return review?.ready && review.start !== undefined ? { ...review.start, orgId, id } : undefined;
}

export function sameDeletionStart(
  left: NonNullable<ReturnType<typeof deletionStart>>,
  right: NonNullable<ReturnType<typeof deletionStart>>,
): boolean {
  if (left.kind !== right.kind || left.orgId !== right.orgId) return false;
  if (left.kind === "start-mate-deletion" && right.kind === "start-mate-deletion")
    return (
      left.projectId === right.projectId &&
      left.keptGit === right.keptGit &&
      left.elsewhere === right.elsewhere
    );
  if (left.kind === "start-app-deletion" && right.kind === "start-app-deletion")
    return (
      left.appId === right.appId &&
      JSON.stringify(left.mates ?? []) === JSON.stringify(right.mates ?? []) &&
      JSON.stringify(left.stages) === JSON.stringify(right.stages) &&
      JSON.stringify(left.plains ?? []) === JSON.stringify(right.plains ?? []) &&
      JSON.stringify(left.productions ?? []) === JSON.stringify(right.productions ?? []) &&
      left.nothingStays === right.nothingStays &&
      JSON.stringify(left.deleteRepos ?? []) === JSON.stringify(right.deleteRepos ?? []) &&
      JSON.stringify(left.seenRepos ?? {}) === JSON.stringify(right.seenRepos ?? {}) &&
      JSON.stringify(left.deleteEnvironments ?? []) ===
        JSON.stringify(right.deleteEnvironments ?? []) &&
      JSON.stringify(left.openBirths ?? []) === JSON.stringify(right.openBirths ?? [])
    );
  return false;
}

/** One part of HQ's deletion of the project, as its dialog lists it. */
export interface DeletionPart {
  readonly part: "mate" | "plain" | "stage" | "production" | "kept" | "code";
  /** "Stage shop-stage", "Quinn", "Its code". */
  readonly label: string;
  /**
   * `stopped`: the part a waiting deletion stopped at, to which nothing is sent while it waits;
   * `here`: not gone, in a deletion that ended failed, so nothing deletes it any more.
   */
  readonly state: "gone" | "deleting" | "pending" | "stopped" | "here";
}

const PART_STATES: ReadonlySet<string> = new Set(["gone", "deleting", "pending"]);

/**
 * HQ's parts of the deletion, named by its plan; an unknown part is passed by.
 * While it waits, the part it was deleting is stopped there; once it ended failed, a part not
 * gone is still here, whatever step it stopped at.
 */
export function deletionParts(project: DeletionProject): ReadonlyArray<DeletionPart> {
  return (project.steps ?? []).flatMap((step): ReadonlyArray<DeletionPart> => {
    if (!PART_STATES.has(step.state)) return [];
    const state: DeletionPart["state"] =
      project.deletion.kind === "failed" && step.state !== "gone"
        ? "here"
        : project.deletion.kind === "waiting" && step.state === "deleting"
          ? "stopped"
          : (step.state as DeletionPart["state"]);
    const named = step.name;
    switch (step.part) {
      case "mate":
        return [{ part: "mate", label: named ?? "Its Mate", state }];
      case "plain":
        return [
          {
            part: "plain",
            label: named === undefined ? "A Zerops project" : `Zerops project ${named}`,
            state,
          },
        ];
      case "stage":
        return [
          { part: "stage", label: named === undefined ? "A Stage" : `Stage ${named}`, state },
        ];
      case "production":
      case "kept_production":
        return [
          {
            part: step.part === "production" ? "production" : "kept",
            label: named === undefined ? "A Production" : `Production ${named}`,
            state,
          },
        ];
      case "code":
        return [
          {
            part: "code",
            label:
              step.nothingStays !== true && step.deleteRepos?.length
                ? `Its code in ${listWords(step.deleteRepos)}`
                : step.nothingStays !== true && step.deleteEnvironments?.length
                  ? "Its environment records"
                  : "Its code",
            state,
          },
        ];
      default:
        return [];
    }
  });
}

/** How one part's state reads in the deletion's list. */
export function partStateWords(part: DeletionPart): string {
  switch (part.state) {
    case "gone":
      return part.part === "kept" ? "Let go" : "Gone";
    case "deleting":
      return part.part === "kept" ? "Letting go" : "Deleting";
    case "pending":
      return "Waiting its turn";
    case "stopped":
      return "Stopped here";
    case "here":
      return "Still here";
  }
}

const lowerFirst = (label: string) =>
  label.startsWith("Its ") || label.startsWith("A ")
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;

/**
 * How HQ's deletion of the project stands, in words: the part it deletes while it runs, the part
 * it stopped at while it waits (`at`, the dialog adds whose Continue), and where it ended failed,
 * Zerops' or HQ's reason with what is gone and what is still here.
 */
export function deletionStandingWords(
  project: DeletionProject,
  deletion: Extract<HqOperationStanding, { kind: "going" | "waiting" | "failed" }>,
): {
  readonly line: string;
  readonly failed: boolean;
  readonly details: string | null;
  readonly parts: ReadonlyArray<DeletionPart>;
  readonly again: boolean;
  readonly who: string | null;
} {
  const parts = deletionParts(project);
  const at =
    parts.find((part) => part.state === "deleting" || part.state === "stopped") ??
    parts.find((part) => part.state === "pending");
  if (deletion.kind === "going")
    return {
      line:
        at === undefined
          ? "Deleting…"
          : `${at.part === "kept" ? "Letting go of" : "Deleting"} ${lowerFirst(at.label)}…`,
      failed: false,
      details: null,
      parts,
      again: false,
      who: null,
    };
  if (deletion.kind === "waiting")
    return {
      line: at === undefined ? "Deleting stopped" : `Deleting stopped at ${lowerFirst(at.label)}`,
      failed: false,
      details: null,
      parts,
      again: false,
      who: null,
    };
  const again = deletion.again === true;
  const gone = parts.filter((part) => part.state === "gone" && part.part !== "kept");
  const letGo = parts.filter((part) => part.state === "gone" && part.part === "kept");
  const standing = parts.filter((part) => part.state !== "gone");
  const goneLabel = (part: DeletionPart) =>
    part.part === "mate" ? `${lowerFirst(part.label)}'s workspace` : lowerFirst(part.label);
  return {
    line: [
      `${project.name} was not deleted · ${asSentence(operationFailureWords(deletion.failure, "app_deletion"))}`,
      ...(gone.length === 0 ? [] : [`Gone: ${listWords(gone.map(goneLabel))}.`]),
      ...(letGo.length === 0
        ? []
        : [`Let go: ${listWords(letGo.map((part) => lowerFirst(part.label)))}.`]),
      ...(standing.length === 0
        ? []
        : [`Still here: ${listWords(standing.map((part) => lowerFirst(part.label)))}.`]),
    ].join(" "),
    failed: true,
    details: operationFailureDetails(deletion.failure),
    parts,
    again,
    who: again || project.deleteApp !== "refused" ? null : DELETE_PROJECT_WHO,
  };
}

/** Words for the deletion page. */
export function deletionPageWords(name: string) {
  return {
    title: `Delete ${name}`,
    line: "Nothing is deleted until you press Delete at the end.",
    running:
      "You can leave this page. The deletion goes on without it, and every device shows how far it got.",
    runningTitle: `Deleting ${name}`,
    nothing: "Nothing in Platform.",
    reading: "Reading the project",
    gone: "This project is gone.",
    cancel: "Cancel",
    again: "Delete again",
    waitingFor: "waiting for",
    goes: "Goes",
    stays: "Stays",
    holdingsReading: "Reading what the project holds",
  };
}

/** Where a page goes when it returns: the page before it, or the account's own overview. */
export interface DeletionReturn {
  readonly to: "back" | "/zerops";
  readonly label: string;
}

/**
 * Where the gone or refused deletion page's one button goes, named as the place it opens. A gone
 * project's page before this one is the project's own, gone too, so it opens the overview; a
 * refused page goes back where there is a page to go back to.
 */
export function deletionReturn(input: {
  readonly gone: boolean;
  readonly canGoBack: boolean;
}): DeletionReturn {
  if (input.gone || !input.canGoBack) return { to: "/zerops", label: PROJECTS_PAGE_NAME };
  return { to: "back", label: "Back" };
}

/** Whom a stopped project deletion waits for: what HQ calls them, until HQ has said. */
export function deletionWaitingPerson(called: string | undefined): string {
  return called ?? "the person who started it";
}
