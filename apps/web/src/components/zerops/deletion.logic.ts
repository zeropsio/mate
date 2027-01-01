/**
 * What a Mate's or a project's deletion says: HQ's plan of it as the person reviews it, and HQ's
 * recorded deletion. HQ decides what goes; nothing here computes it again.
 */
import {
  asSentence,
  operationFailureDetails,
  operationFailureWords,
  type AppEnvironmentsRead,
  type HqAppDetailRead,
  type HqOperationStanding,
} from "@t3tools/client-runtime/data";
import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";
import type {
  HqDeletionChoice,
  HqDeletionFate,
  HqDeletionPart,
  HqDeletionPlan,
  HqOperation,
  HqStructure,
} from "@t3tools/client-runtime/zerops/hq";
import { pressRight, pressWhy, projectPress, UNREAD_PRESS } from "@t3tools/client-runtime/data";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import { PROJECTS_PAGE_NAME } from "./projects/projectsView.logic";
import { deleteMateConfirmed } from "./ZeropsDeleteMateDialog.logic";

/** The project a Delete is about, as HQ's structure holds it for the person. */
export interface DeletionProject {
  readonly appId: string;
  readonly name: string;
  /** HQ's placements in it, each by its kind there; `elsewhere`: another organization has it now. */
  readonly placements: ReadonlyArray<{
    readonly projectId: string;
    readonly kind: string;
    readonly elsewhere?: true;
  }>;
  /** The Mates on their way into it. */
  readonly births: ReadonlyArray<DeletionBirth>;
  /** HQ's sentence on its deletion: why it is not the person's, or what holds it now. */
  readonly deletionLine?: string | undefined;
  /**
   * Whether HQ lets the person delete it (an Owner or an Admin of the organization), whatever
   * holds it now; `unknown` until their live Zerops read decides it, as on a page opened by its
   * address before that read lands.
   */
  readonly deleteApp: "allowed" | "refused" | "unknown";
  /** What a deletion of its last Mate alone leaves in it, each kind once: "Stage", "Production". */
  readonly keeps: ReadonlyArray<string>;
  /** Its environment records without a Zerops project; without an id where HQ's was not read. */
  readonly records: ReadonlyArray<{
    readonly id: string | null;
    readonly tier: "stage" | "production" | null;
  }>;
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
  /**
   * An adoption of an existing Zerops project under way: the Mate goes, that project stays. `held`
   * while HQ still sets it up and would refuse its Delete. Absent for a birth.
   */
  readonly adoption?: "goes" | "held";
}

/** The Mate a Delete names; `elsewhere`: another organization has its project. */
interface DeletedMate {
  readonly projectId: string;
  readonly name: string;
  readonly elsewhere?: true | undefined;
}

export type DeletionFacts = { readonly past?: string | undefined } & (
  | {
      readonly mate: DeletedMate;
      readonly project?: DeletionProject | undefined;
    }
  | {
      readonly mate?: DeletedMate | undefined;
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

/** Other Mates and births, excluding the Mate this page names. */
function otherHolders(project: DeletionProject, projectId: string | undefined) {
  return {
    placements: project.placements.filter(
      (placement) => MATE_KINDS.has(placement.kind) && placement.projectId !== projectId,
    ),
    births: project.births.filter((birth) => birth.projectId !== projectId),
  };
}

/** Each Mate's name by its project id, as its row names it (`mateRow.name`). */
type DeletionMateNames = Readonly<Record<string, { readonly name: string }>>;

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
    if (
      project.placements.some(
        ({ projectId, elsewhere }) => projectId === mate.projectId && elsewhere === true,
      )
    )
      return {
        kind: "moved-mate",
        projectId: mate.projectId,
        opensCode:
          project.births.length === 0 &&
          project.keeps.length === 0 &&
          project.placements.every(({ projectId }) => projectId === mate.projectId),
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
      const stays = [...new Set([...project.keeps, ...recordTiers(project)])];
      return {
        kind: "last-mate-only",
        projectId: mate.projectId,
        stays: `${mate.name} is the last Mate of ${project.name}. ${project.name} stays, with ${listWords(["its code", ...stays])}${project.deleteApp === "refused" ? ": only an Owner or an Admin can delete a project." : `. ${project.deletionLine ?? UNREAD_PRESS.why}`}`,
      };
    }
  }
  if (deletion.kind === "failed" && deletion.id !== facts.past)
    return { kind: "standing", deletion };
  return { kind: "project", appId: project.appId, ...(mate === undefined ? {} : { mate }) };
}

