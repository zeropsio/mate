/**
 * *New project* and *Add a Mate*: the Mate has its own view (`/mate/new/$birthId`) from the press
 * and a row in the left menu once its application is known, before the platform has made its
 * project (the owner, 2026-09-30: "you should add the project and the first
 * mate in the same step, then you should go to the mate detail and the only diff would be the
 * progress").
 *
 * Create, Chief setup and Add a Mate each submit the project and its first Mate to HQ together. The
 * local creation holds the ask until HQ's navigation places its birth with a project. Retrying
 * submits the same ask under the same id.
 */
import { type CreationRead } from "@t3tools/client-runtime/data";
import {
  appProjectName,
  recipeTierServices,
  type BirthAgent,
  type BirthPlacement,
  type BirthIntent,
  type RecipeRuntime,
  type ZeropsMateFace,
} from "@t3tools/client-runtime/zerops";
import {
  birthRuntimesFacts,
  deriveBirthProgress,
  type BirthLineProgress,
  type BirthLineStep,
} from "@t3tools/client-runtime/zerops/birthProgress";
import type { HqEndpoint } from "@t3tools/client-runtime/zerops/hq";
import {
  ownerAtAdd,
  type ProjectGrant,
  withProjectGrant,
} from "@t3tools/client-runtime/zerops/projectAccess";

import { COMING_UP_LINE, NOT_SET_UP_LINE } from "@t3tools/client-runtime/data";
import { HQ_UNFOLLOWED } from "./accountOperations";
import type { ArrivalSubstep } from "./mateArrival";
import { asSentence, type MateComing } from "@t3tools/client-runtime/data";
import { newMateView, type NewMateAgain } from "./newMate";

/** A step of a New project's creation, before the platform has taken its first Mate's project. */
export type NewProjectStep = "registry" | "create";

/** What Create or Add asked for: the project, its Mate, and where. */
export interface NewProjectAsk {
  readonly organizationId: string;
  /** Who presses it: their membership (`clientUser`) id in the organization. */
  readonly creator: string;
  /** Their organization role: whether they may be marked its first Mate's owner (`ownerAtAdd`). */
  readonly creatorRole?: string | undefined;
  /** The creation's own id, where its view is. HQ names the application separately. */
  readonly birthId: string;
  /** The project's name. */
  readonly name: string;
  /** Its first Mate's name. */
  readonly botName: string;
  readonly face: ZeropsMateFace;
  readonly locationId: string | null;
  /** Empty for every agent: an empty selection omits `ZCP_AGENTS`. */
  readonly agents: ReadonlyArray<BirthAgent>;
  /**
   * The organization's Chief (`chief.ts`): its project tagged a Chief's, for an Owner or Admin to
   * mark. Drawn in no group: the menu's top row shows it coming up instead.
   */
  readonly chief?: true | undefined;
  /** Who reaches its first Mate's project beyond their organization role, as chosen at Create. */
  readonly userRoles?: ReadonlyArray<ProjectGrant> | undefined;
  /**
   * Add a Mate, not a New project: the Mate goes into the project `name` that stands — no Git
   * hosting or registration of the project's own — its Zerops project named in full under it.
   */
  readonly adds?:
    | {
        /** The existing application in HQ. */
        readonly appId: string;
        /** The managed services its recipe names, from the press (`recipeManaged`). */
        readonly managed?: ReadonlyArray<string> | undefined;
        /** The runtimes its workspace brings, from the press (`recipeRuntimes`). */
        readonly runtimes?: ReadonlyArray<RecipeRuntime> | undefined;
        /** Asked for automated: started over, it is asked for so again. */
        readonly automated?: true | undefined;
      }
    | undefined;
}

export interface NewProjectFailure {
  readonly reason: string;
  /** The platform may have taken the creation anyway: trying again could make it twice. */
  readonly uncertain: boolean;
  /** HQ's own code for its refusal; absent where nothing answered. */
  readonly code?: string | undefined;
}

/**
 * A creation this tab holds (`creations.ts`): what the person asked, when, against which HQ —
 * the person's own input, never a step's state, which its operations hold.
 */
