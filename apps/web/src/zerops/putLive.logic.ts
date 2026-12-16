/**
 * *Put it live*: the one step from a Mate's first result to an app people can open. Two doors
 * offer it, production's row on the overview card and on the project page, each from one slot at
 * the row's end (`productionSlotOf`); its sheet is the release sheet's steps from ready to live
 * (`putLiveSheetOf`), with one other answer, that production already runs elsewhere. HQ makes
 * production and releases to it as its `put_live` operation, which every device reads alike.
 *
 * Pure: what each door's slot holds, what the sheet says and offers, and where HQ's run stands.
 */
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { RECIPE_TIER_PATHS } from "@t3tools/shared/hqRecipe";
import { hqOperationOf, operationFailureWords } from "@t3tools/client-runtime/data";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import type { GroupFlowProduction, ProductionOffer } from "@t3tools/client-runtime/zerops";
import type { RolloutStep } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { PROCESS_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { WaitingWords } from "@t3tools/client-runtime/data";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import type { HqOperationFailure } from "@t3tools/shared/hqOperationFailure";
import type { GroupEnvironmentRowInput } from "@t3tools/client-runtime/zerops";
import {
  partName,
  recipeTierRunning,
  recipeTierServices,
  recipeTierServiceTypes,
  type ZeropsCorePackage,
  serviceTypeWords,
} from "@t3tools/client-runtime/zerops";

/** Why a setup waits while another environment of the application is being set up. */
export const PUT_LIVE_AFTER_CREATION = "Another environment is being set up first.";

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

/**
 * Where an application's *Put it live* stands: HQ runs it as its `put_live` operation, and its
 * navigation shows it on the application to every device (`hqOperationOf`). Nothing of it runs or
 * is remembered in a tab.
 *
 * - `going` — HQ makes production, or, `releasing`, releases to it; started at `startedAt` by `by`.
 * - `review` — production is made, and its release creates something the press did not approve or
 *   reads a value production's vault lacks: the person decides it in the release's review.
 * - `waiting` — it waits for its maker: their Continue (`id`) carries it on.
 * - `failed` — it stopped with HQ's failure; Put it live is offered again.
 */
export type PutLiveStanding =
  | { readonly kind: "none" }
  | {
      readonly kind: "going";
      readonly releasing: boolean;
      readonly startedAt: number | undefined;
      /** Its maker's Zerops user id (HQ's `madeBy`). */
      readonly by: string | undefined;
    }
  | { readonly kind: "review" }
  | {
      readonly kind: "waiting";
      readonly id: string;
      readonly yours: boolean;
      readonly press: WaitingWords["press"];
      readonly line: string;
      /** HQ offers the person reading its End. */
      readonly endable?: true;
    }
  | {
      readonly kind: "failed";
      readonly failure: HqOperationFailure;
      readonly unplacedProjectId?: string;
    };

const NOT_PUT_LIVE: PutLiveStanding = { kind: "none" };

/** HQ's phases of a `put_live` past production's own: the release. */
const RELEASING_PHASES: ReadonlySet<string> = new Set(["release_requested"]);

/** How the application's `put_live` operation stands, for the person HQ read it for. */
export function putLiveOf(operation: HqOperation | undefined): PutLiveStanding {
  const standing = hqOperationOf(operation, "put_live");
  switch (standing.kind) {
    case "none":
      return NOT_PUT_LIVE;
    case "going": {
      const started = operation === undefined ? Number.NaN : Date.parse(operation.acceptedAt);
      return {
        kind: "going",
        releasing: operation !== undefined && RELEASING_PHASES.has(operation.phase),
        startedAt: Number.isNaN(started) ? undefined : started,
        by: operation?.madeBy,
      };
    }
    case "needs":
      return standing.needs === "release_review" ? { kind: "review" } : NOT_PUT_LIVE;
    case "waiting":
      return {
        kind: "waiting",
        id: standing.id,
        yours: standing.yours,
        press: standing.press,
        line: standing.line,
        ...(standing.endable === true ? { endable: true as const } : {}),
      };
    case "failed":
      return {
        kind: "failed",
        failure: standing.failure,
        ...(standing.unplacedProjectId === undefined
          ? {}
          : { unplacedProjectId: standing.unplacedProjectId }),
      };
  }
}

/**
 * How far a run is, as its row's meter counts it: the press and every step before production
 * answers (setting production up, then its release's build, deploy and check), how many are done.
 */
export function putLiveMeter(
  standing: Extract<PutLiveStanding, { readonly kind: "going" }>,
  steps: ReadonlyArray<RolloutStep> | undefined,
): { readonly done: number; readonly total: number } {
  const own = (steps ?? []).filter((step) => step.name !== "live");
  const released = own.filter((step) => step.state === "done").length;
  return { done: 1 + (standing.releasing ? 1 + released : 0), total: 2 + Math.max(3, own.length) };
}

// ---------------------------------------------------------------------------
// The doors
// ---------------------------------------------------------------------------

/**
 * What production's row holds in its one slot, on the overview card and the project page alike:
 *
 * - `offer` — *Put it live*, which opens the sheet;
 * - `who-can` — who may put it live, where HQ refuses the reader;
 * - `nothing-yet` — nothing is merged to put live yet;
 * - `run` — the run's step, its meter and its clock; the row opens the sheet;
 * - `review` — its release waits for the reader's review, one press to it;
 * - `waiting` — it waits for its maker, whose press is Continue;
 * - `again` — it stopped: *Put it live again*, where the reader may, opens the sheet at the step
 *   that stopped;
 * - `place` — production's own line says the rest: live with its address, outside Mate, made with
 *   nothing deployed, or not read yet; no offer stands in it.
 */
export type ProductionSlot =
  | { readonly kind: "offer" }
  | { readonly kind: "who-can" }
  | { readonly kind: "nothing-yet" }
  | {
      readonly kind: "run";
      /** Setting production up, or releasing to it. */
      readonly step: "setting-up" | "releasing";
      readonly meter: { readonly done: number; readonly total: number };
      readonly since: number | undefined;
    }
  | { readonly kind: "review" }
  | { readonly kind: "waiting"; readonly press: string | undefined }
  | { readonly kind: "again"; readonly may: boolean }
  | { readonly kind: "place" };

/**
 * Where a door to the next release goes (the menu's release mark, *Next release*): while the
 * application has no production, Put it live, whose first production is that release, as the
 * doors' words say ("waits for its first production"); else the release's sheet.
 */
export function nextReleaseDoor(release: {
  readonly firstProduction: boolean;
}): "put-live" | "release" {
  return release.firstProduction ? "put-live" : "release";
}

/** The slot's words, the same on both doors. */
export const PRODUCTION_SLOT_WORDS = {
  notLive: "Not live yet",
  putLive: "Put it live",
  whoCan: "An Owner or Admin can put it live",
  nothingYet: "Nothing to put live yet",
  settingUp: "Setting up Production",
  /** The same where the row already names Production. */
  settingUpNamed: "Setting up",
  releasing: "Putting it live",
  review: "Waits for your review",
  reviewPress: "Review release",
  onHold: "On hold",
  failed: "Didn't go live",
  again: "Put it live again",
} as const;

/** Production's release as the application's flow says it, for its slot (`productionSlotOf`). */
export interface ProductionRelease {
  /** A release is on its way to it: HQ's release in flight, whatever its services read meanwhile. */
  readonly onItsWay: boolean;
  /** Its last release or deploy ended without landing. */
  readonly failed: boolean;
  /** HQ holds a release's rollout in it, whatever its state: a release reached it. */
  readonly rolledOut: boolean;
}

/**
 * Production's release from its flow (`groupFlow`'s production) and HQ's navigation of its release
 * (`projectRelease`: the tag in flight, the last one that failed, whether HQ holds a rollout),
 * never from the platform's state of its services, which a first release's services being created,
 * a cold load or a failed read leaves unknown or absent.
 */
export function productionReleaseOf(input: {
  readonly production: GroupFlowProduction;
  readonly inFlight: string | null | undefined;
  readonly failed: string | null | undefined;
  readonly rolledOut: boolean;
}): ProductionRelease {
  const { production } = input;
  return {
    onItsWay: production.kind === "releasing" || input.inFlight != null,
    failed: production.kind === "deploy-failed" || input.failed != null,
    rolledOut: input.rolledOut,
  };
}

/**
 * The one rule for production's slot (`ProductionSlot`), read by both doors: a run HQ shows on the
 * application first, whatever production stands as meanwhile; then, where production is not held,
 * what HQ offers the reader (`ProductionOffer`); else production's own line. The review is the
 * release's own step: once a release is on its way to production, failed there, or HQ holds a
 * rollout of one there, its line says where the release stands, however long HQ's run still reads
 * as waiting for it (HQ keeps an ended Put it live's `needs` until the next start).
 */
export function productionSlotOf(input: {
  readonly standing: PutLiveStanding;
  readonly offer: ProductionOffer;
  /** Production's release steps in production, while the run releases to it. */
  readonly steps?: ReadonlyArray<RolloutStep> | undefined;
  /** Production's release as its flow says it (`productionReleaseOf`). */
  readonly production?: ProductionRelease | undefined;
}): ProductionSlot {
  const { standing } = input;
  switch (standing.kind) {
    case "going":
      return {
        kind: "run",
        step: standing.releasing ? "releasing" : "setting-up",
        meter: putLiveMeter(standing, input.steps),
        since: standing.startedAt,
      };
    case "review":
      return input.production?.onItsWay === true ||
        input.production?.failed === true ||
        input.production?.rolledOut === true
        ? { kind: "place" }
        : { kind: "review" };
    case "waiting":
      return { kind: "waiting", press: standing.yours ? standing.press : undefined };
    case "failed":
      return { kind: "again", may: input.offer === "offered" };
    case "none":
      switch (input.offer) {
        case "offered":
          return { kind: "offer" };
        case "refused":
          return { kind: "who-can" };
        case "nothing-yet":
          return { kind: "nothing-yet" };
        case "none":
          return { kind: "place" };
      }
  }
}

// ---------------------------------------------------------------------------
// The sheet
// ---------------------------------------------------------------------------

/**
 * Where the sheet stands, from ready to live: its steps stay the same rows throughout, so nothing
 * moves; only their marks and the press's slot change.
 */
export type PutLiveAt = "ready" | "running" | "review" | "waiting" | "failed" | "live";

export interface PutLiveSheetView {
  readonly at: PutLiveAt;
  readonly title: string;
  /**
   * The press on the reader's step: Put it live, or again; the review; the maker's Continue.
   * `held` while it waits (who it is for not answered, or `hold`). None where nothing is theirs.
   */
  readonly press:
    | {
        /**
         * `ask-to-add`: the reader's Mate is asked to add the parts production's setup lacks;
         * `ask-to-fix`: to fix what HQ's review of the first release found.
         */
        readonly act: "put-live" | "review" | "continue" | "ask-to-add" | "ask-to-fix";
        readonly label: string;
        readonly held: boolean;
      }
    | undefined;
  /** Why the press waits, beyond who it is for, said once under the steps. */
  readonly hold: string | undefined;
  /** *Already live elsewhere…* stands beside the press: the sheet's one other answer. */
  readonly elsewhere: boolean;
  /**
   * The sheet opens on *Already live elsewhere…*: HQ offers the reader only that answer, and
   * nothing of a run or of production stands. Once pressed, made or live, the steps stay.
   */
  readonly elsewhereOnly: boolean;
  /** Who it is for may still be answered; once pressed, the answer stands as a fact. */
  readonly shapeOpen: boolean;
}

/**
 * HQ's review of the first release before anything is set up (S18a with no production): `checking`
 * while HQ reads it; `blocked` where its findings stop the release, `blocked-mate` where their fix
 * is the Mate's (`problemSaid`'s `asksMate`); `refused` where HQ refuses the reader the release
 * itself, in its words (who can put it live: `not_app_merger`, `not_releaser`); `clear` once it
 * passed, or where it could not be asked — HQ's own start reviews it again and refuses before it
 * creates anything.
 */
export type FirstRelease =
  | "checking"
  | "clear"
  | "blocked"
  | "blocked-mate"
  | { readonly refused: string };

const FIRST_RELEASE_CHECKING = "Checking that its first release can go out…";
const FIRST_RELEASE_BLOCKED =
  "Its first release can't go out as the project stands, so nothing is set up yet.";

/** The sheet's titles, by where it stands; a live one names its version. */
const SHEET_TITLE: { readonly [At in Exclude<PutLiveAt, "live">]: string } = {
  ready: "Put it live",
  running: "Putting it live",
  review: PRODUCTION_SLOT_WORDS.review,
  waiting: PRODUCTION_SLOT_WORDS.onHold,
  failed: PRODUCTION_SLOT_WORDS.failed,
};

/**
 * What the sheet says and offers now, on any device: HQ's run first — under way (or pressed here,
 * before HQ shows it), at its review, waiting for its maker, stopped; with no run, live where HQ
 * holds production, else ready. The press is the reader's only where HQ offers them production
 * (`offered`); it waits for who it is for where the setup files ask it (`shapes`), and for `hold`.
 * Where production's setup files leave out a part stage runs (`lacking`), Put it live is not
 * offered: it would bring production up without that part. The sheet names what is missing, and
 * its one press asks the reader's Mate (`asker`) to add it.
 */
export function putLiveSheetOf(input: {
  readonly standing: PutLiveStanding;
  /** Pressed here, and HQ has not answered yet. */
  readonly pressedHere: boolean;
  /** HQ holds the application's production. */
  readonly placed: boolean;
  /** The version production runs, once live. */
  readonly version: string | undefined;
  /** HQ offers the reader production (`ProductionOffer` `offered`, or offered before a stop). */
  readonly offered: boolean;
  /** How many answers to who it is for the setup files give; `undefined` while read. */
  readonly shapes: number | undefined;
  readonly shape: ProductionShape | undefined;
  /** Why the press waits, where it does beyond who it is for. */
  readonly hold: string | undefined;
  /** The reader may say production runs elsewhere. */
  readonly elsewhereOffered: boolean;
  /**
   * HQ offers the reader that answer and no Zerops production. Its run's own production takes the
   * slot HQ offers, so this turns true under a run: only a ready sheet reads it.
   */
  readonly elsewhereOnly: boolean;
  /** The parts stage runs that production's setup files leave out (`partsProductionLacks`). */
  readonly lacking: ReadonlyArray<PartProductionLacks>;
  /** The reader's Mate in the project, asked to add them; none where the reader has none here. */
  readonly asker: string | undefined;
  /**
   * HQ's review of the first release, asked before anything is set up (`FirstRelease`): Put it live
   * is offered only once it passed, so production is never set up for a release that can't go out.
   */
  readonly firstRelease: FirstRelease;
}): PutLiveSheetView {
  const { standing } = input;
  const view = (at: PutLiveAt, rest: Partial<PutLiveSheetView> = {}): PutLiveSheetView => ({
    at,
    title: at === "live" ? liveTitle(input.version) : SHEET_TITLE[at],
    press: undefined,
    hold: undefined,
    elsewhere: false,
    elsewhereOnly: false,
    shapeOpen: false,
    ...rest,
  });
  const asks = (act: "ask-to-add" | "ask-to-fix", label: string, hold: string) => ({
    press: input.asker === undefined ? undefined : { act, label, held: false },
    hold,
    elsewhere: input.elsewhereOffered,
    shapeOpen: true,
  });
  const putLive = (label: string): Partial<PutLiveSheetView> => {
    if (input.hold !== undefined) return ready(label);
    if (input.lacking.length > 0)
      return asks(
        "ask-to-add",
        `Ask ${input.asker ?? ""} to add ${oneOrMany(input.lacking.length, "it", "them")}`,
        lacksWords(input.lacking),
      );
    const { firstRelease } = input;
    if (firstRelease === "checking") return ready(label, FIRST_RELEASE_CHECKING);
    if (firstRelease === "blocked-mate")
      return asks(
        "ask-to-fix",
        PROCESS_PRESS_WORDS.askToFix(input.asker ?? "").label,
        FIRST_RELEASE_BLOCKED,
      );
    if (firstRelease === "blocked")
      return { hold: FIRST_RELEASE_BLOCKED, elsewhere: input.elsewhereOffered, shapeOpen: true };
    if (typeof firstRelease === "object") return ready(label, firstRelease.refused);
    return ready(label);
  };
  const ready = (label: string, hold = input.hold): Partial<PutLiveSheetView> => ({
    press: {
      act: "put-live" as const,
      label,
      held:
        hold !== undefined ||
        input.shapes === undefined ||
        (input.shapes > 0 && input.shape === undefined),
    },
    hold,
    elsewhere: input.elsewhereOffered,
    shapeOpen: true,
  });
  if (input.pressedHere || standing.kind === "going") return view("running");
  switch (standing.kind) {
    case "review":
      return view("review", {
        press: { act: "review", label: PRODUCTION_SLOT_WORDS.reviewPress, held: false },
      });
    case "waiting":
      return view("waiting", {
        press:
          standing.yours && standing.press !== undefined
            ? { act: "continue", label: standing.press, held: false }
            : undefined,
        hold: standing.yours ? standing.line : WAITS_FOR_MAKER,
      });
    case "failed":
      return view("failed", input.offered ? putLive(PRODUCTION_SLOT_WORDS.again) : {});
    case "none":
      if (input.placed) return view("live");
      return view("ready", {
        ...(input.offered ? putLive(PRODUCTION_SLOT_WORDS.putLive) : {}),
        elsewhereOnly: input.elsewhereOnly,
      });
  }
}

/**
 * A runtime part stage runs that production's setup files leave out: its name as people read it
 * (`partName`), and the hostname stage runs it as.
 */
export interface PartProductionLacks {
  readonly part: string;
  readonly stageHostname: string;
}

/**
 * The runtime parts the application's stages run that production's setup files (`productionYaml`)
 * leave out, each once, in stage's order: a part is a stage service HQ deploys the application's
 * code to (a deploy it records there), and production has it where its setup names a service of
 * that part's name. Nothing while the stages' services are not read: no part is claimed missing
 * without stage running it. The client's own check because HQ has no verdict for it: HQ's review
 * of a first release judges production's tier and the release's entries, which come from that same
 * tier, so a part the tier leaves out is invisible to it. Once HQ judges production's tier against
 * stage's, this goes and the sheet reads HQ's finding.
 */
export function partsProductionLacks(input: {
  readonly environments: ReadonlyArray<Pick<GroupEnvironmentRowInput, "tier" | "services">>;
  readonly productionYaml: string;
}): ReadonlyArray<PartProductionLacks> {
  const production = new Set(
    (recipeTierServices(input.productionYaml) ?? []).map(({ hostname }) => partName(hostname)),
  );
  const lacking = new Map<string, PartProductionLacks>();
  for (const environment of input.environments) {
    if (environment.tier !== "stage") continue;
    for (const service of environment.services) {
      const part = partName(service.hostname);
      if (service.deploy === undefined || production.has(part) || lacking.has(part)) continue;
      lacking.set(part, { part, stageHostname: service.hostname });
    }
  }
  return [...lacking.values()];
}

/** "Production has no setup for api, which stage runs." */
export function lacksWords(lacking: ReadonlyArray<PartProductionLacks>): string {
  return `Production has no setup for ${listWords(lacking.map(({ part }) => part))}, which stage runs.`;
}

/** What the reader's Mate is asked, its composer written with it: the parts, and where they go. */
export function lacksProblem(lacking: ReadonlyArray<PartProductionLacks>): {
  readonly what: string;
  readonly ask: string;
} {
  const parts = listWords(lacking.map(({ part }) => part));
  const runs = listWords(lacking.map(({ stageHostname }) => stageHostname));
  return {
    what: `Production's setup files have no service for ${parts}, which stage runs as ${runs}`,
    ask: `Add ${parts} to production's setup file, ${RECIPE_TIER_PATHS.production}, as stage runs ${oneOrMany(lacking.length, "it", "them")}, so Put it live brings production up whole.`,
  };
}

const WAITS_FOR_MAKER = "It waits for the person who started it to continue it.";

const liveTitle = (version: string | undefined) =>
  version === undefined ? "It's live" : `${version} is live`;

/** What stopped a run, on the step it stopped at: HQ's failure in plain words. */
export const putLiveCause = (failure: HqOperationFailure): string => operationFailureWords(failure);

// ---------------------------------------------------------------------------
// Who it is for, and what the press approves
// ---------------------------------------------------------------------------

/** One answer to who production is for: its name, and the figures that tell it apart. */
export interface PutLiveShapeChoice {
  readonly shape: ProductionShape;
  readonly title: string;
  /** How many copies run, and whether Zerops bills for them: "3 copies · free". */
  readonly figures: string;
}

/** A service the press creates in production: its hostname, and what it runs in people's words. */
export interface PutLiveService {
  readonly hostname: string;
  /** "PostgreSQL 18", "Bun 1.4", "Object storage". */
  readonly kind: string;
}

/**
 * The services production's recipe creates, as the sheet names them before the press: each type in
 * the words the release's plan says it by ("PostgreSQL 18", "Valkey 9.0", "File storage"), a
 * runtime by its language and version ("Bun 1.4"), never its base image.
 */
export function putLiveServices(yaml: string): ReadonlyArray<PutLiveService> {
  return (recipeTierServiceTypes(yaml) ?? []).map(({ hostname, type }) => ({
    hostname,
    kind: type === undefined ? hostname : putLiveServiceKind(type),
  }));
}

const COPIES_FOR_CUSTOMERS = 2;

/**
 * The containers a highly available managed service runs on: three, a count its variant fixes (zcp's
 * platform knowledge, `themes/model.md`: `:single` = 1, `:ha` = 3; the published schema pins
 * Elasticsearch's at 3). Storage's highly available variants are left uncounted: what the sources
 * say of them disagrees, so the sheet claims no number for them.
 */
export function highlyAvailableCopies(type: string): number | undefined {
  return /^(?:seaweedfs|shared-storage)\b/u.test(type) ? undefined : 3;
}

/**
 * The two answers to who production is for, from its setup files, by their figures alone: how
 * many copies run and whether they are paid — the honest difference in cost, since no price list
 * the client can read exists. Trying it out runs one copy of each part on the free core package;
 * for real customers the services the files make highly available stay so, and each runtime runs
 * on at least two copies, on the paid one.
 */
export function putLiveShapes(yaml: string): ReadonlyArray<PutLiveShapeChoice> {
  const running = recipeTierRunning(yaml) ?? [];
  if (running.length === 0) return [];
  const counted = running.map((service) =>
    service.runtime
      ? Math.max(service.copies, COPIES_FOR_CUSTOMERS)
      : service.highlyAvailable
        ? highlyAvailableCopies(service.type)
        : 1,
  );
  const forCustomers = counted.reduce<number>((sum, copies) => sum + (copies ?? 0), 0);
  const uncounted = counted.some((copies) => copies === undefined);
  return [
    { shape: "small", title: "Trying it out", figures: `${copies(running.length)} · free` },
    {
      shape: "available",
      title: "For real customers",
      figures: `${uncounted ? "At least " : ""}${copies(forCustomers)} · paid`,
    },
  ];
}

/** The core package production's project is born on, by who it is for. */
export const putLiveCorePackage = (shape: ProductionShape): ZeropsCorePackage =>
  shape === "available" ? "SERIOUS" : "LIGHT";

const copies = (count: number) => `${count} ${oneOrMany(count, "copy", "copies")}`;

function putLiveServiceKind(type: string): string {
  const words = serviceTypeWords(type.replace(/^(?:alpine|ubuntu)\//u, ""));
  const at = words.indexOf(" · ");
  return (at === -1 ? words : words.slice(at + 3)).replace(/ app\b/u, "");
}
