/**
 * *Put live*: its two doors and its one sheet, every state.
 *
 * - Default: production's row on the overview card and on the project page, side by side, in each
 *   state its slot holds (`ProductionSlot`), then the place lines a live, outside or empty
 *   production stands as instead, then both together as the doors compose them
 *   (`productionRowsOf`): beside a production outside Mate, and after a stop that placed one.
 * - `?sheet=`: the sheet over them — `ready`, `answered`, `reading`, `running`, `releasing`,
 *   `review`, `review-other` (another's run at its review), `waiting`, `waiting-other` (another's
 *   run waiting for their Continue), `who-can` (HQ refuses the reader: who can, no press), `no-setup` (HQ allows it, production's
 *   setup file is absent: no press, why),
 *   `failed-placed` (a stop after production was placed: production's row carries on),
 *   `release-failed` (production placed, its first release stopped at a build Zerops never
 *   started: the way out on the step), `failed`, `failed-long` (a cause that wraps), `failed-who-can` (a colleague's stop, the reader refused), `retained` (a stop that left
 *   a project), `live`, `lacking` (HQ finds production's setup leaves out a part the project
 *   runs: its press asks the reader's Mate to fix it), `blocked` (HQ's review of the first release blocks it before
 *   anything is set up: its press asks the reader's Mate to fix it), `who` (HQ refuses the reader
 *   the release itself: the press held with its words), `again` (a read HQ could not make, its
 *   next step HQ's operator's: Check again beside it); `elsewhere` and `elsewhere-git` its other answer; `git` the Git form at its
 *   repository's token; `stage` the Stage sheet, with `&recipe=loading`
 *   and `&stage=running|done|blocked|stopped|waiting|waiting-other`.
 *
 * Served by the dev server at `/design-put-live.html` (`?theme=dark`). Fixtures only: nothing
 * here ships, and no route imports this module.
 */