export interface CreationAsk {
  readonly ask: NewProjectAsk;
  /** When Create was pressed, wall ms: the view's clock counts from here. */
  readonly startedAt: number;
  /** The organization's HQ when it was pressed, where the registry lives. */
  readonly hq: HqEndpoint;
  /** An Add's presses: the first, then one per *Try again*, each recorded under its own id. */
  readonly presses: number;
  /** Why this tab refused an Add's press before it sent anything (its plan, its account gone). */
  readonly refusedHere: string | null;
}

/**
 * The id a creation's steps are recorded under: a New project's, its own — a step tried again
 * takes its next attempt (`creationStepId`); an Add's, its press's, as each *Try again* presses
 * it whole again.
 */
export function creationRunId(held: Pick<CreationAsk, "ask" | "presses">): string {
  return held.ask.adds === undefined || held.presses <= 1
    ? held.ask.birthId
    : `${held.ask.birthId}#${held.presses}`;
}

/** A creation as its surfaces draw it: the ask, and where its steps stand (`creationOf`). */
export interface NewProjectBirth extends NewProjectAsk {
  /** When Create was pressed, wall ms: the view's clock counts from here. */
  readonly startedAt: number;
  /** The organization's HQ, where the registry lives. */
  readonly hq: HqEndpoint;
  /** The project's application in HQ — its group — once registered. */
  readonly appId: string | null;
  /** Its first Mate's birth intent in that application, once HQ recorded it. */
  readonly intent: string | null;
  /** The step running, or — `failed` — the one that stopped it; `created` once the platform took the Mate's project. */
  readonly step: NewProjectStep | "created";
  readonly failed: NewProjectFailure | null;
  /** The first Mate's Zerops project, once the platform took it. */
  readonly projectId: string | null;
}

/** A step's stop in the words its run would have thrown (`runToEnd`). */
const stopOf = (
  step: CreationRead["steps"][keyof CreationRead["steps"]],
  unobserved: string,
  /** HQ's writes are tried again as they stopped: they never said "may have landed" here. */
  certain = false,
): NewProjectFailure | null =>
  step.state === "stopped"
    ? {
        reason: step.reason ?? unobserved,
        uncertain: certain ? false : step.uncertain,
        code: step.code,
      }
    : null;

/** Where a creation this tab holds stands, read off its steps' operations (`creationSteps`). */
export function creationOf(held: CreationAsk, read: CreationRead): NewProjectBirth {
  const { ask } = held;
  const { steps } = read;
  // An ordinary Create's answer names both its birth and its application before navigation catches up.
  const appId = read.birthId !== null || steps.app.state === "done" ? read.appId : null;
  const shared = {
    ...ask,
    startedAt: held.startedAt,
    hq: held.hq,
    // HQ's birth makes the project: this tab learns it from HQ's navigation, never from its steps.
    projectId: null,
    intent: steps.birth.state === "done" ? read.birthId : null,
  };
  if (ask.adds !== undefined) {
    const failed =
      stopOf(steps.birth, HQ_UNFOLLOWED, true) ??
      (held.refusedHere === null ? null : { reason: held.refusedHere, uncertain: false });
    return { ...shared, appId: ask.adds.appId, step: "create", failed };
  }
  const registry =
    stopOf(steps.app, HQ_UNFOLLOWED, true) ?? stopOf(steps.birth, HQ_UNFOLLOWED, true);
  const registered = steps.app.state === "done" && steps.birth.state === "done";
  return {
    ...shared,
    appId,
    step: registered ? "create" : "registry",
    failed: registered ? null : registry,
  };
}

// ── What its surfaces draw ───────────────────────────────────────────────────────────────────

/**
 * Where the project and its first Mate stand in the account's projects, as the creation knows
 * them: its row in the menu from the press, and its birth's from the moment the platform takes it
 * — in the group HQ named, once it named one.
 */
export function newProjectPlacement(
  ask: NewProjectAsk & { readonly appId?: string | null },
): BirthPlacement {
  return {
    groupId: ask.appId ?? ask.birthId,
    groupName: ask.name,
    kind: "mate",
    // The group has no project of its own; its first Mate's project is named in full, the
    // application's name and the Mate's, and drawn by the Mate's own name under it.
    displayName: ask.botName,
    face: ask.face,
  };
}

const ORDER: ReadonlyArray<NewProjectBirth["step"]> = ["registry", "create", "created"];

