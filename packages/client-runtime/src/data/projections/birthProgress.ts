import type { BirthDeleteSaid } from "../heldPresses.ts";
import { clockWords, localeClock } from "@t3tools/shared/dateWords";
import { serviceStands } from "../../zerops/platformStatus.ts";
import type { ServiceStatus } from "../../zerops/platformStatus.ts";
import { readBirthIntent } from "../../zerops/birthIntent.ts";
import { mateContainerOf } from "../../zerops/containerAddress.ts";
import {
  HQ_BIRTH_LEFT,
  type HqBirth,
  type HqBirthLeft,
  type HqBirthOffer,
  type HqBirthState,
  type HqOperation,
} from "../../zerops/hq/client.ts";
import { hqMateOffers } from "../../zerops/hq/placement.ts";
import type { ProcessValue } from "../../zerops/projectProcesses.ts";
import { hqBirthDeletionsScope } from "../families/hqBirthDeletion.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { currentScope } from "./projectPress.ts";
import { hqStructuresScope } from "../families/hqNavigation.ts";
import { hqNavigation } from "./hqNavigation.ts";
import { organizationProjects, rosterAnswered } from "./projects.ts";
import { projectServices } from "./services.ts";
import { projectProcesses } from "./processes.ts";
import { firstBuildState } from "./firstBuild.ts";
import {
  accessLostLine,
  operationFailureWords,
  platformErrorLine,
  waitingWords,
  type WaitingPress,
} from "../../zerops/hq/operationFailure.ts";

export interface BirthEvidence {
  readonly birth: Pick<HqBirth, "operation" | "projectId" | "importProcessId">;
  readonly importProcess?: ProcessValue;
  /** The bound project's retained process facts, including a service's import and first build. */
  readonly processes?: ReadonlyArray<ProcessValue>;
  /** `undefined` is unread, `null` is absent, and `several` is an ambiguous live read. */
  readonly service:
    | { readonly id: string; readonly status: ServiceStatus }
    | "several"
    | null
    | undefined;
}

export interface BirthProgress {
  readonly phase:
    | "creating-project"
    | "project-created"
    | "import-accepted"
    | "container-starting"
    | "deleting-project";
  readonly next:
    | { readonly kind: "blocked" }
    | {
        readonly kind: "wait";
        readonly for:
          | "hq"
          | "service-observation"
          | "service"
          | "several-services"
          | "container"
          | "hello";
      };
  /** What Zerops reported of its import or container: why it needs attention, or null. */
  readonly reason: string | null;
}

/** HQ stopped the birth (`state`): its own card says why and offers its ways on. */
export const birthStopped = (state: HqBirthState): boolean =>
  state === "failed" || state === "waiting_for_maker";

/**
 * What a person is offered of HQ's offers for a birth: Continue and End as HQ names its reader; Delete of
 * the birth alone where they may add a Mate to its application (`addMate`); its project's deletion
 * where HQ offers them the Mate's record (`editRecord`). Each permission is read live, else false.
 */
function birthOffersFor(
  offers: ReadonlyArray<HqBirthOffer>,
  person: { readonly addMate: boolean; readonly editRecord: boolean },
): ReadonlyArray<HqBirthOffer> {
  return offers.filter(
    (offer) =>
      offer === "continue" ||
      offer === "end" ||
      (offer === "delete" ? person.addMate : person.editRecord),
  );
}

/**
 * The Delete a person is offered on a birth, the one answer the menu, the birth's row and the
 * project's deletion page read: of the birth alone (`birth`), of its project (`project`), drawn
 * and not pressable (`held`: its operation runs, HQ offers no Delete meanwhile, and the person
 * holds the Mate's record, so its project's deletion comes to them when the operation ends or
 * waits for its maker), or none (`null`: HQ offers none to this person, or a deletion of it runs).
 */
export type BirthDelete = "birth" | "project" | "held" | null;

/**
 * An application's births as its deletion reads them: each by its project, once it has one, and the
 * Mate's and the Zerops project's names its plan carries. HQ's deletion of the application takes
 * them itself. An adoption under way (`adoption`) goes first by its own Delete, which HQ starts in the
 * same write: `held` while HQ still sets it up and would refuse that Delete.
 */