const TIER_WORDS = { stage: "Stage", production: "Production" } as const;

const recordTiers = (project: DeletionProject): ReadonlyArray<string> =>
  project.records.flatMap(({ tier }) => (tier === null ? [] : [TIER_WORDS[tier]]));

const DELETE_APP = { yes: "allowed", no: "refused", unknown: "unknown" } as const;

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
  readonly project: DeletionProject | undefined;
  /** The Mate in the address, absent for a project's own Delete. */
  readonly mate: { readonly projectId: string; readonly name: string } | undefined;
  /** The Mate named by a failed operation, or by the address otherwise. */
  readonly formMate?: DeletionFacts["mate"];
  readonly past?: string | undefined;
  /** The form is on the page already: HQ not saying who may delete holds its press, never closes it. */
  readonly opened?: boolean;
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
      /** The deletion that stopped and is asked for again here, with what it was to do. */
      readonly again: string | undefined;
      readonly recorded: RecordedSteps | undefined;
    } {
  if (!input.structureRead) return { kind: "reading" };
  if (input.project === undefined) return { kind: "gone" };
  const project =
    input.opened === true && input.project.deleteApp === "unknown"
      ? { ...input.project, deleteApp: "allowed" as const }
      : input.project;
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
  const askedAgain = (again: string | undefined) => ({
    again,
    recorded: again === undefined ? undefined : project.steps,
  });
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
          ...askedAgain(offer.deletion.id),
        };
    }
    return { kind: "standing", project, offer };
  }
  // Who may delete it is not decided yet: the page waits rather than refuse an Owner on a guess.
  if (project.deleteApp === "unknown") return { kind: "reading" };
  if (offer.kind !== "project" || project.deleteApp === "refused")
    return { kind: "refused", project, line: project.deletionLine ?? DELETE_PROJECT_WHO };
  return { kind: "form", project, offer: formOffer(offer), ...askedAgain(input.past) };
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
  const remove = projectPress(app, "app_deletion");
  // A Stage a Mate works in is that Mate's own project: it goes with the Mate.
  const mates = new Set(
    app.projects.flatMap(({ kind, projectId }) => (MATE_KINDS.has(kind) ? [projectId] : [])),
  );
  const tierStands = (tier: "stage" | "production") =>
    app.projects.some(({ kind }) => kind === tier) ||
    (app.hiddenEnvironments ?? []).some((hidden) => hidden.tier === tier) ||
    (app.environments ?? []).some(
      (environment) =>
        environment.tier === tier &&
        environment.target.kind === "zerops" &&
        !mates.has(environment.target.projectId),
    );
  // An adopted Zerops project stands once its Mate's setup is taken away.
  const joined = births.some(
    ({ adoption, projectId }) =>
      adoption !== undefined && projectId !== null && mates.has(projectId),
  );
  return {
    appId: app.id,
    name: app.name,
    placements: app.projects.map(({ projectId, kind, mate }) => ({
      projectId,
      kind,
      ...(mate?.elsewhereSince === undefined ? {} : { elsewhere: true as const }),
    })),
    births: [...births],
    deletionLine: remove.kind === "offered" ? remove.note : pressWhy(remove),
    deleteApp: DELETE_APP[pressRight(remove)],
    keeps: [
      ...(joined || app.projects.some(({ kind }) => kind === "plain") ? ["Zerops project"] : []),
      ...(tierStands("stage") ? [TIER_WORDS.stage] : []),
      ...(tierStands("production") ? [TIER_WORDS.production] : []),
    ],
    records: [
      ...(read.environments ?? []).flatMap(({ id, tier, target }) =>
        target.kind === "git" ? [{ id, tier }] : [],
      ),
      ...(read.outside === undefined ? [] : [{ id: read.outside.id, tier: read.outside.tier }]),
      ...read.unread.map(({ id, tier }) => ({ id, tier })),
    ],
    deletion,
    ...(app.operation?.steps === undefined ? {} : { steps: app.operation.steps }),
  };
}