/** A step's state: done once the creation is past it, and the running one active or failed. */
function stateOf(birth: NewProjectBirth, own: NewProjectStep): BirthLineStep["state"] {
  const at = ORDER.indexOf(birth.step);
  const mine = ORDER.indexOf(own);
  if (mine < at) return "done";
  if (mine > at) return "waiting";
  return birth.failed === null ? "active" : "failed";
}

/** The project's own step, before its first Mate's: its registration, under the project's name. */
export function newProjectSteps(birth: NewProjectBirth): ReadonlyArray<BirthLineStep> {
  // An added Mate's project stands: its copy is its first row.
  if (birth.adds !== undefined) return [];
  const step = (id: string, label: string, own: NewProjectStep, doing: string): BirthLineStep => {
    const state = stateOf(birth, own);
    const detail =
      state === "active" ? doing : state === "failed" ? birth.failed?.reason : undefined;
    return { id, label, state, ...(detail === undefined ? {} : { detail }) };
  };
  // Named as what it is: its bare name beside a clock reads as nothing being made.
  return [step("registry", `The ${birth.name} project`, "registry", "Registering the project")];
}

/**
 * How far a New project's creation has got, as its first Mate's view draws it: the project's own
 * steps, then the Mate's six (`deriveBirthProgress`) — its birth's, once the platform took its
 * project, and read off the creation itself before that. The Mate's steps wait while the
 * project's run: none of them begins before the project stands. One clock, from the press.
 */
export function newProjectProgress(
  birth: NewProjectBirth,
  /** The Mate's birth as its view reads it, once the platform took its project; null before. */
  mate: BirthLineProgress | null,
  nowMs: number,
): BirthLineProgress {
  const own = newProjectSteps(birth);
  // An added Mate's runtimes are named from the press, as its own view names them after.
  const runtimes = birthRuntimesFacts({ planned: creationRuntimes(birth), services: undefined });
  const theirs =
    mate ??
    deriveBirthProgress(
      {
        project: undefined,
        ...(birth.step === "create" && birth.failed !== null
          ? { creationFailed: { message: birth.failed.reason } }
          : {}),
        container: undefined,
        processes: [],
        health: undefined,
        connection: "none",
        ...(runtimes === undefined ? {} : { runtimes }),
      },
      nowMs,
    );
  const stands = own.every((step) => step.state === "done");
  const steps: ReadonlyArray<BirthLineStep> = [
    ...own,
    ...(stands
      ? theirs.steps
      : theirs.steps.map(({ id, label }) => ({ id, label, state: "waiting" as const }))),
  ];
  return {
    steps,
    active: steps.find((step) => step.state === "active") ?? null,
    failed: steps.find((step) => step.state === "failed") ?? null,
    doneCount: steps.filter((step) => step.state === "done").length,
    total: steps.length,
    complete: steps.at(-1)?.state === "done",
    startedAt: new Date(birth.startedAt).toISOString(),
    ...(theirs.runtimes === undefined ? {} : { runtimes: theirs.runtimes }),
  };
}

/** Why a project was refused for want of credit, and the way on (the owner: HQ takes the top-up). */
export const CREDIT_REFUSED_LINE =
  "This organization needs credit before Zerops makes another project. Add it in HQ, then try again.";

/**
 * Zerops refused the project for want of credit: a new organization's first project is free, and
 * any after it waits for its first top-up ("Verify your account by topping up credit to create
 * more than 1 projects."). Read off its words: Zerops' code for it is not known yet.
 */
const refusedForCredit = (failed: NewProjectFailure) =>
  !failed.uncertain && /\bcredit\b/iu.test(failed.reason);

/** What a person may do about a Create that stopped. */
export type CreateRefusalWay =
  /** What they asked will not do as it is: it is changed, and asked for as a new Create. */
  | "edit"
  /** The same Create, under its own id, may be taken yet. */
  | "try-again"
  /** Credit first (`CREDIT_REFUSED_LINE`), then the same Create. */
  | "add-credit"
  /** The platform may have taken it: the projects page lists it if it did. */
  | "go-to-projects"
  /** HQ definitely refused it. A form that still holds it can return to its start. */
  | "start-again";