export function appBirthsOf(
  births: ReadonlyArray<SharedBirth>,
  appId: string | undefined,
): ReadonlyArray<{
  readonly id: string;
  readonly projectId: string | null;
  readonly name: string | undefined;
  readonly projectName: string | undefined;
  readonly adoption?: "goes" | "held";
}> {
  return births
    .filter((birth) => birth.appId === appId)
    .map((birth) => ({
      id: birth.id,
      projectId: birth.projectId,
      name: birth.intent?.placement.name,
      projectName: birth.intent?.projectName,
      ...(birth.adopted === true
        ? { adoption: birth.deletes === "held" ? ("held" as const) : ("goes" as const) }
        : {}),
    }));
}

/** A request on a running or stopped birth itself, offered as HQ names its reader. */
export type BirthStep = Extract<HqBirthOffer, "continue" | "end">;
const isBirthStep = (offer: HqBirthOffer): offer is BirthStep =>
  offer === "continue" || offer === "end";

/** The Continue and End a person is offered on a birth (`birthOffersFor`). */
export function birthStepsFor(
  offers: ReadonlyArray<HqBirthOffer>,
  person: { readonly addMate: boolean; readonly editRecord: boolean },
): ReadonlyArray<BirthStep> {
  return birthOffersFor(offers, person).filter(isBirthStep);
}

export function birthDeleteOf(
  birth: { readonly state: HqBirthState; readonly offers: ReadonlyArray<HqBirthOffer> },
  person: { readonly addMate: boolean; readonly editRecord: boolean },
  phase: BirthProgress["phase"],
  deleting: boolean,
): BirthDelete {
  if (deleting) return null;
  const offers = birthOffersFor(birth.offers, person);
  if (offers.includes("delete")) return "birth";
  if (offers.includes("delete_project")) return "project";
  return birth.state === "running" &&
    phase !== "deleting-project" &&
    person.editRecord &&
    !birth.offers.includes("delete") &&
    !birth.offers.includes("delete_project")
    ? "held"
    : null;
}

export interface SharedBirth {
  readonly says?: HqBirth["says"];
  readonly endedAt?: number;
  readonly observedAt?: number;
  readonly linkRefusal?: HqBirth["linkRefusal"];
  readonly id: string;
  readonly appId: string;
  readonly appName: string;
  readonly face: string;
  readonly madeBy?: string;
  readonly chief?: boolean;
  readonly adopted?: true;
  /**
   * What an adopted birth's attempt may have written to the project, in
   * HQ's order (`births[].left`); absent for any other birth.
   */
  readonly left?: ReadonlyArray<HqBirthLeft>;
  readonly projectId: string | null;
  readonly importProcessId: string | null;
  readonly intent: ReturnType<typeof readBirthIntent>;
  /** When HQ accepted its operation, wall ms by HQ's clock. */
  readonly startedAt: number;
  readonly progress: BirthProgress;
  /** Its lifecycle state, HQ's. */
  readonly state: HqBirthState;
  /** HQ's Continue and End as HQ names its reader; its Delete is `deletes`. */
  readonly offers: ReadonlyArray<BirthStep>;
  /** The Delete this person is offered on it (`birthDeleteOf`). */
  readonly deletes: BirthDelete;
  /** What this window says beside that Delete: its answer was lost, or HQ refused it after. */
  readonly deleteSaid?: string;
  /** Its operation's failure as HQ sent it; absent while it has none. */
  readonly failure?: NonNullable<HqBirth["operation"]["failure"]>;
  /** Its deletion while HQ still runs it, including a wait for its maker. */
  readonly deletion?: HqOperation;
}

export interface SharedBirthState {
  readonly read: "pending" | "answered" | "failed";
  readonly open: ReadonlyArray<SharedBirth>;
  /**
   * Mates whose admitted hello ended their birth, with the birth's id HQ retains on the linked Mate
   * (`mate.birthId`): where a birth's address (`/mate/new/$birthId`) leads once it has ended.
   */
  readonly born: ReadonlyArray<{ readonly birthId: string; readonly projectId: string }>;
}

export const UNREAD_BIRTHS: SharedBirthState = { read: "pending", open: [], born: [] };

export type MateBirthRead =
  | { readonly kind: "unread" }
  | { readonly kind: "none" }
  | { readonly kind: "open"; readonly birth: SharedBirth };

/** Only a complete HQ navigation answer can establish that a Mate has no open birth. */
export function mateBirthReadOf(births: SharedBirthState, projectId: string): MateBirthRead {
  if (births.read !== "answered") return { kind: "unread" };
  const birth = births.open.find((entry) => entry.projectId === projectId);
  return birth === undefined ? { kind: "none" } : { kind: "open", birth };
}