/** What the page says beside HQ's plan: the utility copies among its repositories, the open changes. */
export interface ApplicationHoldings {
  readonly utilities: ReadonlyArray<string>;
  readonly openChanges: number | undefined;
}

export function applicationHoldings(
  repositories: ProjectRepositories["all"],
  openChanges: HqAppDetailRead["openChanges"],
): ApplicationHoldings {
  return {
    utilities: (repositories ?? []).flatMap(({ name, role }) => (role === "utility" ? [name] : [])),
    openChanges: openChanges?.length,
  };
}

/** What a recorded deletion was to take, step by step (`DeletionProject.steps`). */
export type RecordedSteps = ReadonlyArray<{
  readonly part: string;
  readonly state?: string;
  readonly projectId?: string | undefined;
  readonly deleteRepos?: ReadonlyArray<string> | undefined;
  readonly deleteEnvironments?: ReadonlyArray<string> | undefined;
  readonly nothingStays?: boolean | undefined;
}>;

/** The deletion as the person reviews it: what they set, and HQ's plan of exactly that. */
export interface DeletionReview {
  /** The form it belongs to: another project's, or the one after a failed deletion, starts anew. */
  readonly form: string;
  /** What the page shows of the project beside the plan: once it changes, HQ is asked again. */
  readonly facts: string;
  readonly choices: ReadonlyArray<HqDeletionChoice>;
  /** The number of the last question to HQ, and of the last one it answered. */
  readonly ask: number;
  readonly answered: number;
  /** The question follows from the person's own choice: its new plan is what they expect. */
  readonly own: boolean;
  readonly plan?: HqDeletionPlan;
  /** Why HQ did not answer the last question. */
  readonly failure: string | null;
  /** The project changed under the review: what the person confirmed is asked again. */
  readonly moved: boolean;
  /** What each slid row said when it was slid: a row that says something else asks again. */
  readonly slid: Readonly<Record<string, string>>;
  readonly projectName: string;
  /** What the deletion that stopped was to do, until HQ's first plan says it as choices. */
  readonly recorded?: RecordedSteps | undefined;
  /** What the last plan open to a press stood on: what the person confirmed was said of it. */
  readonly basis?: string | undefined;
  /** Choices HQ refused together: those its next whole plan offers are made again, once (then empty). */
  readonly refused?: ReadonlyArray<HqDeletionChoice> | undefined;
}

/** The review the page holds now: the same one, asked again where the project's facts changed. */
export function deletionReviewFor(
  held: DeletionReview | undefined,
  form: string,
  facts: string,
  /** The steps of the deletion that stopped, where this form asks for it again. */
  recorded?: RecordedSteps,
): DeletionReview {
  if (held === undefined || held.form !== form)
    return {
      form,
      facts,
      choices: [],
      ask: (held?.ask ?? 0) + 1,
      answered: held?.ask ?? 0,
      own: false,
      failure: null,
      moved: false,
      slid: {},
      projectName: "",
      recorded,
    };
  return held.facts === facts ? held : deletionAskedAgain({ ...held, facts });
}

/** HQ is asked about the same choices again; `moved` where it said the project changed. */
export function deletionAskedAgain(held: DeletionReview, moved = false): DeletionReview {
  const next = {
    ...held,
    ask: held.ask + 1,
    failure: null,
    own: held.own && held.answered !== held.ask,
  };
  return moved ? { ...next, moved: true, slid: {}, projectName: "" } : next;
}