/** HQ's refusals that can be corrected or retried. Other definite refusals can be put aside. */
const CREATE_WAYS = new Map<string, CreateRefusalWay>([
  ["app_name_taken", "edit"],
  ["name_length", "edit"],
  ["face_length", "edit"],
  ["persona", "edit"],
  ["intent_length", "edit"],
  ["operation_in_flight", "try-again"],
  ["operation_running", "try-again"],
]);

/**
 * The way on from a Create that stopped. One nothing answered, or that this tab stopped itself,
 * carries no code and may be sent again; one HQ refused for certain is never sent again as it was.
 */
export function createRefusalWay(failed: NewProjectFailure): CreateRefusalWay {
  if (failed.uncertain) return "go-to-projects";
  if (refusedForCredit(failed)) return "add-credit";
  return failed.code === undefined ? "try-again" : (CREATE_WAYS.get(failed.code) ?? "start-again");
}

/** Which of the form's answers HQ refused, where the way on is to change it (`edit`). */
export type CreateRefusalField = "name" | "people" | "mate";

/** The answer an `edit` refusal is about: the project's name, who reaches it, or its first Mate. */
export function createRefusalField(code: string | undefined): CreateRefusalField {
  return code === "intent_length"
    ? "people"
    : code === "face_length" || code === "persona"
      ? "mate"
      : "name";
}

/**
 * What its view says under the headline (`MateComing`): coming up while it runs; where it stopped,
 * why, with the way on (`createRefusalWay`) — *Try again*, HQ to add credit first, or, where the
 * platform may have taken it anyway, the projects, where it would be listed. What is to change, and
 * what nothing changes, has no press of its own: `creationEnds` says what it ends with.
 */
export function newProjectComing(birth: NewProjectBirth): MateComing {
  if (birth.failed === null) return { kind: "coming", line: COMING_UP_LINE };
  const way = createRefusalWay(birth.failed);
  if (way === "add-credit") return { kind: "failed", line: CREDIT_REFUSED_LINE, verb: way };
  const why = asSentence(birth.failed.reason);
  return {
    kind: "failed",
    line: why.length === 0 ? NOT_SET_UP_LINE : why,
    verb: way === "edit" || way === "start-again" ? null : way,
  };
}

/** Where Create lands: the first Mate's own view, before the platform has made anything. */
export function newProjectView(birthId: string): {
  readonly to: "/mate/new/$birthId";
  readonly params: { readonly birthId: string };
} {
  return { to: "/mate/new/$birthId", params: { birthId } };
}

/**
 * Where its view goes once the platform took its first Mate's project: that Mate's own view, in
 * place of this one — the route replaced, so going back never lands on a creation that is over.
 */
export function newProjectHandOver(
  birth: NewProjectBirth | undefined,
): (ReturnType<typeof newMateView> & { readonly replace: true }) | null {
  if (birth?.projectId == null) return null;
  return { ...newMateView(birth.projectId), replace: true };
}

// ── Running it ───────────────────────────────────────────────────────────────────────────────

/** The plan HQ records for the first Mate, including the maker’s project grant. */
export function newProjectIntent(ask: NewProjectAsk) {
  const projectName = appProjectName(ask.name, ask.botName);
  const owner = ownerAtAdd({
    userRoles: ask.userRoles,
    adder: { membershipId: ask.creator, roleCode: ask.creatorRole },
  });
  const userRoles =
    owner === null ? (ask.userRoles ?? []) : withProjectGrant(ask.userRoles ?? [], owner, "OWNER");
  return {
    projectName,
    recipe: { kind: "none" },
    agents: ask.agents,
    standUp: false,
    automated: false,
    placement: { role: "dev", name: ask.botName, chief: ask.chief === true },
    location: ask.locationId,
    userRoles,
  } satisfies BirthIntent;
}

/** The creation this tab made whose first Mate's project this is, while the tab holds it. */
export function madeOf(
  creations: ReadonlyArray<NewProjectBirth>,
  projectId: string,
): NewProjectBirth | undefined {
  return creations.find((creation) => creation.projectId === projectId);
}