/**
 * Where a birth's address leads: its open birth, the Mate it ended in, still being read, or
 * nowhere this person's HQ answer proves (a read that failed, a birth of another organization).
 */
export type BirthAddress =
  | { readonly kind: "reading" }
  | { readonly kind: "open"; readonly birth: SharedBirth }
  | { readonly kind: "born"; readonly projectId: string }
  | { readonly kind: "unknown" };

export function birthAddressOf(births: SharedBirthState, birthId: string): BirthAddress {
  if (births.read === "pending") return { kind: "reading" };
  const birth = births.open.find((entry) => entry.id === birthId);
  if (birth !== undefined) return { kind: "open", birth };
  const born = births.born.find((entry) => entry.birthId === birthId);
  return born === undefined ? { kind: "unknown" } : { kind: "born", projectId: born.projectId };
}

export const sharedBirths: Projection<
  { readonly orgId: string; readonly personId: string },
  SharedBirthState
> = {
  name: "sharedBirths",
  keyOf: ({ orgId, personId }) => `${orgId}/${personId}`,
  derive: (read, { orgId, personId }) => {
    const navigation = read.derived(hqNavigation, orgId);
    const structure = navigation.structure;
    const birthRead =
      navigation.unavailableReason !== undefined || navigation.updateRequired
        ? "failed"
        : navigation.read === "read"
          ? "answered"
          : navigation.retrying
            ? "failed"
            : "pending";
    if (structure === null || birthRead !== "answered")
      return { ...UNREAD_BIRTHS, read: birthRead };
    const roster = read.derived(organizationProjects, orgId);
    const current = roster.complete && read.derived(rosterAnswered, orgId);
    const membership = read.fact("organizationUser", orgId);
    const roleLive = membership.kind === "known" && read.phase(membership.scope) === "live";
    const roleCurrent = personId !== "" && current && roleLive;
    const deletions = read.members(hqBirthDeletionsScope(orgId)).ids.flatMap((id) => {
      const fact = read.fact("hqBirthDeletion", id);
      if (fact.kind !== "known" || fact.value.outcome !== undefined) return [];
      const operation = fact.value.operation;
      return operation.failure !== undefined && operation.continueBy === undefined
        ? []
        : [fact.value];
    });
    const live = currentScope(read, hqStructuresScope(orgId));
    const open = structure.apps.flatMap((app) =>
      (app.births ?? []).map((birth): SharedBirth => {
        const projectId = birth.projectId ?? null;
        const importFact =
          birth.importProcessId === undefined
            ? undefined
            : read.fact("process", birth.importProcessId);
        const services =
          projectId === null ? undefined : read.derived(projectServices, { orgId, projectId });
        const processes =
          projectId === null
            ? undefined
            : read.derived(projectProcesses, { orgId, projectId }).retained;
        const container =
          services?.services === undefined || !services.live
            ? undefined
            : mateContainerOf(services.services);
        const service =
          container === undefined
            ? undefined
            : container.kind === "one"
              ? container.service
              : container.kind === "none"
                ? null
                : "several";
        const progress = birthProgressOf({
          birth,
          ...(importFact?.kind === "known" ? { importProcess: importFact.value } : {}),
          ...(processes === undefined ? {} : { processes }),
          service,
        });
        const authorized = roleCurrent && app.can?.add_mate?.allow === true;
        const offer = projectId === null ? undefined : hqMateOffers(structure, projectId);
        const editRecord = offer?.held === true && offer.edit.kind === "allowed";
        const placement = projectId === null ? undefined : read.fact("placement", projectId);
        const projectOperation =
          placement?.kind === "known" ? placement.value.operation : undefined;
        const deletion =
          deletions.find((entry) => entry.birthId === birth.id)?.operation ??
          (projectOperation?.kind === "birth_deletion" ? projectOperation : undefined);
        const deletes = birthDeleteOf(
          birth,
          { addMate: authorized, editRecord },
          progress.phase,
          deletion !== undefined,
        );
        const said = (birth as BirthDeleteSaid).deleteSaid;
        return {
          id: birth.id,
          appId: app.id,
          appName: app.name,
          face: birth.face,
          says: birth.says,
          linkRefusal: birth.linkRefusal,
          ...(live && birth.operation.endedAt && projectOperation?.kind !== "mate_deletion"
            ? { endedAt: Date.parse(birth.operation.endedAt) }
            : {}),
          ...(birth.madeBy === undefined ? {} : { madeBy: birth.madeBy }),
          ...(birth.chief === undefined ? {} : { chief: birth.chief }),
          projectId,
          ...(birth.adopted === true ? { adopted: true as const } : {}),
          ...(birth.left === undefined
            ? {}
            : {
                left: birth.left.filter((left): left is HqBirthLeft =>
                  (HQ_BIRTH_LEFT as ReadonlyArray<string>).includes(left),
                ),
              }),
          importProcessId: birth.importProcessId ?? null,
          intent: readBirthIntent(birth.intent),
          startedAt: Date.parse(birth.operation.acceptedAt),
          progress,
          state: birth.state,
          offers: birthStepsFor(birth.offers, { addMate: authorized, editRecord }),
          deletes: said?.held === true && deletes === "birth" ? ("held" as const) : deletes,
          ...(said === undefined || (deletes !== "birth" && deletes !== "held")
            ? {}
            : { deleteSaid: said.line }),
          ...(birth.operation.failure === undefined ? {} : { failure: birth.operation.failure }),
          ...(deletion === undefined ? {} : { deletion }),
        };
      }),
    );
    const openIds = new Set(open.map(({ id }) => id));
    const born = structure.apps.flatMap((app) =>
      app.projects.flatMap((project) =>
        project.mate?.birthId != null && !openIds.has(project.mate.birthId)
          ? [{ birthId: project.mate.birthId, projectId: project.projectId }]
          : [],
      ),
    );
    return { read: birthRead, open, born };
  },
  equals: sameValue,
};

