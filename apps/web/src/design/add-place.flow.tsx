/**
 * Adding a place, Stage or Production, as one act: its row in *Production and stage*, the dialog
 * its press opens in one pattern (Fable 12-20: its way, the one ask, what the press makes, a notice
 * only where the way on is elsewhere, *More options* for the Stage; the footer says once why the
 * press waits), and the row while it is being created, which opens its steps. The steps themselves
 * and the removal dialogs are the shipped ones: `design-put-live.html?sheet=running`,
 * `design-stages.html?state=remove-open`.
 */
import type { ComponentProps } from "react";

import { Card } from "~/components/ui/card";
import { DialogPopup } from "~/components/ui/dialog";
import { Text } from "~/components/ui/text";
import { PlaceSheetDialog } from "~/components/zerops/PlaceSheetHost";
import { ProductionPageRowView } from "~/components/zerops/project/ProductionPageRow";
import { PutLiveSheet } from "~/components/zerops/PutLiveSheet";
import { PutLiveConfirm } from "~/components/zerops/place/PutLiveConfirm";
import { PutLivePlanned } from "~/components/zerops/place/PutLivePlanned";
import { StageConfirm } from "~/components/zerops/place/StageConfirm";
import { FirstStageSeat } from "~/components/zerops/place/StageMissing";
import { StageDraftForm, StageOwnMateField } from "~/components/zerops/stage/StageForm";
import { CreditForecastLine } from "~/components/zerops/ZeropsCreditForecast";
import type { PutLiveWay } from "~/zerops/addPlace.logic";
import type { PlanEdits, PlanService, ServiceLimits } from "~/zerops/productionPlan.logic";
import type { StageSheetModel } from "~/zerops/addStage.logic";
import type { StageDraft } from "~/zerops/stage.logic";

import { HarnessAccess } from "./accessFixtures";
import states from "./add-place.states";
import { defineFlow } from "./mount";
import {
  LIVE_AHEAD,
  lacksPart,
  STAGE_HOLDS_SAID,
  STAGE_PROBLEMS,
  LIVE_CHANGES,
  isPressedRun,
  LIVE_CREATES,
  LIVE_READER,
  liveRunOf,
  LIVE_REPOS,
  LIVE_SHAPES,
  LIVE_SHAPES_UNPRICED,
  LIVE_SLOTS,
  LIVE_VIEW,
} from "./add-place.fixtures";
import { ADD_STAGE_MODEL, BRANCH_DRAFT, NEW_DRAFT, UNREAD_BRANCH_MODEL } from "./stages.fixtures";

const noop = () => undefined;

type State = (typeof states.states)[number]["id"];

const slotOf = (state: State) =>
  (state in LIVE_AHEAD && state !== "live-setup-missing") || state === "rows-unmerged"
    ? LIVE_SLOTS.unmerged
    : state === "live-creating" || state === "live-going" || state === "live-releasing"
      ? LIVE_SLOTS.creating
      : state === "live-failed"
        ? LIVE_SLOTS.failed
        : LIVE_SLOTS.offer;

/** *Production and stage* as the project page draws it, each place one row. */
function Rows({ state }: { readonly state: State }) {
  return (
    <div className="grid gap-3">
      <Text render={<h2 />} variant="heading">
        Production and stage
      </Text>
      <Card>
        <div className="grid divide-y">
          <div className="px-4 py-3 max-sm:px-3">
            <ProductionPageRowView
              onContinue={undefined}
              onOpen={noop}
              onReview={noop}
              slot={slotOf(state)}
            />
          </div>
          <div className="px-4 py-3 max-sm:px-3">
            <FirstStageSeat
              press={{ kind: "offered" }}
              adding={state === "stage-creating"}
              name="Stage"
              onAdd={noop}
              onOpen={noop}
            />
          </div>
        </div>
      </Card>
    </div>
  );
}

const held = (hold: string): StageSheetModel => ({
  ...ADD_STAGE_MODEL,
  press: { act: "add", label: "Add a Stage", held: true },
  hold,
});