import { clockWords } from "@t3tools/shared/dateWords";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { RepoListEntry } from "@t3tools/shared/hqChanges";
import type {
  ProcessReader,
  PutLiveProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import type { RolloutStep } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { RELEASE_STEPS_AHEAD } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { DEPLOY_NOT_BUILT, failedDeployWayOut } from "@t3tools/client-runtime/zerops/flow";
import * as Schema from "effect/Schema";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { StrictMode, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { Card } from "~/components/ui/card";
import { TooltipProvider } from "~/components/ui/tooltip";
import { GitEnvironmentForm } from "~/components/zerops/GitEnvironmentForm";
import { PlaceSheetDialog } from "~/components/zerops/PlaceSheetHost";
import { ProductionRowView } from "~/components/zerops/ProductionRow";
import { ProjectPlaceRow } from "~/components/zerops/project/ProjectPlaceRow";
import { ProductionPageRowView } from "~/components/zerops/project/ProductionPageRow";
import { PutLiveSheet } from "~/components/zerops/PutLiveSheet";
import { PutLiveConfirm } from "~/components/zerops/place/PutLiveConfirm";
import { StageSheet } from "~/components/zerops/StageSheet";
import { ZeropsUnplacedProject } from "~/components/zerops/ZeropsUnplacedProject";
import { OutsideProductionForm } from "~/components/zerops/project/OutsideProduction";
import { outsideAddressOf } from "~/components/zerops/project/outsideProduction.logic";
import type { PlaceLine as PlaceLineData } from "~/components/zerops/projects/projectCard.logic";
import type { ReviewReleaseRow } from "~/components/zerops/review/ZeropsReviewSurface";
import { PlaceLine } from "~/components/zerops/system";
import { DialogPopup } from "~/components/ui/dialog";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import { stageSheet, stageSheetNow, stageStandingOf } from "~/zerops/addStage.logic";
import { linesOn, PLATFORM_LIMITS, shapesSaying } from "~/zerops/productionPlan.logic";
import { wayOutStepPresses } from "~/zerops/releaseSheet.logic";
import {
  firstReleaseOf,
  makerOf,
  putLiveCause,
  putLivePlanServices,
  putLiveServices,
  putLiveShapes,
  putLiveSheetOf,
  productionRowsOf,
  productionSlotOf,
  type ProductionSlot,
  type PutLiveStanding,
} from "~/zerops/putLive.logic";
import { harnessPlaceVersion } from "./placeSitesFixtures";
import { OPERATION_PRESS_REFUSED, type OperationPresses } from "~/zerops/useOperationPresses";
import { cn } from "~/lib/utils";
import "../index.css";

/** Who may decide a release, as HQ says it to anyone else. */
const REVIEWERS = "Releasing needs the right to merge changes and access to Production.";

const params = new URLSearchParams(location.search);
const SHEET = params.get("sheet");
const RECIPE_READING = params.get("recipe") === "loading";
/** The Stage sheet's state: `ready`, `running`, `done`, `blocked` or `stopped`. */
const STAGE = params.get("stage") ?? "ready";
/**
 * A waiting run's presses after a press (`&press=continuing|ending|refused`): its Continue on its
 * way, its End on its way, or HQ's refusal under them; untouched without it.
 */
const PRESS = params.get("press");
const pressOf = (word: string, busy: boolean, held: boolean) => ({
  word,
  busy,
  held,
  press: () => {},
});
const WAITING: OperationPresses | undefined =
  PRESS === "continuing"
    ? {
        continue: pressOf("Continuing…", true, true),
        end: pressOf("End", false, true),
        busy: true,
        failure: null,
        line: null,
      }
    : PRESS === "ending"
      ? {
          continue: pressOf("Continue", false, true),
          end: pressOf("Ending…", true, true),
          busy: true,
          failure: null,
          line: null,
        }
      : PRESS === "refused"
        ? {
            continue: pressOf("Continue", false, false),
            end: pressOf("End", false, false),
            busy: false,
            failure: OPERATION_PRESS_REFUSED,
            line: null,
          }
        : undefined;

const managed = (hostname: string, type: string, available = false) =>
  ({ hostname, type, role: "managed", available, copies: 1 }) as const;
const runtime = {
  hostname: "app",
  role: "app",
  repo: "app",
  setup: "app",
  available: false,
} as const;
const TIER = [
  managed("cache", "valkey@7.2", true),
  managed("db", "postgresql@18", true),
  managed("queue", "nats@2.12", true),
  managed("storage", "object-storage"),
  { ...runtime, type: "nodejs@24", copies: 2 },
  managed("api", "nodejs@24"),
  managed("worker", "nodejs@24"),
] as const;
const SHEET_TIER = {
  corePackage: "LIGHT",
  services: SHEET === "lacking" ? TIER.filter(({ hostname }) => hostname !== "api") : TIER,
} as const;
/** Its parts as the answers are priced by: each runtime may run as several. */
const SHEET_PLAN = linesOn(
  putLivePlanServices(SHEET_TIER, () => PLATFORM_LIMITS),
  putLiveServices(SHEET_TIER).map(({ hostname }) => ({ service: hostname, containers: "several" })),
);
/** HQ's finding where a tier has no part the application runs (`tier_runtime_missing`): api. */
function lacksPart(tier: "production" | "stage", file: string) {
  return {
    code: "tier_runtime_missing",
    what: `${tier === "stage" ? "Stage" : "Production"}'s tier has no api, which the application runs as apistage; add api to ${file}.`,
    where: { appId: "g-1", repo: "group", head: "4f1c2a9e0b7d", tier, file, service: "api" },
    rule: { source: "hq" as const, code: "tier_runtime_missing" },
    next: {
      actor: "application-mate",
      action: "Add the part to this tier in a recipe change and merge it, then ask again.",
    },
  };
}
/** HQ's refusal of the first release to a reader outside who may release here. */
const WHO =
  "Only the organization's Owner and Admins, and the people they pick, merge and release here.";
/** What HQ's review of the first release found: a part whose code no release can carry. */
const FINDINGS =
  SHEET === "blocked"
    ? [
        {
          code: "release_code_unpinned",
          what: "mailpit creation has an unsupported or unpinned code source; include this runtime's main commit, or correct its tier in 4 — Small Production/import.yaml.",
          where: {
            appId: "g-1",
            repo: "recipe",
            head: "4f1c2a9e0b7d",
            tier: "production",
            file: "4 — Small Production/import.yaml",
            releaseTag: "v0.1.0",
            service: "mailpit",
          },
          rule: { source: "hq" as const, code: "release_code_unpinned" },
          next: {
            actor: "author",
            action:
              "Include this runtime's main commit, or correct its production tier, then review the new head.",
          },
        },
      ]
    : SHEET === "lacking"
      ? [lacksPart("production", "4 — Small Production/import.yaml")]
      : SHEET === "again"
        ? [
            {
              code: "release_tier_unreadable",
              what: "The production tier at 4f1c2a9e0b7d could not be read from the recipe repository.",
              where: {
                appId: "g-1",
                repo: "recipe",
                tier: "production",
                file: "4 — Small Production/import.yaml",
              },
              rule: { source: "hq" as const, code: "release_tier_unreadable" },
              next: {
                actor: "hq-operator",
                action:
                  "Restore access to the pinned recipe and required platform evidence, inspect this original release attempt, then have the person review the current release again.",
              },
            },
          ]
        : undefined;
const STAGE_TIER = {
  corePackage: "LIGHT",
  services: [{ ...runtime, type: "bun@1.4", copies: 1 }, managed("db", "postgresql@18")],
} as const;
const NOW = Date.now();
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();
const noop = () => {};
/** A first release's build Zerops never started: its way out, as the sheet derives it. */
const RELEASE_FAILED_PRESSES = wayOutStepPresses(
  failedDeployWayOut({
    busy: false,
    notCreated: false,
    keyGap: undefined,
    cause: DEPLOY_NOT_BUILT,
    runAgain: { heldBy: undefined },
    fixer: true,
    log: false,
  }),
  { runAgain: { running: false }, fixer: "Nova" },
);

// ---- the doors ---------------------------------------------------------------------------------

const DOORS: ReadonlyArray<{ readonly name: string; readonly slot: ProductionSlot }> = [
  { name: "Not live, you may", slot: { kind: "offer" } },
  {
    name: "Not live, you may not",
    slot: {
      kind: "who-can",
      reason: "Releasing needs the right to merge changes and access to Production.",
    },
  },
  {
    name: "Not live, your Zerops role is why",
    slot: {
      kind: "who-can",
      reason:
        "The first release creates Production as a new Zerops project, and your Zerops role does not allow creating projects.",
    },
  },
  {
    name: "Not live, you may ask",
    slot: { kind: "who-can", reason: "Ana can release it.", ask: "may" },
  },
  {
    name: "Not live, you asked",
    slot: { kind: "who-can", reason: "Ana can release it.", ask: "asked" },
  },
  {
    name: "Nothing merged yet",
    slot: { kind: "nothing-yet", reason: "Nothing is merged to put live yet." },
  },
  { name: "The project is being deleted", slot: { kind: "deleting" } },
  { name: "Not read yet", slot: { kind: "place" } },
  {
    name: "Setting up",
    slot: {
      kind: "run",
      step: "setting-up",
      meter: { done: 1, total: 5 },
      since: NOW - 136_000,
    },
  },
  {
    name: "Releasing",
    slot: { kind: "run", step: "releasing", meter: { done: 3, total: 5 }, since: NOW - 220_000 },
  },
  {
    name: "Stops for your review",
    slot: {
      kind: "review",
      may: true,
      label: "Waits for your review",
      line: "This release creates a new service: cache.",
    },
  },
  {
    name: "Stops for someone else's review",
    slot: { kind: "review", may: false, label: "Waits for a release review", line: REVIEWERS },
  },
  { name: "Waits for its maker, you", slot: { kind: "waiting", press: "Continue" } },
  {
    name: "Waits for its maker, someone else",
    slot: { kind: "waiting", press: undefined, maker: "Ada" },
  },
  { name: "Failed", slot: { kind: "again", may: true } },
  {
    name: "Failed, you may not",
    slot: {
      kind: "again",
      may: false,
      reason: "Releasing needs the right to merge changes and access to Production.",
    },
  },
];

const live = (over: Partial<PlaceLineData>): PlaceLineData => ({
  projectId: "prj-prod",
  kind: "production",
  name: "prod",
  dot: "running",
  words: ["Running"],
  trouble: false,
  ...harnessPlaceVersion({
    role: "production",
    label: "v0.1.0",
    at: at(60 * 26),
    projectId: "prj-prod",
    name: undefined,
    versionKey: "v0.1.0",
    addresses: [{ service: "app", url: "https://teashop-44f8-3000.prg1.zerops.app" }],
  }),
  ...over,
});

/** Production outside Mate, its address the one the person gave. */
const OUTSIDE_LINE = live({
  projectId: undefined,
  dot: "none",
  words: ["Outside Mate"],
  ...harnessPlaceVersion({
    role: "production",
    projectId: undefined,
    name: undefined,
    versionKey: undefined,
    addresses: [{ service: "app", url: "https://teashop.example" }],
  }),
});
/** Production made, nothing deployed to it yet. */
const EMPTY_LINE = live({
  dot: "none",
  words: ["Not released yet"],
  addresses: [],
  addressVersion: undefined,
  nothingDeployed: true,
});

const RELEASING_LINE = live({
  dot: "releasing",
  words: ["v0.1.1 goes live", "You started it"],
  run: { done: 2, total: 4 },
  clock: { since: NOW - 74_000 },
});

const PLACES: ReadonlyArray<{ readonly name: string; readonly line: PlaceLineData }> = [
  { name: "Live: the slot is the address", line: live({}) },
  { name: "Live outside Mate", line: OUTSIDE_LINE },
  { name: "Production made, nothing deployed", line: EMPTY_LINE },
  {
    name: "A later release on its way",
    line: RELEASING_LINE,
  },
];

const COMPOSED: ReadonlyArray<{
  readonly name: string;
  readonly slot: ProductionSlot;
  readonly line: PlaceLineData;
  readonly outside: boolean;
}> = [
  {
    name: "Outside Mate: its line and its Change",
    slot: productionSlotOf({
      standing: { kind: "none" },
      offer: { kind: "offered" },
      outside: true,
      nameOf: () => undefined,
    }),
    line: OUTSIDE_LINE,
    outside: true,
  },
  {
    name: "Failed after production was placed",
    slot: { kind: "again", may: false },
    line: EMPTY_LINE,
    outside: false,
  },
];

const OUTSIDE_CONTROL = {
  editable: true,
  press: { kind: "idle" },
  save: undefined,
  reset: noop,
} as const;

function Frame({
  name,
  width,
  children,
}: {
  readonly name: string;
  readonly width: "card" | "page";
  readonly children: ReactNode;
}) {
  return (
    <section
      className="grid min-w-0 content-start gap-2 max-lg:grid-cols-[minmax(0,1fr)]"
      data-harness-state={name}
    >
      <h3 className="text-caption text-muted-foreground">{name}</h3>
      <div className={cn("max-w-full", width === "card" ? "w-95" : "w-212")}>
        <Card>
          <div className={width === "card" ? "px-4.5 py-3" : "px-4 py-3"}>{children}</div>
        </Card>
      </div>
    </section>
  );
}

/**
 * Production's own line beside its slot's row, as the card and the project page compose them
 * (`productionRowsOf`); on the page, an outside production's line ends in its *Change*.
 */
function Composed({
  slot,
  line,
  outside,
  page,
}: {
  readonly slot: ProductionSlot;
  readonly line: PlaceLineData;
  readonly outside: boolean;
  readonly page: boolean;
}) {
  const rows = productionRowsOf(slot, true);
  return (
    <div className={page ? "grid gap-2" : "grid gap-0.5"}>
      {rows.own && page ? (
        <ProjectPlaceRow
          line={line}
          trailing={
            outside ? (
              <OutsideProductionForm
                control={OUTSIDE_CONTROL}
                current={{ address: "https://teashop.example" }}
                name="Tea shop"
              />
            ) : undefined
          }
        />
      ) : rows.own ? (
        <PlaceLine density="compact" line={line} />
      ) : null}
      {rows.slot ? (
        page ? (
          <ProductionPageRowView
            beside={rows.own}
            onContinue={noop}
            continuing={WAITING}
            onOpen={noop}
            onReview={noop}
            slot={slot}
          />
        ) : (
          <ProductionRowView
            beside={rows.own}
            onContinue={noop}
            continuing={WAITING}
            onOpen={noop}
            onReview={noop}
            slot={slot}
          />
        )
      ) : null}
    </div>
  );
}

function Doors() {
  return (
    <main className="grid gap-x-10 gap-y-6 bg-background p-4 text-foreground max-lg:grid-cols-[minmax(0,1fr)] sm:p-10 lg:grid-cols-[auto_auto]">
      {DOORS.map(({ name, slot }) => (
        <div className="contents" key={name}>
          <Frame name={`${name} · card`} width="card">
            <ProductionRowView
              onContinue={noop}
              continuing={WAITING}
              onOpen={noop}
              onReview={noop}
              slot={slot}
            />
          </Frame>
          <Frame name={`${name} · page`} width="page">
            <ProductionPageRowView
              onContinue={noop}
              continuing={WAITING}
              // Whoever may ask has no other way: the ask stands in the seat.
              elsewhere={slot.kind === "who-can" && slot.ask !== undefined ? "refused" : "allowed"}
              onOpen={noop}
              onReview={noop}
              slot={slot}
            />
          </Frame>
        </div>
      ))}
      {COMPOSED.map((composed) => (
        <div className="contents" key={composed.name}>
          <Frame name={`${composed.name} · card`} width="card">
            <Composed {...composed} page={false} />
          </Frame>
          <Frame name={`${composed.name} · page`} width="page">
            <Composed {...composed} page />
          </Frame>
        </div>
      ))}
      {PLACES.map(({ name, line }) => (
        <div className="contents" key={name}>
          <Frame name={`${name} · card`} width="card">
            <PlaceLine density="compact" line={line} />
          </Frame>
          <Frame name={`${name} · page`} width="page">
            <ProjectPlaceRow
              line={line}
              trailing={
                line.words[0] === "Outside Mate" ? (
                  <OutsideProductionForm
                    control={OUTSIDE_CONTROL}
                    current={{ address: "https://teashop.example" }}
                    name="Tea shop"
                  />
                ) : undefined
              }
            />
          </Frame>
        </div>
      ))}
      {/* The widths a card's line has beside its links: the overview at 1440, and on a phone. */}
      {[252, 216].map((width) => (
        <Frame key={width} name={`A later release, ${String(width)} px`} width="card">
          <div style={{ width }}>
            <PlaceLine density="compact" line={RELEASING_LINE} />
          </div>
        </Frame>
      ))}
    </main>
  );
}

// ---- the sheet ---------------------------------------------------------------------------------

const READER: ProcessReader = {
  person: { id: "dana", name: "Dana" },
  now: NOW,
  clock: (iso) => clockWords(iso, "time", "12-hour"),
};

const CHANGES: ReadonlyArray<ReviewReleaseRow> = [
  {
    key: "#4",
    title: "Pick a blend by mood, with a tasting note for each",
    change: { number: 4 },
    mateProjectId: "lark",
    mergedAt: at(90),
    stage: "none",
    face: { tint: "coral", shape: "pentagon" },
    mate: "Lark",
    sub: "Lark · merged 1 hour ago",
  },
];

const LIMIT_REACHED = {
  step: "create",
  code: "projectLimitReached",
  at: at(2),
  origin: "zerops",
  zerops: { words: "project limit reached" },
} as const;
const FAILED: PutLiveStanding = { kind: "failed", line: "It stopped.", failure: LIMIT_REACHED };
/** A stop after production was placed: HQ lost Zerops' answer about its deploy token. */
const FAILED_PLACED: PutLiveStanding = {
  kind: "failed",
  line: "It stopped.",
  failure: {
    step: "key",
    code: "deploy_token_mint_failed",
    at: at(2),
    origin: "hq",
    tokenId: "T9",
  },
};
const FAILED_LONG: PutLiveStanding = {
  kind: "failed",
  line: "It stopped.",
  failure: {
    step: "create",
    code: "projectLimitReached",
    at: at(2),
    origin: "zerops",
    zerops: {
      words:
        "the organization has reached the number of projects its plan allows; remove a project or raise the limit in Platform before trying again",
    },
  },
};

/** The Stage pressed here two minutes ago, by the reader. */
const STAGE_STARTED = { by: { id: "dana", name: "Dana" }, at: at(2) };
/**
 * HQ's operation for the Stage, as navigation shows it (`stageStandingOf`): waiting for the reader's
 * Continue (`waiting`) or for a colleague's (`waiting-other`), or stopped; none otherwise.
 */
const STAGE_OPERATION = {
  id: "op-stage",
  kind: "environment",
  tier: "stage",
  phase: "project_requested",
  acceptedAt: at(4),
  at: at(2),
  madeBy: STAGE === "waiting-other" ? "ada" : "dana",
} as const;
/** Its maker by the names the organization knows, as the sheet names them. */
const STAGE_MAKER = makerOf(STAGE_OPERATION.madeBy, { id: "dana", name: "Dana" }, (userId) =>
  userId === "ada" ? { id: "ada", name: "Ada" } : undefined,
);
const STAGE_STANDING = stageStandingOf(
  STAGE === "waiting" || STAGE === "waiting-other"
    ? {
        ...STAGE_OPERATION,
        failure: { step: "create", code: "token_expired", origin: "hq", at: at(2) },
        continueBy: STAGE_OPERATION.madeBy,
        offers: STAGE === "waiting" ? ["continue"] : ["end"],
      }
    : STAGE === "stopped"
      ? { ...STAGE_OPERATION, failure: LIMIT_REACHED }
      : undefined,
);
/** What HQ found where it refused the Stage: its setup files leave out a part the project runs. */
const STAGE_FINDINGS = [lacksPart("stage", "3 — Stage/import.yaml")];

const steps = (states: ReadonlyArray<RolloutStep["state"]>): ReadonlyArray<RolloutStep> =>
  (["build", "deploy", "check", "live"] as const).map((name, index) => ({
    name,
    state: states[index] ?? "next",
    at: states[index] === "done" ? at(4 - index) : null,
  }));

/** Each sheet state: where HQ's run stands, and what its steps say. */
function sheetState(name: string): {
  readonly standing: PutLiveStanding;
  readonly pressedHere?: boolean;
  readonly placed?: boolean;
  readonly shape?: ProductionShape;
  readonly hold?: string;
  /** HQ's verdict refuses the reader, in its words: no press, who can instead. */
  readonly refusal?: string;
  /** The doors offer no Put live though HQ allows it (production's setup file absent). */
  readonly unoffered?: true;
  readonly process: Omit<PutLiveProcess, "process" | "mayPress" | "parts">;
} {
  const started = { by: READER.person, at: at(3) };
  switch (name) {
    case "answered":
      return {
        standing: { kind: "none" },
        shape: "small",
        process: { setup: { state: "next" }, steps: RELEASE_STEPS_AHEAD, tag: "v0.1.0" },
      };
    case "who-can":
      return {
        standing: { kind: "none" },
        refusal: "Releasing needs the right to merge changes and access to Production.",
        process: { setup: { state: "next" }, steps: RELEASE_STEPS_AHEAD, tag: "v0.1.0" },
      };
    case "waiting-other":
      return {
        standing: {
          kind: "waiting",
          id: "op-1",
          yours: false,
          by: "ada",
          press: "Continue",
          line: "Their Zerops sign-in ran out before it finished.",
        },
        shape: "small",
        process: {
          started: { by: { id: "ada", name: "Ada" }, at: at(3) },
          setup: { state: "next" },
          steps: RELEASE_STEPS_AHEAD,
          tag: "v0.1.0",
        },
      };
    case "no-setup":
      return {
        standing: { kind: "none" },
        unoffered: true,
        hold: "The project has no setup files for production yet: ask the Mate to add them.",
        process: { setup: { state: "next" }, steps: RELEASE_STEPS_AHEAD, tag: "v0.1.0" },
      };
    case "reading":
      return {
        standing: { kind: "none" },
        hold: "Reading how the project runs…",
        process: { setup: { state: "next" }, steps: RELEASE_STEPS_AHEAD, tag: "v0.1.0" },
      };
    case "running":
      return {
        standing: {
          kind: "going",
          id: "op-1",
          releasing: false,
          startedAt: NOW - 136_000,
          by: "dana",
        },
        shape: "small",
        process: {
          started,
          setup: { state: "now", since: NOW - 136_000 },
          steps: RELEASE_STEPS_AHEAD,
          tag: "v0.1.0",
        },
      };
    case "releasing":
      return {
        standing: {
          kind: "going",
          id: "op-1",
          releasing: true,
          startedAt: NOW - 260_000,
          by: "dana",
        },
        shape: "small",
        process: {
          started,
          setup: { state: "done" },
          steps: steps(["done", "now"]),
          tag: "v0.1.0",
        },
      };
    case "review":
    case "review-other":
      return {
        standing:
          name === "review"
            ? {
                kind: "review",
                may: true,
                label: "Waits for your review",
                line: "This release creates a new service: cache.",
              }
            : { kind: "review", may: false, label: "Waits for a release review", line: REVIEWERS },
        shape: "small",
        process: {
          started: name === "review" ? started : { ...started, by: { id: "ada", name: "Ada" } },
          setup: { state: "done" },
          steps: RELEASE_STEPS_AHEAD,
          tag: "v0.1.0",
        },
      };
    case "waiting":
      return {
        standing: {
          kind: "waiting",
          id: "op-1",
          yours: true,
          by: "dana",
          press: "Continue",
          line: "Your Zerops sign-in ran out before it finished.",
        },
        shape: "small",
        process: {
          started,
          setup: { state: "next" },
          steps: RELEASE_STEPS_AHEAD,
          tag: "v0.1.0",
        },
      };
    case "failed":
    case "failed-long":
    case "failed-who-can":
    case "failed-placed":
    case "retained": {
      const standing =
        name === "failed-long" ? FAILED_LONG : name === "failed-placed" ? FAILED_PLACED : FAILED;
      return {
        standing,
        shape: "small",
        // Its production was placed before it stopped: HQ offers no second one.
        ...(name === "failed-placed" ? { placed: true, unoffered: true } : {}),
        ...(name === "failed-who-can"
          ? { refusal: "Releasing needs the right to merge changes and access to Production." }
          : {}),
        process: {
          setup: {
            state: "failed",
            cause: standing.kind === "failed" ? putLiveCause(standing) : "",
          },
          steps: RELEASE_STEPS_AHEAD,
          tag: "v0.1.0",
        },
      };
    }
    case "release-failed":
      // Production is placed and its first release stopped at a build Zerops never started: the
      // step offers the way out a release's sheet offers (`failedDeployWayOut`).
      return {
        standing: { kind: "none" },
        placed: true,
        unoffered: true,
        shape: "small",
        process: {
          setup: { state: "done" },
          steps: steps(["failed"]),
          tag: "v0.1.0",
          cause: "Zerops never started its build. Run again builds it.",
          finding: "deploy_not_built",
          failedYours: true,
        },
      };
    case "live":
      return {
        standing: { kind: "none" },
        placed: true,
        shape: "small",
        process: {
          setup: { state: "done" },
          steps: steps(["done", "done", "done", "done"]),
          tag: "v0.1.0",
          site: {
            host: "teashop-af95-3000.prg1.zerops.app",
            url: "https://teashop-af95-3000.prg1.zerops.app",
          },
        },
      };
    default:
      return {
        standing: { kind: "none" },
        process: { setup: { state: "next" }, steps: RELEASE_STEPS_AHEAD, tag: "v0.1.0" },
      };
  }
}

const REPOS = Schema.decodeUnknownSync(Schema.Array(RepoListEntry))([
  {
    name: "web",
    role: "project",
    remote: null,
    mainHead: null,
    updatedAt: at(60),
    main: { branch: "main", head: null, movedAt: null, movedBy: null },
  },
  {
    name: "teashop",
    role: "project",
    remote: {
      url: "https://github.com/acme/teashop",
      repositoryId: "1",
      keptAt: at(600),
      keptBy: "dana",
      expiresAt: null,
      invalidSince: null,
      via: "token",
      githubAppId: null,
    },
    mainHead: null,
    updatedAt: at(60),
    main: { branch: "main", head: null, movedAt: null, movedBy: null },
  },
]);

const GIT_SETUP = {
  connect: () => Promise.resolve({ ok: false as const, reason: "A harness tests no token." }),
  preview: () => Promise.resolve([]),
  add: () => Promise.resolve(),
};

function Sheet() {
  const heading = useRef<HTMLHeadingElement>(null);
  const state = sheetState(SHEET ?? "ready");
  const [shape, setShape] = useState<ProductionShape | undefined>(state.shape);
  const shapes = RECIPE_READING || SHEET === "reading" ? undefined : putLiveShapes(SHEET_TIER);
  const view = putLiveSheetOf({
    standing: state.standing,
    pressedHere: state.pressedHere === true,
    placed: state.placed === true,
    version: "v0.1.0",
    offered: state.refusal === undefined && state.unoffered !== true,
    refusal: state.refusal,
    shapes: shapes?.length,
    shape,
    hold: state.hold,
    elsewhereOffered: true,
    nameOf: (userId) => (userId === "ada" ? "Ada" : undefined),
    asker: "Nova",
    release: { tag: state.process.tag, steps: state.process.steps },
    firstRelease: firstReleaseOf({
      wanted: true,
      reviewing: "review",
      review:
        FINDINGS !== undefined
          ? { kind: "failed", reason: "", problems: FINDINGS }
          : SHEET === "who"
            ? { kind: "failed", reason: WHO, refused: true }
            : { kind: "ready" },
      start: undefined,
    }),
  });
  const process: PutLiveProcess = {
    process: "put-live",
    mayPress: view.press !== undefined,
    waitsOnReader: view.press?.act === "review" || view.press?.act === "continue",
    parts: putLiveServices(SHEET_TIER).map(({ hostname }) => hostname),
    ...state.process,
  };
  if (SHEET === "stage") {
    const model = stageSheetNow(
      stageSheet({
        project: "Cookbook",
        recipe: RECIPE_READING ? "loading" : "present",
        tierFacts: RECIPE_READING ? undefined : STAGE_TIER,
      }),
      {
        pressedHere: STAGE === "running",
        standing: STAGE_STANDING,
        maker: STAGE_MAKER.name,
        done: STAGE === "done",
        otherSetup: false,
        zeropsStage: true,
        waits: undefined,
        refused: undefined,
        blocked: STAGE === "blocked" ? "mate" : undefined,
        asker: "Juno",
      },
    );
    const started =
      STAGE === "ready" || STAGE === "blocked" ? undefined : { ...STAGE_STARTED, by: STAGE_MAKER };
    return (
      <DialogPopup initialFocus={heading} showCloseButton={false}>
        <StageSheet
          findings={STAGE === "blocked" ? STAGE_FINDINGS : undefined}
          headingRef={heading}
          model={model}
          onClose={noop}
          onPress={noop}
          onProject={noop}
          onEnd={noop}
          onGit={model.gitOnly === true ? noop : undefined}
          waiting={WAITING}
          process={{
            process: "add-stage",
            ...(started === undefined ? {} : { started }),
            mayPress: model.press !== undefined || model.end === true,
            waitsOnReader: model.press?.act === "continue" || model.end === true,
            setup:
              STAGE === "running"
                ? { state: "now", since: Date.parse(STAGE_STARTED.at) }
                : STAGE === "done"
                  ? { state: "done" }
                  : STAGE === "stopped"
                    ? {
                        state: "failed",
                        cause: putLiveCause({ line: "It stopped.", failure: LIMIT_REACHED }),
                      }
                    : { state: "next" },
            parts: model.stage.creates?.map(({ hostname }) => hostname) ?? [],
          }}
          project="Cookbook"
          reader={READER}
        />
      </DialogPopup>
    );
  }
  return (
    <DialogPopup initialFocus={heading} showCloseButton={false}>
      {SHEET === "git" ? (
        <GitEnvironmentForm
          address="github.com/acme/teashop"
          defaultName="Tea shop - production"
          groupName="Tea shop"
          offered={{ add: true, connect: true, replace: true }}
          onAdded={noop}
          onBack={noop}
          onCancel={noop}
          repos={REPOS}
          setup={GIT_SETUP}
          takenNames={[]}
          tier="production"
        />
      ) : SHEET === "elsewhere" || SHEET === "elsewhere-git" ? (
        <PutLiveConfirm
          changes={CHANGES}
          creates={putLiveServices(SHEET_TIER)}
          elsewhere={{
            addressOf: outsideAddressOf,
            outside: { ...OUTSIDE_CONTROL, save: noop },
            repositories: REPOS,
          }}
          headingRef={heading}
          ahead={undefined}
          onCancel={noop}
          onContinue={noop}
          onPress={noop}
          onSaved={noop}
          onShape={setShape}
          onWay={noop}
          project="Tea shop"
          sending={false}
          shape={shape}
          shapes={shapes}
          view={view}
          way={SHEET === "elsewhere-git" ? "repository" : "outside"}
          zeropsName="Tea shop"
        />
      ) : (
        <PutLiveSheet
          changes={CHANGES}
          findings={FINDINGS}
          headingRef={heading}
          foot={
            SHEET === "retained" ? (
              <ZeropsUnplacedProject projectId="0f1e2d3c4b5a69788796a5b4c3d2e1f0" />
            ) : undefined
          }
          chosen={shapesSaying(shapes, SHEET_PLAN, {}, "both")?.find(
            (choice) => choice.shape === shape,
          )}
          place={{ groupId: "g-1", environmentId: "production" }}
          onChange={noop}
          onClose={noop}
          onPress={noop}
          onStepPress={noop}
          stepPresses={SHEET === "release-failed" ? RELEASE_FAILED_PRESSES : undefined}
          process={process}
          project="Tea shop"
          reader={READER}
          view={view}
          waiting={WAITING}
        />
      )}
    </DialogPopup>
  );
}

const VIEWER = {
  user: { id: "u-harness" },
  activeOrganization: null,
} as unknown as ZeropsSessionValue;

const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });

function Harness() {
  return (
    // A live place's addresses lead to its page: the links need the app's routes around them.
    <RouterContextProvider router={router}>
      <ZeropsSessionContext.Provider value={VIEWER}>
        <TooltipProvider>
          <Doors />
          <PlaceSheetDialog onClose={noop} open={SHEET !== null}>
            {SHEET === null ? null : <Sheet />}
          </PlaceSheetDialog>
        </TooltipProvider>
      </ZeropsSessionContext.Provider>
    </RouterContextProvider>
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