/** The steps of a Mate coming up, in the order it takes them; `late`: preparing, past its usual. */
export type ArrivalStep = "creating" | "setting-up" | "preparing" | "late" | "starting" | "opening";

/** Each stage's words for a running birth, a stopped birth and its detail page. */
const BIRTH_STAGE: Record<
  BirthProgress["phase"],
  { step?: ArrivalStep; going: string; stopped: string; detail: string }
> = {
  "creating-project": {
    step: "creating",
    going: "Creating its project…",
    stopped: "Setup stopped while creating its project",
    detail: "Creating project",
  },
  "project-created": {
    step: "setting-up",
    going: "Its project is made, setting it up…",
    stopped: "Setup stopped after its project was created",
    detail: "Project created",
  },
  "import-accepted": {
    step: "preparing",
    going: "Making its services…",
    stopped: "Setup stopped while its services were being made",
    detail: "Import accepted",
  },
  "container-starting": {
    step: "starting",
    going: "Starting its computer…",
    stopped: "Setup stopped while its computer was starting",
    detail: "Container starting",
  },
  "deleting-project": {
    going: "Deleting its project…",
    stopped: "Setup stopped while deleting its project",
    detail: "Deleting project",
  },
};

const FAILURE_STEP: Record<NonNullable<SharedBirth["failure"]>["step"], string> = {
  create: "Creating project",
  watch: "Setting up project",
  access: "Granting project access",
  settings: "Updating project settings",
  key: "Creating project key",
  import: "Importing services",
  restart: "Restarting the Mate service",
  delete: "Deleting project",
  prove: "Proving project deletion",
  zerops: "Reaching Zerops",
};

/** Zerops' code for a call the caller's role may not make. */
const ZEROPS_INSUFFICIENT_PERMISSIONS = "insufficientPermissions";

/** A birth whose project Zerops refused to the person's role, in plain words. */
export const CREATE_PROJECT_ROLE_REFUSED =
  "Your Zerops role can't create projects in this organization. Ask an Owner or Admin to let you create projects, or to add the Mate for you.";

export function helloDeadline(birth: SharedBirth): number | undefined {
  const { endedAt, progress } = birth;
  if (
    birth.state !== "awaiting_link" ||
    (birth.says && birth.says.word !== "awaiting_link") ||
    birth.projectId === null ||
    birth.deletion ||
    birth.failure ||
    birth.linkRefusal ||
    progress.reason !== null ||
    progress.next.kind !== "wait" ||
    progress.next.for !== "hello" ||
    endedAt === undefined ||
    !Number.isFinite(endedAt) ||
    endedAt < birth.startedAt
  )
    return undefined;
  return endedAt + 600_000;
}