const CODE_PARTS: ReadonlySet<string> = new Set(["repo", "environment"]);

const chosen = (choices: ReadonlyArray<HqDeletionChoice>, { part, id }: HqDeletionChoice) =>
  choices.some((choice) => choice.part === part && choice.id === id);

/**
 * The choices of a deletion that stopped, over what HQ offers now: a project it named goes or is
 * let go as it was to, and everything it did not name stays.
 */
function choicesAgain(plan: HqDeletionPlan, steps: RecordedSteps): ReadonlyArray<HqDeletionChoice> {
  const code = steps.find(({ part }) => part === "code");
  return plan.parts.flatMap(({ part, id, may }): ReadonlyArray<HqDeletionChoice> => {
    if (id === undefined) return [];
    if (CODE_PARTS.has(part)) {
      const named = part === "repo" ? code?.deleteRepos : code?.deleteEnvironments;
      return named?.includes(id) === true ? [] : [{ part, id, fate: "stays" }];
    }
    const step = steps.find(({ projectId }) => projectId === id);
    const fate = may.find((each) =>
      step === undefined
        ? each === "stays"
        : each === "let_go" || (each === "goes" && step.part !== "kept_production"),
    );
    return fate === undefined || fate === may[0] ? [] : [{ part, id, fate }];
  });
}

/**
 * The person's choice of one part. HQ's own fate is said by no choice. Code they kept stays kept
 * whatever a project's fate is changed to, and a part chosen again is slid again.
 */
export function chooseDeletionFate(
  held: DeletionReview,
  row: Pick<DeletionRow, "part" | "id" | "may">,
  fate: HqDeletionFate,
): DeletionReview {
  const { part, id } = row;
  if (id === undefined || !row.may.includes(fate)) return held;
  const other = (choice: HqDeletionChoice) => !(choice.part === part && choice.id === id);
  const kept = held.choices.filter(
    (choice) =>
      other(choice) &&
      (CODE_PARTS.has(part) || !CODE_PARTS.has(choice.part) || choice.fate === "stays"),
  );
  const { [`${part}:${id}`]: _slid, ...slid } = held.slid;
  return {
    ...held,
    slid,
    choices: fate === row.may[0] ? kept : [...kept, { part, id, fate }],
    refused: held.refused?.filter(other),
    ask: held.ask + 1,
    own: true,
    failure: null,
    moved: false,
  };
}

/** HQ's plan for question `ask`; an answer to an earlier one says nothing. */
export function deletionAnswered(
  held: DeletionReview,
  ask: number,
  plan: HqDeletionPlan,
): DeletionReview {
  if (ask !== held.ask) return held;
  // A plan HQ stopped short (unread, or a missing right) names no code yet: all of it would go.
  if (held.recorded !== undefined && plan.parts.some(({ part }) => part === "setup")) {
    const choices = [
      ...choicesAgain(plan, held.recorded).filter((choice) => !chosen(held.choices, choice)),
      ...held.choices,
    ];
    const first = { ...held, recorded: undefined };
    return choices.length === 0
      ? deletionAnswered(first, ask, plan)
      : { ...first, plan, choices, answered: ask, ask: ask + 1, own: true };
  }
  if (held.refused !== undefined && plan.parts.some(({ part }) => part === "setup")) {
    const again = held.refused.filter(
      (choice) =>
        !chosen(held.choices, choice) &&
        plan.parts.some(
          ({ part, id, may }) =>
            part === choice.part &&
            id === choice.id &&
            // Code a project's stay keeps has no fate to choose, and HQ takes the person's "stays".
            (may.includes(choice.fate) || (CODE_PARTS.has(part) && choice.fate === "stays")),
        ),
    );
    if (again.length > 0) {
      const choices = [...again, ...held.choices];
      return { ...held, plan, choices, refused: [], answered: ask, ask: ask + 1, own: true };
    }
    return deletionAnswered({ ...held, refused: undefined }, ask, plan);
  }
  const basis = basisOf(plan);
  const changed =
    !held.own && held.basis !== undefined && basis !== undefined && held.basis !== basis;
  return {
    ...held,
    plan,
    basis: basis ?? held.basis,
    answered: ask,
    own: false,
    ...(changed ? { moved: true, slid: {}, projectName: "" } : {}),
  };
}