/** The sheet as HQ's answers stand in each Stage state. */
function stageModelOf(state: State): StageSheetModel {
  switch (state) {
    case "stage-reading":
      return { ...held(STAGE_HOLDS_SAID.reading), stage: { creates: undefined, costs: undefined } };
    case "stage-branch":
      return UNREAD_BRANCH_MODEL;
    case "stage-other-creating":
      return held(STAGE_HOLDS_SAID.otherStage);
    case "stage-other-change":
      return held(STAGE_HOLDS_SAID.otherSetup);
    case "stage-setup-missing":
      return held(STAGE_HOLDS_SAID.setupMissing);
    case "stage-unreadable":
      return held(STAGE_HOLDS_SAID.unreadable);
    case "stage-too-large":
      return held(STAGE_HOLDS_SAID.tooLarge);
    case "stage-moved":
      return {
        ...ADD_STAGE_MODEL,
        stage: {
          creates: [
            ...(ADD_STAGE_MODEL.stage.creates ?? []),
            { hostname: "search", kind: "Meilisearch 1.20" },
          ],
          costs: "What its 3 running copies use; the Lightweight core adds no monthly fee.",
        },
        refused: STAGE_HOLDS_SAID.moved,
      };
    case "stage-findings":
      return {
        ...ADD_STAGE_MODEL,
        press: { act: "ask-to-fix", label: "Ask Lark to fix it", held: false },
      };
    case "stage-git-only":
      return { ...held("A Stage can be added here only as a Git branch."), gitOnly: true };
    case "stage-refused":
      return {
        ...ADD_STAGE_MODEL,
        refused: "Another setup of Almanac is still running. Try again once it ends.",
      };
    default:
      return ADD_STAGE_MODEL;
  }
}

/** The draft each Stage state opens with; the harness answers as it is typed. */
const draftOf = (state: State): StageDraft =>
  state === "stage-name-taken"
    ? { ...NEW_DRAFT, name: "Production" }
    : state === "stage-name-empty"
      ? { ...NEW_DRAFT, name: "" }
      : state === "stage-options"
        ? { ...BRANCH_DRAFT, ownMate: true }
        : state === "stage-branch"
          ? { ...NEW_DRAFT, source: "branch", branch: "" }
          : NEW_DRAFT;

function StageDialog({ state }: { readonly state: State }) {
  const draft = draftOf(state);
  const model = stageModelOf(state);
  const taken = state === "stage-name-taken";
  const problem = STAGE_PROBLEMS[state];
  const at = state === "stage-branch" ? "branch" : problem === undefined ? undefined : "name";
  const sending = state === "stage-sending";
  return (
    <StageConfirm
      access={{
        names: <HarnessAccess label="Who can open it" names />,
        list: <HarnessAccess chips label="Who can open it" />,
        changed: false,
        opened: state === "stage-access",
      }}
      branchProblem={at === "branch"}
      draft={draft}
      findings={
        state === "stage-findings" ? lacksPart("stage", "3 — Stage/import.yaml") : undefined
      }
      form={<StageDraftForm disabled={sending} draft={draft} onDraft={noop} problem={problem} />}
      limit={
        state === "stage-limit" ? (
          <CreditForecastLine forecast={{ projects: 2, limit: 2 }} organizationId="org-harness" />
        ) : undefined
      }
      model={model}
      name={{
        onChange: noop,
        problem: at === "name" ? problem : undefined,
        taken,
        disabled: sending,
      }}
      onCancel={noop}
      onDetails={state === "stage-failed" ? noop : undefined}
      onGit={state === "stage-git-only" ? noop : undefined}
      onPress={noop}
      optionsOpen={state === "stage-options"}
      ownMate={<StageOwnMateField checked={draft.ownMate} disabled={sending} onChange={noop} />}
      project="Almanac"
      reread={state === "stage-unreadable" ? { press: noop, busy: false } : undefined}
      sending={sending}
      zeropsName={
        state === "stage-reading" || taken || draft.name.trim() === ""
          ? undefined
          : `Almanac - ${draft.name.trim()}`
      }
    />
  );
}

/** An empty address is no address, which is fine; anything typed is taken as it is. */
const addressOf = (typed: string) =>
  ({ kind: "ok", address: typed.trim() === "" ? null : typed.trim() }) as const;
const OUTSIDE = { editable: true, press: { kind: "idle" }, save: noop, reset: noop } as const;

const LIVE_VIEWS: Partial<Record<State, (typeof LIVE_VIEW)[keyof typeof LIVE_VIEW]>> = {
  "live-checking": LIVE_VIEW.checking,
  "live-moved": LIVE_VIEW.moved,
  "live-other-change": LIVE_VIEW.otherSetup,
  "live-findings": LIVE_VIEW.findings,
};