/** What its reader may press on a stopped birth: HQ's ways on, and Delete where HQ offers it. */
export const birthPresses = ({ offers, deletes }: SharedBirth) => [
  ...offers,
  ...(deletes === "birth" || deletes === "project" ? (["delete"] as const) : []),
];

/** The row, detail and actions of a birth, from HQ's state and offers and Zerops' evidence. */
export function birthPresentation(
  birth: SharedBirth,
  nowMs = birth.observedAt,
): {
  readonly silent?: true;
  readonly line: string;
  readonly row: string;
  /** The step it is on; absent where it is stopped, waits on somebody or is being deleted. */
  readonly step?: ArrivalStep;
  readonly stopped: boolean;
  /** A birth that failed before its Mate was added, said plainly over `line`'s why. */
  readonly headline?: string;
  readonly attention: boolean;
  readonly actions: ReadonlyArray<"continue-operation" | "end-operation" | "delete">;
  readonly waitsOnMaker: boolean;
  readonly press: WaitingPress;
} {
  if (birth.deletion !== undefined) {
    const { failure, continueBy, offers = [] } = birth.deletion;
    const continues = offers.includes("continue");
    const line =
      failure === undefined
        ? "Deleting Mate setup"
        : operationFailureWords(failure, "birth_deletion");
    return {
      row: line,
      line,
      stopped: failure !== undefined,
      attention: failure !== undefined,
      waitsOnMaker: continueBy !== undefined && !continues,
      press: waitingWords(failure?.code ?? "").press,
      actions: [
        ...(continues ? ["continue-operation" as const] : []),
        ...(offers.includes("end") ? ["end-operation" as const] : []),
      ],
    };
  }
  const { phase, next, reason } = birth.progress;
  const stage = BIRTH_STAGE[phase];
  const stopped = birthStopped(birth.state);
  const continues = birth.offers.includes("continue");
  const waits = birth.state === "waiting_for_maker";
  const failure = birth.failure;
  const platformError =
    failure === undefined
      ? null
      : platformErrorLine(failure, waits ? (continues ? "continue" : "maker-continues") : "ended");
  const waiting =
    waits && failure?.code === "token_expired"
      ? continues
        ? "Its Zerops sign-in ran out before it finished."
        : "Its maker can continue it."
      : null;
  const accessLost = waits && failure !== undefined ? accessLostLine(failure, continues) : null;
  const cleanupRefused =
    phase === "deleting-project" &&
    birth.state === "failed" &&
    failure?.origin === "zerops" &&
    failure.step === "delete";
  // Zerops refused its project to the person's role: said as who lacks which right and what to
  // do; Zerops' own words stay under Details (`operationFailureDetails`).
  const roleRefused =
    failure?.origin === "zerops" &&
    failure.step === "create" &&
    failure.code === ZEROPS_INSUFFICIENT_PERMISSIONS
      ? CREATE_PROJECT_ROLE_REFUSED
      : null;
  const failureWords =
    roleRefused ??
    platformError ??
    accessLost ??
    waiting ??
    (failure === undefined
      ? null
      : cleanupRefused
        ? `Mate could not delete the project${birth.intent?.projectName ? ` ${birth.intent.projectName}` : ""} it created: delete it in Platform. ${operationFailureWords(failure, "birth")}`
        : phase === "deleting-project" &&
            (failure.code === "chief_already_registered" ||
              failure.code === "another_persons_chief")
          ? operationFailureWords(failure, "birth")
          : `${FAILURE_STEP[failure.step]} · ${operationFailureWords(failure, "birth")}`);
  const detail =
    reason ??
    (next.kind === "blocked"
      ? "Zerops reported that the step failed or was canceled"
      : {
          hq: null,
          "service-observation": "Waiting for Zerops service information",
          service: "The Mate service has not appeared in Platform",
          "several-services": "Several Mate services are present in the project",
          container: "Waiting for the Mate container to start",
          hello: "Waiting for the Mate to link",
        }[next.for]);
  const deadline = helloDeadline(birth);
  const silent = deadline !== undefined && nowMs !== undefined && nowMs >= deadline;
  const made = silent ? clockWords(birth.endedAt!, "time", localeClock()) : undefined;
  const warning =
    made === undefined
      ? undefined
      : `${birth.intent?.placement.name ?? "Mate"} was made at ${made} and has not connected. Look at its project in Platform${birth.deletes === "project" || birth.deletes === "birth" ? ", or delete it" : ""}.`;
  const said = birth.says?.line;
  // A failure's own words know who continues it; HQ's line speaks to every reader alike.
  const words = reason ?? failureWords ?? warning ?? said;
  const attention =
    silent ||
    stopped ||
    reason !== null ||
    next.kind === "blocked" ||
    (next.kind === "wait" && next.for === "several-services");
  return {
    ...(silent ? { silent: true } : {}),
    row: words ?? (attention ? stage.stopped : stage.going),
    ...(attention ||
    (birth.says?.moving === false && birth.state !== "awaiting_link") ||
    failureWords !== null ||
    stage.step === undefined
      ? {}
      : { step: stage.step }),
    line:
      words ??
      (next.kind === "wait" && next.for === "hq"
        ? stage.going
        : [stage.detail, detail].filter((part) => part !== null).join(" · ")),
    stopped,
    ...(birth.state === "failed" && phase !== "deleting-project"
      ? {
          headline: `${birth.intent?.placement.name ?? "Mate"} could not be added to ${birth.appName}.`,
        }
      : {}),
    attention,
    waitsOnMaker: waits && !continues,
    press: waitingWords(failure?.code ?? "").press,
    actions: [
      ...(continues ? ["continue-operation" as const] : []),
      ...(birth.offers.includes("end") ? ["end-operation" as const] : []),
      ...(birth.deletes === "birth" || birth.deletes === "project" ? ["delete" as const] : []),
    ],
  };
}