/**
 * No plan for question `ask`. Where HQ says a choice is not open any more (`invalid`), HQ is asked
 * without any and every choice its plan still offers is made again, so what the person kept stays
 * kept; what they confirmed is asked again, since a choice they made is gone.
 */
export function deletionUnanswered(
  held: DeletionReview,
  ask: number,
  fault: { readonly invalid: boolean; readonly words: string },
): DeletionReview {
  if (ask !== held.ask) return held;
  if (!fault.invalid || held.choices.length === 0)
    return { ...held, failure: fault.words, own: false };
  return {
    ...held,
    choices: [],
    refused: held.refused === undefined ? held.choices : undefined,
    ask: ask + 1,
    own: false,
    moved: true,
    slid: {},
    projectName: "",
  };
}

/** HQ's own words for a hold that ends by itself: nobody has to load the page again to press. */
const PASSING: ReadonlySet<string> = new Set(["project_write_in_flight", "operation_in_flight"]);

/** Whether the last plan is held by something that passes, so HQ is asked again on its own. */
export function deletionHoldPasses(held: DeletionReview | undefined): boolean {
  const may = held?.answered === held?.ask ? held?.plan?.may : undefined;
  return may !== undefined && "not" in may && PASSING.has(may.not);
}

/** Why the last read of the plan is not whole, where asking HQ once more can mend it. */
export function deletionReadFault(held: DeletionReview): string | null {
  if (held.failure !== null) return held.failure;
  if (held.plan === undefined || held.answered !== held.ask) return null;
  return isUnread(held.plan) && "line" in held.plan.may ? held.plan.may.line : null;
}

const isUnread = ({ may }: HqDeletionPlan): boolean => "not" in may && may.not === "unread";

const basisOf = (plan: HqDeletionPlan): string | undefined =>
  "basis" in plan.may ? plan.may.basis : undefined;

/** One part of HQ's plan as the page draws it. */
export interface DeletionRow {
  readonly key: string;
  readonly part: string;
  readonly id: string | undefined;
  readonly title: string;
  readonly badge: string;
  readonly fate: HqDeletionFate;
  /** The fate the person set, or HQ's own: what the row's switch shows while HQ answers it. */
  readonly picked: HqDeletionFate;
  /** The fates to choose from, HQ's own first; empty: none. */
  readonly may: ReadonlyArray<HqDeletionFate>;
  readonly line: string;
  /** Whose face it draws: the Mate's project, or its birth while it has none. */
  readonly face?: string;
  readonly slide?: {
    /** What it deletes, whole, for a screen reader. */
    readonly label: string;
    /** The words on its track, which stands under the part's name: its kind, never cut on a phone. */
    readonly words: string;
    readonly confirmedLabel: string;
    readonly missing: string;
    readonly confirmed: boolean;
    /** What the row says now, kept as what was slid. */
    readonly says: string;
  };
  readonly warning?: string;
}

/** Each part's kind in a word, and how it is called where HQ gives no name. */
const PART_WORDS: Readonly<Record<string, readonly [badge: string, nameless: string]>> = {
  mate: ["Mate", "A Mate"],
  birth: ["Setup", "A Mate being set up"],
  plain: ["Zerops project", "A Zerops project"],
  stage: [TIER_WORDS.stage, "A Stage"],
  production: [TIER_WORDS.production, "A Production"],
  environment: ["Environment", "An environment"],
  repo: ["Repository", "A repository"],
  setup: ["Setup files", "Setup files"],
};
const OTHER_PART = ["Part", "A part of the project"] as const;

const NAMED_ALONE: ReadonlySet<string> = new Set(["mate", "birth", "repo"]);
const PROJECT_PARTS: ReadonlySet<string> = new Set(["plain", "stage", "production"]);