const WAYS: Partial<Record<State, PutLiveWay>> = {
  "live-way-repository": "repository",
  "live-way-outside": "outside",
};

/** Zerops' project limit, reached before the first top-up. */
const LIMIT = {
  notice: (
    <CreditForecastLine
      forecast={{ projects: 2, limit: 2 }}
      organizationId="org-harness"
      press="none"
    />
  ),
  topUp: "https://hq.example.test/credit",
};

function LiveDialog({ state }: { readonly state: State }) {
  const way = WAYS[state];
  const ahead = LIVE_AHEAD[state];
  const shape =
    ahead !== undefined ? undefined : state === "live-customers" ? "available" : "small";
  const base = ahead === undefined ? (LIVE_VIEWS[state] ?? LIVE_VIEW.unpicked) : LIVE_VIEW.unmerged;
  const view = base === LIVE_VIEW.unpicked && shape !== undefined ? LIVE_VIEW.picked : base;
  const bare = ahead !== undefined;
  return (
    <PutLiveConfirm
      changes={bare ? [] : LIVE_CHANGES}
      creates={bare ? undefined : LIVE_CREATES}
      elsewhere={{
        addressOf,
        outside: OUTSIDE,
        repositories: LIVE_REPOS,
      }}
      findings={
        state === "live-findings"
          ? lacksPart("production", "4 — Small Production/import.yaml")
          : undefined
      }
      ahead={ahead}
      limit={state === "live-limit" ? LIMIT : undefined}
      onCancel={noop}
      onContinue={noop}
      onPress={noop}
      onSaved={noop}
      onShape={noop}
      onWay={noop}
      project="Almanac"
      sending={state === "live-sending"}
      shape={shape}
      kept={["the database"]}
      shapes={bare ? undefined : LIVE_SHAPES}
      view={view}
      way={way}
      zeropsName="Almanac"
    />
  );
}

/** Almanac's two services as the before shots have them, and a project of five. */
/** An organization past its first top-up: Zerops' paid bounds. */
const PAID: ServiceLimits = {
  containers: { most: 10 },
  cores: { least: 1, most: 8 },
  memory: { least: 0.25, most: 48 },
  freeTier: false,
};
/** An organization before its first top-up, as Zerops answers it (2026-12-21): 3 containers, 3 cores, 6 GB. */
const FREE_RUNTIME: ServiceLimits = {
  containers: { most: 3 },
  cores: { least: 1, most: 3 },
  memory: { least: 0.125, most: 6 },
  freeTier: true,
};
const FREE_POSTGRESQL: ServiceLimits = { ...FREE_RUNTIME, memory: { least: 1, most: 6 } };
/** What each runtime's setup says of its containers, as HQ's review names it. */
const SEVERAL = { kind: "several" } as const;
const ONE_FILES = { kind: "one", because: "it keeps uploads on its own disk" } as const;
const ONE_JOBS = { kind: "one", because: "two copies would run each scheduled job twice" } as const;
const NO_LINE = { kind: "none" } as const;
const PLAN_ALMANAC: ReadonlyArray<PlanService> = [
  {
    hostname: "db",
    kind: "PostgreSQL 18",
    managed: true,
    haOffered: true,
    servers: 3,
    variantMemory: { single: 0.25, ha: 1 },
    limits: PAID,
  },
  {
    hostname: "app",
    kind: "Bun 1.4",
    managed: false,
    haOffered: true,
    line: SEVERAL,
    limits: PAID,
  },
];
const almanacApp = (line: PlanService["line"]): ReadonlyArray<PlanService> => [
  PLAN_ALMANAC[0]!,
  { ...PLAN_ALMANAC[1]!, line },
];
const PLAN_FREE: ReadonlyArray<PlanService> = [
  { ...PLAN_ALMANAC[0]!, limits: FREE_POSTGRESQL },
  { ...PLAN_ALMANAC[1]!, limits: FREE_RUNTIME },
];
const PLAN_MANY: ReadonlyArray<PlanService> = [
  {
    hostname: "app",
    kind: "Bun 1.4",
    managed: false,
    haOffered: true,
    line: SEVERAL,
    limits: PAID,
  },
  {
    hostname: "jobs",
    kind: "Bun 1.4",
    managed: false,
    haOffered: true,
    line: ONE_JOBS,
    limits: PAID,
  },
  {
    hostname: "db",
    kind: "PostgreSQL 18",
    managed: true,
    haOffered: true,
    servers: 3,
    variantMemory: { single: 0.25, ha: 1 },
    limits: PAID,
  },
  {
    hostname: "cache",
    kind: "Valkey 7.2",
    managed: true,
    haOffered: true,
    servers: 3,
    limits: PAID,
  },
  { hostname: "search", kind: "Meilisearch 1.20", managed: true, haOffered: false, limits: PAID },
];
/** A project of eleven services of many kinds, a long hostname among them. */
const PLAN_CROWDED: ReadonlyArray<PlanService> = [
  {
    hostname: "web",
    kind: "Static 1.0",
    managed: false,
    haOffered: true,
    line: SEVERAL,
    limits: PAID,
  },
  {
    hostname: "app",
    kind: "Node.js 22",
    managed: false,
    haOffered: true,
    line: SEVERAL,
    limits: PAID,
  },
  {
    hostname: "api",
    kind: "Bun 1.4",
    managed: false,
    haOffered: true,
    line: NO_LINE,
    limits: PAID,
  },
  {
    hostname: "notificationsworker",
    kind: "Bun 1.4",
    managed: false,
    haOffered: true,
    line: SEVERAL,
    limits: PAID,
  },
  {
    hostname: "cron",
    kind: "Python 3.12",
    managed: false,
    haOffered: true,
    line: ONE_JOBS,
    limits: PAID,
  },
  {
    hostname: "db",
    kind: "PostgreSQL 18",
    managed: true,
    haOffered: true,
    servers: 3,
    variantMemory: { single: 0.25, ha: 1 },
    limits: PAID,
  },
  {
    hostname: "cache",
    kind: "Valkey 7.2",
    managed: true,
    haOffered: true,
    servers: 3,
    limits: PAID,
  },
  {
    hostname: "queue",
    kind: "NATS 2.10",
    managed: true,
    haOffered: true,
    servers: 3,
    limits: PAID,
  },
  { hostname: "search", kind: "Meilisearch 1.20", managed: true, haOffered: false, limits: PAID },
  {
    hostname: "analytics",
    kind: "ClickHouse 25.3",
    managed: true,
    haOffered: true,
    servers: 3,
    limits: PAID,
  },
  {
    hostname: "vectors",
    kind: "Qdrant 1.12",
    managed: true,
    haOffered: true,
    servers: 3,
    limits: PAID,
  },
];