/**
 * What ends a creation that stopped before Zerops took its project as far as this tab knows:
 * *Dismiss* takes it out of the menu — and, for an Add refused for certain (a quota, a right),
 * *Start over* asks for it again over its project, its name there to change. One Zerops may have
 * made is dismissed, never started over: a second could make it twice. Null for any other: one
 * running, one Zerops took (its press finishes it), a New project refused for certain (its own
 * *Try again*).
 */
export function creationEnds(birth: NewProjectBirth): {
  readonly startOver: { readonly groupId: string; readonly again: NewMateAgain } | null;
} | null {
  if (birth.projectId !== null || birth.failed === null) return null;
  if (birth.failed.uncertain) return { startOver: null };
  if (birth.adds === undefined) return null;
  return {
    startOver: {
      groupId: birth.adds.appId,
      again: {
        botName: birth.botName,
        tint: birth.face.tint,
        shape: birth.face.shape,
        ...(birth.adds.automated === true ? { automated: true as const } : {}),
      },
    },
  };
}

/**
 * The HQ birth an Add refused for certain recorded, which its *Dismiss* or *Start over* lets go of
 * with it: Zerops took no project, so nobody continues it, and kept it stays open for everyone, a
 * second row once Add is pressed again. One Zerops may have taken keeps its birth, which places
 * that project. Null for any other.
 */
export function refusedAddBirth(
  birth: NewProjectBirth,
): { readonly appId: string; readonly birthId: string } | null {
  if (birth.adds === undefined || birth.intent === null || birth.projectId !== null) return null;
  if (birth.failed === null || birth.failed.uncertain) return null;
  return { appId: birth.adds.appId, birthId: birth.intent };
}

/** The managed services a recipe's yaml names, in its order: none where it names none. */
export function recipeManaged(yaml: string): ReadonlyArray<string> | undefined {
  const managed = (recipeTierServices(yaml) ?? []).flatMap((service) =>
    service.role === "managed" ? [service.hostname] : [],
  );
  return managed.length === 0 ? undefined : managed;
}

/** The runtimes a recipe's tier brings up in its Mate's one import: none where it names none. */
export function recipeRuntimes(yaml: string): ReadonlyArray<RecipeRuntime> | undefined {
  const runtimes = (recipeTierServices(yaml) ?? []).flatMap(({ hostname, role }) =>
    role === "managed" ? [] : [{ hostname, role }],
  );
  return runtimes.length === 0 ? undefined : runtimes;
}

/**
 * The runtimes an added Mate's workspace brings, named from the press so its line under the
 * workspace stands from the first frame, as its recipe named them. A New project's first Mate has
 * none.
 */
export function creationRuntimes(birth: NewProjectBirth): ReadonlyArray<RecipeRuntime> | undefined {
  return birth.adds?.runtimes;
}

/**
 * What a Mate's view names before its project lists them — its workspace's runtimes: the
 * creation's ask, which this tab holds all session.
 */
export function comingPlanned(made: NewProjectBirth | undefined): {
  readonly runtimes?: ReadonlyArray<RecipeRuntime>;
} {
  const runtimes = made === undefined ? undefined : creationRuntimes(made);
  return runtimes === undefined ? {} : { runtimes };
}

/**
 * The steps this tab runs for a creation, as its view draws them under its project's row: a New
 * project registered and created, then its Mate's one import, which HQ's birth runs; an added
 * Mate's import follows once its copy is created. Each step carries its state and the full reason
 * when it stops.
 */
export function creationSubsteps(birth: NewProjectBirth): ReadonlyArray<ArrivalSubstep> {
  const said = (
    id: string,
    label: string,
    state: ArrivalSubstep["state"],
    why?: string,
  ): ArrivalSubstep => ({ id, label, state, ...(why === undefined ? {} : { why }) });
  const container = said("container", "Its computer", "waiting");
  if (birth.adds === undefined) {
    const own = (id: string, label: string, step: NewProjectStep): ArrivalSubstep => {
      const state = stateOf(birth, step);
      return said(id, label, state, state === "failed" ? birth.failed?.reason : undefined);
    };
    return [
      own("registered-project", "Registered", "registry"),
      own("created", "Created", "create"),
      container,
    ];
  }
  const created: ArrivalSubstep =
    birth.failed !== null
      ? said("created", "Created", "failed", birth.failed.reason)
      : said("created", "Created", birth.projectId === null ? "active" : "done");
  return [created, container];
}