export const FATE_WORDS: Readonly<Record<HqDeletionFate, string>> = {
  goes: "Goes",
  let_go: "Let go",
  stays: "Stays",
};

const rowKey = (part: HqDeletionPart, index: number) => `${part.part}:${part.id ?? String(index)}`;

/** One answer for every row, the result, the holds and the press, all of HQ's plan. */
export function deletionPlanView(input: {
  readonly project: DeletionProject;
  readonly plan: HqDeletionPlan;
  readonly review: DeletionReview;
  /** The page's own Mate, whose services it counts. */
  readonly mate?:
    | { readonly projectId: string; readonly services?: number | undefined }
    | undefined;
  readonly mateNames: DeletionMateNames;
  readonly holdings: ApplicationHoldings;
}) {
  const { project, plan, review, mate, mateNames, holdings } = input;
  const { parts } = plan;
  const born = new Set(parts.flatMap((part) => (part.part === "birth" ? (part.with ?? []) : [])));
  const rows = parts.map((part, index): DeletionRow => {
    const key = rowKey(part, index);
    const birth =
      part.part === "birth" ? project.births.find(({ id }) => id === part.id) : undefined;
    const tier =
      part.part === "environment"
        ? project.records.find(({ id }) => id !== null && id === part.id)?.tier
        : undefined;
    const [kind, nameless] = PART_WORDS[tier ?? part.part] ?? OTHER_PART;
    const badge =
      part.part === "repo" && holdings.utilities.includes(part.id ?? "") ? "Utility copy" : kind;
    const mateName =
      part.part === "mate"
        ? mateNames[part.id ?? ""]?.name
        : birth === undefined
          ? undefined
          : birth.name;
    const name = mateName ?? (part.name?.trim() ? part.name : undefined);
    const title =
      name === undefined ? nameless : NAMED_ALONE.has(part.part) ? name : `${kind} ${name}`;
    const services =
      part.part === "mate" &&
      part.id !== undefined &&
      part.id === mate?.projectId &&
      !born.has(part.id)
        ? (mate.services ?? 0)
        : 0;
    const picked =
      review.choices.find((choice) => choice.part === part.part && choice.id === part.id)?.fate ??
      part.may[0] ??
      part.fate;
    const says = JSON.stringify([part.id, part.name, part.fate, part.line]);
    const slides = part.confirm === "slide" && part.fate === "goes" && picked === "goes";
    return {
      key,
      part: part.part,
      id: part.id,
      title,
      badge,
      fate: part.fate,
      picked,
      may: part.id === undefined ? [] : part.may,
      line:
        services === 0
          ? part.line
          : `${part.line} ${oneOrMany(services, "Its 1 service goes with it.", `Its ${String(services)} services go with it.`)}`,
      ...(part.part === "mate" || part.part === "birth"
        ? { face: (part.part === "mate" ? part.id : birth?.projectId) ?? `birth:${part.id ?? key}` }
        : {}),
      ...(slides
        ? {
            slide: {
              label: `Slide to delete ${title}`,
              words: `Slide to delete ${badge}`,
              confirmedLabel: `Goes: ${badge}`,
              missing: `Slide ${title} to confirm it goes.`,
              confirmed: review.slid[key] === says,
              says,
            },
          }
        : {}),
      ...(slides && part.part === "production"
        ? { warning: `Deleting ${title} takes it offline at once and can't be undone.` }
        : {}),
    };
  });
  const staying = parts.filter(({ fate }) => fate === "stays");
  const setupGoes = parts.some(({ part, fate }) => part === "setup" && fate === "goes");
  const codeStays = staying.filter(({ part }) => CODE_PARTS.has(part));
  // A project can stay with no row of its own (one a setup joined): what HQ keeps for it says so.
  const projectStays =
    staying.some(({ part }) => PROJECT_PARTS.has(part)) ||
    staying.some(({ why }) => why === "project_stays") ||
    (plan.act === "app_deletion" &&
      !setupGoes &&
      codeStays.every(({ part, may }) => part === "environment" && may.length === 0));
  const place = setupGoes ? "gone" : projectStays ? "menu" : "git";
  const kinds = ["plain", "stage", "production"].flatMap((kind) =>
    staying.some(({ part }) => part === kind) ? [PART_WORDS[kind]![0]] : [],
  );
  const factsOf = (fate: HqDeletionFate) =>
    rows
      .filter((row) => row.fate === fate)
      .map((row) =>
        row.part === "setup"
          ? "Its setup files"
          : row.part === "repo"
            ? `Repository ${row.title}`
            : row.part === "birth"
              ? `The setup of ${row.title}`
              : row.title,
      );
  const reposGo = parts.filter(({ part, fate }) => part === "repo" && fate === "goes");
  const goes = factsOf("goes");
  if (reposGo.length > 0 && (holdings.openChanges ?? 0) > 0)
    goes.push(
      codeStays.some(({ part }) => part === "repo")
        ? "Open changes in the repositories that go"
        : `${String(holdings.openChanges)} open change${oneOrMany(holdings.openChanges ?? 0, "", "s")}`,
    );
  const basis = basisOf(plan);
  const asked = rows.find((row) => row.slide?.confirmed === false);
  const missing =
    review.answered !== review.ask
      ? (review.failure ?? HOLDINGS_READING)
      : "line" in plan.may
        ? plan.may.line
        : rows.every(({ fate }) => fate === "stays") && place !== "gone"
          ? "Nothing is set to go."
          : (asked?.slide?.missing ?? null);
  return {
    rows,
    becomes: deletionBecomes(place, kinds),
    /** What HQ says this press does, or why there is none. */
    summary: plan.summary,
    /** HQ has a press for it: what becomes of the project can be said. */
    offered: basis !== undefined,
    goes,
    letGo: factsOf("let_go"),
    stays: [...factsOf("stays"), "Anything on GitHub"],
    missing,
    start:
      missing === null &&
      basis !== undefined &&
      deleteMateConfirmed(review.projectName, project.name)
        ? { basis, choices: review.choices }
        : undefined,
  };
}