/** Almanac split into the page people open, the api it calls and a worker, over one database. */
const PLAN_PARTS: ReadonlyArray<PlanService> = [
  { ...PLAN_ALMANAC[1]!, hostname: "web" },
  { ...PLAN_ALMANAC[1]!, hostname: "api" },
  { ...PLAN_ALMANAC[1]!, hostname: "worker" },
  PLAN_ALMANAC[0]!,
];
const REACH = [
  { service: "web", visitors: "yes", public: true },
  { service: "api", visitors: "yes", public: false },
  { service: "worker", visitors: "no", public: false },
];
const REACH_UNKNOWN = [REACH[0]!, { service: "api", visitors: "unknown", public: true }, REACH[2]!];

const PLANS: Partial<
  Record<
    State,
    {
      readonly services: ReadonlyArray<PlanService>;
      readonly shape: "small" | "available";
      readonly edits?: PlanEdits;
      readonly opened?: string;
      readonly reach?: ComponentProps<typeof PutLivePlanned>["reach"];
      readonly read?: boolean;
    }
  >
> = {
  "public-several": {
    services: PLAN_PARTS,
    shape: "small",
    reach: { answered: REACH },
  },
  "public-open": {
    services: PLAN_PARTS,
    shape: "small",
    reach: { answered: REACH, opened: true },
  },
  "public-all": {
    services: PLAN_PARTS,
    shape: "small",
    reach: { answered: REACH, edits: { api: true }, opened: true },
  },
  "public-unknown": {
    services: PLAN_PARTS,
    shape: "small",
    reach: { answered: REACH_UNKNOWN, opened: true },
  },
  "public-none": {
    services: PLAN_PARTS,
    shape: "small",
    reach: { answered: REACH, edits: { web: false } },
  },
  "plan-untouched": { services: PLAN_ALMANAC, shape: "small" },
  "plan-runtime": { services: PLAN_ALMANAC, shape: "available", opened: "app" },
  "plan-database-ha": {
    services: PLAN_ALMANAC,
    shape: "available",
    edits: { db: { ha: false } },
    opened: "db",
  },
  "plan-dedicated": {
    services: PLAN_ALMANAC,
    shape: "available",
    edits: { app: { cpu: "dedicated", cores: 4 } },
    opened: "app",
  },
  "plan-free-tier": { services: PLAN_FREE, shape: "available", opened: "app" },
  "plan-many": { services: PLAN_MANY, shape: "available", opened: "jobs" },
  "plan-crowded": { services: PLAN_CROWDED, shape: "available" },
  "plan-chosen-one": {
    services: PLAN_ALMANAC,
    shape: "available",
    edits: { app: { upTo: 1 } },
    opened: "app",
  },
  "plan-alone": { services: almanacApp(ONE_FILES).slice(1), shape: "small" },
  "plan-alone-grows": { services: almanacApp(NO_LINE).slice(1), shape: "small" },
  "plan-one": { services: almanacApp(ONE_FILES), shape: "available" },
  "plan-no-line": { services: almanacApp(NO_LINE), shape: "available", opened: "app" },
  "plan-no-line-more": {
    services: almanacApp(NO_LINE),
    shape: "available",
    edits: { app: { ha: true, upTo: 4 } },
    opened: "app",
  },
  "plan-unread": { services: almanacApp(undefined), shape: "small", read: false },
  "plan-unanswered": { services: almanacApp(undefined), shape: "small" },
  "plan-max": {
    services: PLAN_ALMANAC,
    shape: "available",
    edits: { app: { upTo: 10, cpu: "dedicated", cores: 8, memory: 47.875 } },
    opened: "app",
  },
};