const failureOf = (process: ProcessValue | undefined): string | null | undefined => {
  if (process?.status !== "FAILED" && process?.status !== "CANCELED") return undefined;
  return process.failReason ?? process.error?.message ?? null;
};

/**
 * How far a birth got: HQ's operation phase, and from its accepted import on, what the project's
 * services and processes say of its Mate. Whether it stopped and who continues it is HQ's `state`
 * and `offers`, never this. It uses only HQ's record and facts read from Zerops, never local
 * elapsed time.
 */
export function birthProgressOf(evidence: BirthEvidence): BirthProgress {
  const { birth } = evidence;
  const operation = birth.operation;
  const operationPhase =
    operation.phase === "delete_requested" ||
    operation.phase === "delete_accepted" ||
    operation.phase === "project_gone"
      ? "deleting-project"
      : operation.phase === "accepted" || operation.phase === "project_requested"
        ? "creating-project"
        : operation.phase === "import_accepted"
          ? "import-accepted"
          : "project-created";
  if (operationPhase !== "import-accepted" && operation.endedAt === undefined)
    return { phase: operationPhase, next: { kind: "wait", for: "hq" }, reason: null };

  const projectId = birth.projectId;
  const service = evidence.service === "several" ? undefined : evidence.service;
  const matchingImports =
    service == null
      ? []
      : (evidence.processes ?? []).filter(
          (process) =>
            process.projectId === projectId &&
            process.actionName === "stack.create" &&
            process.serviceStackIds.includes(service.id),
        );
  const correlatedImport = matchingImports.length === 1 ? matchingImports[0] : undefined;
  const importProcess =
    evidence.importProcess !== undefined &&
    evidence.importProcess.projectId === projectId &&
    evidence.importProcess.id === birth.importProcessId
      ? evidence.importProcess
      : birth.importProcessId !== undefined &&
          (birth.importProcessId === service?.id || birth.importProcessId === correlatedImport?.id)
        ? correlatedImport
        : undefined;
  const importFailure = failureOf(importProcess);
  const phase = service != null ? "container-starting" : "import-accepted";
  if (importFailure !== undefined)
    return { phase, next: { kind: "blocked" }, reason: importFailure };
  const build = firstBuildState(
    // The rows a birth holds are what the account happened to read: they rule no build out.
    evidence.processes && { processes: evidence.processes, wholeSince: null },
    service,
  );
  const stands = serviceStands(service?.status);
  const containerReason =
    build.kind === "failed"
      ? build.why
      : stands === "failed"
        ? "Container failed."
        : stands === "stopped"
          ? "Container stopped."
          : null;
  return {
    phase,
    next: {
      kind: "wait",
      for:
        evidence.service === "several"
          ? "several-services"
          : service === undefined
            ? "service-observation"
            : service === null
              ? "service"
              : stands === "running"
                ? "hello"
                : "container",
    },
    reason: containerReason,
  };
}