const HOLDINGS_READING = "Reading what the project holds.";

/** Where the project stands once the deletion is done, and how it is said. */
export interface DeletionBecomes {
  readonly place: "menu" | "git" | "gone";
  readonly line: string;
}

function deletionBecomes(
  place: DeletionBecomes["place"],
  kinds: ReadonlyArray<string>,
): DeletionBecomes {
  return {
    place,
    line:
      place === "menu"
        ? `It stays in the menu with its ${listWords(kinds.length === 0 ? ["Zerops project"] : kinds)}; Delete… in its Project settings deletes the rest any time.`
        : place === "git"
          ? "It leaves the menu and waits under Code, Kept code: add a Mate to it or delete it there any time."
          : "Nothing of it stays. This can't be undone.",
  };
}

/** What becomes of a project whose last Mate is deleted alone. */
export function keptWithoutMate(project: DeletionProject): DeletionBecomes {
  return deletionBecomes(project.keeps.length > 0 ? "menu" : "git", project.keeps);
}

/** A Mate's own deletion, from its dialog; none where the project's page decides. */
export function mateDeletionStart(offer: DeletionOffer, orgId: string, id: string) {
  if (offer.kind !== "mate" && offer.kind !== "last-mate-only" && offer.kind !== "moved-mate")
    return undefined;
  return {
    kind: "start-mate-deletion" as const,
    orgId,
    id,
    projectId: offer.projectId,
    ...(offer.kind === "last-mate-only" ? { keptGit: "keep" as const } : {}),
    ...(offer.kind === "moved-mate" ? { elsewhere: true as const } : {}),
  };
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
    goes: FATE_WORDS.goes,
    letGo: FATE_WORDS.let_go,
    stays: FATE_WORDS.stays,
    moved: "The project changed. Review it again.",
    holdingsReading: HOLDINGS_READING.slice(0, -1),
    submit: `Delete ${name}`,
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