function PlanDialog({ state }: { readonly state: State }) {
  const plan = PLANS[state];
  if (plan === undefined) return null;
  return (
    <PutLivePlanned
      changes={LIVE_CHANGES}
      edits={plan.edits}
      elsewhere={{ addressOf, outside: OUTSIDE, repositories: LIVE_REPOS }}
      onCancel={noop}
      onContinue={noop}
      onPress={noop}
      onSaved={noop}
      onWay={noop}
      ahead={undefined}
      opened={plan.opened}
      reach={plan.reach}
      read={plan.read}
      project="Almanac"
      sending={false}
      way={undefined}
      services={plan.services}
      shape={plan.shape}
      shapes={state === "plan-unanswered" ? LIVE_SHAPES_UNPRICED : LIVE_SHAPES}
      view={state === "plan-unread" ? LIVE_VIEW.checking : LIVE_VIEW.picked}
      zeropsName="Almanac - production"
    />
  );
}

/** The same window once it was pressed: its steps, a stop, or its address. */
function RunDialog({ state }: { readonly state: State }) {
  if (!isPressedRun(state)) return null;
  const { view, process } = liveRunOf(state);
  return (
    <PutLiveSheet
      changes={LIVE_CHANGES}
      chosen={LIVE_SHAPES[0]}
      limit={state === "live-failed" ? LIMIT : undefined}
      onChange={noop}
      onClose={noop}
      onPress={noop}
      place={{ groupId: "g-1", environmentId: "production" }}
      process={process}
      project="Almanac"
      reader={LIVE_READER}
      view={view}
    />
  );
}

const dialogOf = (state: State): "stage" | "live" | undefined =>
  state === "rows" ||
  state === "rows-unmerged" ||
  state === "stage-creating" ||
  state === "live-creating"
    ? undefined
    : state.startsWith("stage-")
      ? "stage"
      : "live";

function AddPlaceAt({ state }: { readonly state: State }) {
  const dialog = dialogOf(state);
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3 p-6 max-sm:p-4">
      <Rows state={state} />
      <PlaceSheetDialog onClose={noop} open={dialog !== undefined}>
        <DialogPopup initialFocus={false} key={state} showCloseButton={false}>
          {dialog === "stage" ? <StageDialog state={state} /> : null}
          {dialog === "live" && PLANS[state] === undefined && !isPressedRun(state) ? (
            <LiveDialog state={state} />
          ) : null}
          <RunDialog state={state} />
          {dialog === "live" ? <PlanDialog state={state} /> : null}
        </DialogPopup>
      </PlaceSheetDialog>
    </div>
  );
}

type Props = { readonly state: State };

export default defineFlow<(typeof states.states)[number], Props>(states, {
  frame: "page",
  view: AddPlaceAt,
  states: Object.fromEntries(states.states.map(({ id }) => [id, { state: id }])) as Record<
    State,
    Props
  >,
});
