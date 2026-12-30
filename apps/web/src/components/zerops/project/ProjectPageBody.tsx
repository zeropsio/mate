/**
 * A project's own page, in the place page's frame: the project's overview, a signpost. Its
 * production and stage, its Mates (each card opens its detail; one *Add a Mate* for either
 * kind) and the one card of what is set up once: who has access, merging, spend, code; last, the
 * project's quiet verbs (rename, delete).
 * The work itself (what waits on the person, changes, the next release) is the Board's. It reads
 * the group the overview's flow reads and draws through the same slots and system components its
 * card does, so a place and a Mate say the same on both; nothing on it is said twice.
 */
import { Link, useRouterState } from "@tanstack/react-router";
import { AddValue } from "~/components/settingsNext/places/AddValue";
import { ZeropsMateVerb } from "../ZeropsMateCard";
import { Fragment, useRef, useState, type ReactElement, type ReactNode } from "react";

import { Card } from "~/components/ui/card";

import type { CanonicalEnvironmentRow as EnvironmentRow } from "@t3tools/client-runtime/zerops";
import type { EnvironmentSlotRow, FirstDeploy } from "@t3tools/client-runtime/zerops";
import { firstDeployLine, firstDeployTone } from "@t3tools/client-runtime/zerops";
import { usePlaceLines } from "../system/usePlaceLines";
import { comingKeyOf } from "~/zerops/projectsInventory";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

import { Button, InlineButton } from "../../ui/button";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";
import { productionRowsOf } from "~/zerops/putLive.logic";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../../ui/dialog";
import { Skeleton } from "../../ui/skeleton";
import { cn } from "~/lib/utils";
import { GitDeliveryStatus } from "../GitDeliveryStatus";
import { PRODUCTION_OUTSIDE_MATE, type ProductionOffer } from "@t3tools/client-runtime/zerops";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { ComingMateFace, drawn, matesOf, type FlowMateEntry } from "../projects/flowSteps";
import {
  cardReady,
  placeLabel,
  type PlaceLine as PlaceLineData,
} from "../projects/projectCard.logic";
import { comingMateLine } from "../projects/projectsView.logic";
import type {
  ComingBirthRow,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "../projects/ZeropsProjectsFlow";
import { NextRelease, nextReleaseView, PlaceLine } from "../system";
import { OverviewAddMateCard, ComingMateCard, MateCards } from "../system/MateCard";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { placeVaultOf } from "../vault/placeVault.logic";
import { PlaceDoors } from "../place/PlaceDoors";
import { PlaceSitesLine } from "../place/PlaceSites";
import type { NextReleaseSummed } from "../place/useNextReleaseSummary";
import { FirstStageSeat, STAGE_MISSING_WORDS } from "../place/StageMissing";
import { OpensRow } from "../place/OpensRow";
import { automatedMatesLine, linesProductionFirst, productionFirst } from "./projectPage.logic";
import { LiveSays, NextReleaseSays, type LiveRelease } from "./PlaceSays";
import { SetupCard } from "./SetupCard";
import { ProjectDesigns } from "./ProjectDesigns";
import { StageFollowSays, StageUpdate } from "./StageFollow";
import { stageRowOf, type StageRowFacts } from "~/zerops/stage.logic";
import type { ProjectChange } from "~/zerops/useEnvironmentCreation";
import { useOpenReview } from "~/zerops/review";
import { useStageUpdate } from "~/zerops/useStageUpdate";
import { OutsideProductionForm, type OutsideControl } from "./OutsideProduction";
import { useProductionSlot } from "~/zerops/putLive";
import { FirstReleaseAhead } from "~/zerops/useFirstReleaseReads";
import { ProductionRow } from "../ProductionRow";
import { MERGING_TITLE } from "../projectMerging/projectMerging.logic";
import { flowProjectIds } from "../projects/ProjectCards";
import { ProjectCreditLine } from "../projects/ProjectCreditLine";
import { PAGE_WORDS } from "./pageLayout";
import { PageBody } from "~/components/ui/page";
import { Text } from "~/components/ui/text";
import { Section } from "~/components/ui/section";
import { useStagesBeingRemoved } from "../system/useStagesBeingRemoved";
import { stageRemovingLine } from "../projects/projectCard.logic";
import type { usePlaceFix } from "../projects/usePlaceFix";
import { ReleaseAhead } from "~/zerops/useReleaseServicePlan";

/** What the page reads beyond the overview's group: the project's environments and its release. */
export interface ProjectPageFacts {
  /** What production runs: its release, when it went out, a roll back's target and who made it. */
  readonly live: LiveRelease | undefined;
  /** Its repositories, as a git place's delivery names them. */
  readonly repos: ZeropsProjectFlow["repos"];
  readonly environments: ReadonlyArray<EnvironmentRow>;
  /** Its next release summed up (`useNextReleaseSummary`): where it runs, what it says, who made it. */
  readonly next: NextReleaseSummed;
  /** Its places: what exists, and a slot for each tier that does not (`environmentSlots`). */
  readonly slots: ReadonlyArray<EnvironmentSlotRow>;
  readonly release: ReleaseOffer;
  /** The project's rename or deletion, which holds every place's start. */
  readonly addingBlocked?: ProjectChange | undefined;
  /** A stage is being added, from its press on until HQ holds it: its row says so in place of Add. */
  readonly addingStage?: boolean | undefined;
  /** *Add stage*, pressed on a missing stage. */
  readonly onAddStage: () => void;
  /** A Stage's run, from its row while it is being created: its steps. */
  readonly onStageDetails?: ((projectId?: string) => void) | undefined;
  /** *Add a Stage* at the head of the places, where one stands and HQ offers another. */
  readonly onAddAnotherStage?: (() => void) | undefined;
  /** What production's slot offers the reader (`ProductionOffer`): its one row draws it. */
  readonly productionOffer: ProductionOffer;
  /** *Finish setup*, pressed on a half-made environment, by its project. */
  readonly onFinish: (id: string) => void;
  /** An environment of this application is being finished now. */
  readonly finishing: boolean;
  /** What a place says in place of its content while the grant withholds it; `null` while shown. */
  readonly withheldNotice?: ((projectId: string) => string | null) | undefined;
  /** Where a stage that runs nothing stands on its first deploy. */
  readonly firstDeployOf?: ((projectId: string) => FirstDeploy | undefined) | undefined;
  /** Reads that failed, each with its one retry. */
  readonly readFailures?: ReactNode;
  /** Read access asked from here, while the person reaches none of its stages and productions. */
  readonly accessAsks?: ReactNode;
  /**
   * HQ has told which environments the project has (`slots`); until then, or where it refuses to,
   * the places are the group's own lines, and nothing is offered as missing.
   */
  readonly declared: boolean;
  /** "Ask <Mate> to fix it" on a place that is not well, where the person has a Mate to ask. */
  readonly fixOf?: ReturnType<typeof usePlaceFix>;
  /**
   * Changing the address of a production said to be deployed outside Mate, or taking it back
   * (`useAppOutsideProduction`): who may, and the press. Absent outside an account.
   */
  readonly outside?: OutsideControl | undefined;
}

/**
 * The project's automated Mates, as its Mates' section says them: what they do, what the
 * organization's automated Mates spent this month against what they may and the press that adds
 * one (`line`), and what each spent, by its project (`spentOf`).
 */
export interface ProjectPageAutomated {
  readonly line: ReactNode;
  readonly spentOf: (projectId: string) => string | undefined;
}

/**
 * The automated Mates' line under the Mates' heading: how many of the project's Mates are
 * automated (each card is marked), then what the organization's automated Mates spent this month
 * against what they may (`spend`, `spendLine`; `null` while unread), then for an Owner or Admin
 * the way to Settings › Automation (`settings`, the link it renders as), where what they may
 * spend, their model and its key are set.
 */
export function AutomatedMatesLine({
  count,
  spend,
  settings,
}: {
  readonly count: number;
  readonly spend: string | null;
  readonly settings?: ReactElement | undefined;
}) {
  return (
    <span data-zerops-surface="project-automated-line">
      {automatedMatesLine(count)}
      {/* Each dot goes with what follows it: a wrapped line never ends on one. */}
      {spend === null ? null : (
        <>
          {" "}
          <span className="whitespace-nowrap tabular-nums">· {spend}</span>
        </>
      )}
      {settings === undefined ? null : (
        <>
          {" "}
          <span className="whitespace-nowrap">
            · <InlineButton render={settings}>Automation settings</InlineButton>
          </span>
        </>
      )}
    </span>
  );
}

/** The side column's rows, and what their *Manage* opens: each a dialog over the page. */
export interface ProjectPageSetup {
  /** Code, Who has access, Merging and Spend, in that order; each given its *Manage*. */
  readonly rows: (open: { readonly access: () => void; readonly merging: () => void }) => ReactNode;
  /** Who has access where: opened from People, or by a place's link to its column. */
  readonly access: ReactNode;
  /** Who can merge: opened from the Merging row. */
  readonly merging: ReactNode;
}

interface ProjectPageBodyProps<T> {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  /** Why the project takes no Mate now, known before the press. */
  readonly addMateWhy: string | null;
  /** The person only reads here: *Add a Mate* is not theirs to want, and is not drawn. */
  readonly addMateHidden?: boolean;
  readonly onAddMate: () => void;
  /** Adds an automated Mate: *Add a Mate* asks which kind. */
  readonly onAddAutomated: () => void;
  /** Its automated Mates, where it has some. */
  readonly automated?: ProjectPageAutomated | undefined;
  readonly facts: ProjectPageFacts;
  readonly setup: ProjectPageSetup;
  /**
   * The project itself, its rename and deletion: last, or under Production and stage while it has
   * no Mate, where deleting it is what is left to do and stands in view.
   */
  readonly general?: ReactNode;
}

export function ProjectPageBody<T>({
  entry,
  props,
  addMateWhy,
  addMateHidden = false,
  onAddMate,
  onAddAutomated,
  automated,
  facts,
  setup,
  general,
}: ProjectPageBodyProps<T>) {
  const { flow } = entry;
  const mateLess = flow.mates.length === 0 && (props.setUpMate?.(entry) ?? []).length === 0;
  const placeFacts = props.cardPlaces?.(entry);
  const lines = linesProductionFirst(usePlaceLines(flow, placeFacts));
  const hash = useRouterState({ select: (state) => state.location.hash });
  const [open, setOpen] = useState(() => ({ access: hash.startsWith("access-"), merging: false }));
  return (
    <PageBody data-zerops-surface="project-page">
      {/* What needs the person, together: a read that failed, access asked, credit run out. */}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 empty:hidden">
        {facts.readFailures}
        {facts.accessAsks}
        <ProjectCreditLine projectIds={flowProjectIds(entry.flow)} />
      </div>
      <ProjectPlaces entry={entry} facts={facts} lines={lines} props={props} />
      {mateLess ? general : null}
      <ProjectMates
        addMateHidden={addMateHidden}
        addMateWhy={addMateWhy}
        automated={automated}
        entry={entry}
        onAddAutomated={onAddAutomated}
        onAddMate={onAddMate}
        props={props}
      />
      <ProjectDesigns groupId={entry.group.groupId} onAddMate={onAddMate} />
      <SetupCard>
        {setup.rows({
          access: () => {
            setOpen((now) => ({ ...now, access: true }));
          },
          merging: () => {
            setOpen((now) => ({ ...now, merging: true }));
          },
        })}
      </SetupCard>
      {mateLess ? null : general}
      <SetupDialog
        label="Who has access"
        onClose={() => {
          setOpen((now) => ({ ...now, access: false }));
        }}
        open={open.access}
        wide
      >
        {setup.access}
      </SetupDialog>
      <SetupDialog
        label={MERGING_TITLE}
        onClose={() => {
          setOpen((now) => ({ ...now, merging: false }));
        }}
        open={open.merging}
      >
        {setup.merging}
      </SetupDialog>
    </PageBody>
  );
}

/**
 * One card, Production and stage, the same for a project not live yet and a live one, so the page
 * keeps its shape from the first press to live: one row per place, production first, its line
 * (which opens it) saying how it stands and what it runs, then its doors, Sites and Vault; on a
 * place that is not well the person's Mate to ask before its doors; under production a release on its
 * way or refused, whoever started it. No change's title stands here: a release says how many
 * changes and who made them, and its sheet lists them. Production not live yet, or under a Put
 * live, is its one row with its one slot (`ProductionRow`); said to run outside Mate, its quiet
 * line with *Change* in that slot. Every row is a place: with no Stage, the missing Stage is one
 * quiet line (`StageMissing`) and no row stands for a release nothing runs; a half-made place offers
 * *Finish setup*. Until HQ has told which environments exist, the places are the group's own lines, their
 * room held while none is read, so Mates and Changes never move down.
 */
function ProjectPlaces<T>({
  entry,
  props,
  facts,
  lines,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly facts: ProjectPageFacts;
  readonly lines: ReadonlyArray<PlaceLineData>;
}) {
  const groupId = entry.group.groupId;
  const { environments } = facts;
  const productionSlot = useProductionSlot(groupId, facts.productionOffer, entry.flow.production);
  const { slots } = facts;
  const lineOf = (id: string) => lines.find((line) => line.projectId === id);
  // Stages HQ removes now: their rows say so on every device.
  const removing = useStagesBeingRemoved(groupId);
  const { where, summary, faces: summaryFaces } = facts.next;
  // Each Stage's own source and rule, and its Update, as HQ carries them (`environment.stage`).
  const stageOf = (projectId: string | undefined) =>
    projectId === undefined
      ? undefined
      : environments.find(
          (row) => row.target.kind === "zerops" && row.target.projectId === projectId,
        )?.stage;
  const openReview = useOpenReview();
  const stageUpdates = useStageUpdate(
    groupId,
    environments.flatMap((row) => (row.stage === undefined ? [] : [row.stage.environment])),
  );
  /**
   * What a calm place holds, in the words every release surface uses: Production, Live and its
   * version (or the roll back it runs) and when; the Stage that follows main, the next release,
   * how many changes and who made them.
   */
  const placeSays = (line: PlaceLineData, projectId: string | undefined) => {
    if (line.dot !== "running" || projectId === undefined) return undefined;
    if (line.kind === "production")
      return facts.live === undefined ? undefined : (
        <LiveSays groupId={groupId} live={facts.live} />
      );
    const follow = line.kind === "stage" ? stageRowOf(stageOf(projectId)) : undefined;
    if (follow !== undefined) return <StageFollowSays byHand={line.byHand} facts={follow} />;
    return where.kind !== "stage" || where.projectId !== projectId ? undefined : (
      <NextReleaseSays faces={summaryFaces} groupId={groupId} summary={summary} />
    );
  };
  const nextInput = {
    release: facts.release,
    ready: cardReady(entry.flow),
    onStage: props.cardPlaces?.(entry).releaseOnStage,
  };
  const view = nextReleaseView(nextInput);
  // A release ready to go is offered only where the page's door offers it. One on its way, or
  // refused, is said from the flow, whoever started it.
  const next =
    view.kind === "none" ||
    (view.kind === "ready" &&
      props.renderReleaseVerb !== undefined &&
      !drawn(props.renderReleaseVerb(entry)))
      ? null
      : nextInput;
  // Production's line says the release on its way and who started it: the bar under it would say
  // that sentence again, so its one press stands at the line's end instead.
  const progressOnLine = (line: PlaceLineData | undefined) =>
    view.kind === "releasing" && line?.kind === "production" && line.dot === "releasing";
  /** Production's own line below its place line: a release on its way, or one that did not go. */
  const productionTail = (line: PlaceLineData | undefined, note: string | undefined) =>
    progressOnLine(line) ? null : next === null ? (
      note === undefined ? null : (
        <p className={PAGE_WORDS}>{note}</p>
      )
    ) : view.kind === "ready" ? null : (
      // What is ready is said by Stage's row, or with no Stage by the app bar's Release: its sheet
      // one press away either way.
      <NextRelease {...next} failureSaid={line?.trouble === true} />
    );
  const fixVerb = (line: PlaceLineData) => {
    const fix = line.trouble ? facts.fixOf?.(line) : undefined;
    return fix === undefined ? undefined : (
      <Button onClick={fix.onAsk} size="sm" variant="secondary">
        Ask {fix.name} to fix it
      </Button>
    );
  };
  const progressVerb = (line: PlaceLineData) =>
    view.kind !== "releasing" || !progressOnLine(line) ? undefined : (
      <Button
        data-zerops-primary-action={REVIEW_RELEASE_LABEL}
        onClick={(event) => {
          facts.release.onReview(event.currentTarget);
        }}
        size="sm"
        variant="secondary"
      >
        {view.verb}
      </Button>
    );
  /** What holds a Stage's Update, what it waits for or left out, or why its last one failed, under its row. */
  const stageTrouble = (environment: string | undefined, held: StageRowFacts["held"]) => {
    const update = environment === undefined ? undefined : stageUpdates.stages[environment];
    const said = held ?? (update === undefined || update.kind === "updating" ? undefined : update);
    if (said === undefined) return null;
    const { words } = said;
    const change = "change" in said ? said.change : undefined;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={cn(PAGE_WORDS, "min-w-0 flex-1 basis-64")} role="status">
          {words}
        </p>
        {change === undefined ? null : (
          <Button
            onClick={(event) => {
              openReview(
                { kind: "change", groupId, number: change },
                { from: event.currentTarget },
              );
            }}
            size="sm"
            variant="secondary"
          >
            Review change #{change}
          </Button>
        )}
      </div>
    );
  };
  /** *Update <name>* on a Stage whose source moved past what it runs. */
  const updateVerb = (line: PlaceLineData, projectId: string | undefined) => {
    const stage = line.kind === "stage" ? stageOf(projectId) : undefined;
    if (stage === undefined || stageRowOf(stage)?.update !== true) return undefined;
    return (
      <StageUpdate
        name={line.name}
        onUpdate={() => {
          stageUpdates.update(stage.environment);
        }}
        updating={stageUpdates.stages[stage.environment]?.kind === "updating"}
      />
    );
  };
  /** *Add value* on a Stage that misses one: its page holds the field. */
  const valueVerb = (line: PlaceLineData, projectId = line.projectId) =>
    line.dot !== "lacking" || projectId === undefined ? undefined : (
      <AddValue groupId={groupId} projectId={projectId} />
    );
  /**
   * A place row's verb before its doors: its fix where it is not well, the value it misses, the
   * release's progress, or a behind Stage's Update.
   */
  const placeVerb = (line: PlaceLineData, projectId?: string) =>
    fixVerb(line) ??
    valueVerb(line, projectId) ??
    progressVerb(line) ??
    updateVerb(line, projectId);
  /** A place HQ has told, that is no Git place and has something deployed, has Sites. */
  const sited = (line: PlaceLineData, environmentId: string | undefined) =>
    environmentId !== undefined && line.git === undefined && line.nothingDeployed !== true;
  /**
   * A place row's doors at its end: the way to its domains, by its HQ environment
   * (`environmentId`), where it has sites (`sited`), and its Vault.
   */
  const placeDoors = (line: PlaceLineData, environmentId: string | undefined) => {
    const open = props.openPlaceVault;
    const vault = open === undefined ? undefined : placeVaultOf(line);
    const place =
      environmentId === undefined || !sited(line, environmentId)
        ? undefined
        : { groupId, environmentId };
    return vault === undefined && place === undefined ? undefined : (
      <PlaceDoors
        name={placeLabel(line)}
        place={place}
        spread
        vault={
          vault === undefined || open === undefined ? undefined : { onOpen: () => open(vault) }
        }
      />
    );
  };
  const productionLine = lines.find(({ kind }) => kind === "production");
  /**
   * Production's row while it is not live here, or a Put live runs (`ProductionRow`); a
   * production outside Mate is that production's own line (`productionRowsOf`), with its *Change*
   * where the reader may.
   */
  const productionRow = (key: string, beside: boolean) => {
    const rows = productionRowsOf(productionSlot.slot, entry.flow.production.kind === "outside");
    return (
      <PlaceCard data-zerops-place="production" key={key}>
        {entry.flow.production.kind === "outside" && rows.own ? (
          <PlaceLine
            density="row"
            line={productionLine ?? OUTSIDE_LINE}
            trailing={
              facts.outside?.editable === true ? (
                <OutsideProductionForm
                  control={facts.outside}
                  current={{ address: entry.flow.production.addresses[0]?.url ?? null }}
                  name={entry.group.name}
                />
              ) : undefined
            }
          />
        ) : null}
        {rows.slot ? (
          <ProductionRow beside={beside || rows.own} density="page" slot={productionSlot} />
        ) : null}
      </PlaceCard>
    );
  };
  const placeCard = (slot: EnvironmentSlotRow) => {
    const tier = slot.kind === "devstage" ? "stage" : slot.tier;
    if (tier !== "production") return ownPlaceCard(slot);
    // A Put live under way or at its review is production's one row, whatever stands; one that
    // stopped after production was placed stands beside production's own row.
    if (slot.kind === "slot") return productionRow("production", false);
    const rows = productionRowsOf(productionSlot.slot, true);
    if (!rows.own) return productionRow(slot.id, false);
    if (!rows.slot) return ownPlaceCard(slot);
    return (
      <Fragment key={slot.id}>
        {ownPlaceCard(slot)}
        {productionRow(`${slot.id}:put-live`, true)}
      </Fragment>
    );
  };
  /** A place's own card: its line, its doors, its fix. */
  const ownPlaceCard = (slot: EnvironmentSlotRow) => {
    const tier = slot.kind === "devstage" ? "stage" : slot.tier;
    if (slot.kind === "slot") {
      // Its press went: the slot says it is being set up from then on, never Add again.
      // No Stage: its quiet line where Stage would stand, Add a Stage… at its end, then its
      // setting-up row from the confirm's press on. The section holds places only, so a release
      // nothing runs has no row here: the app bar's Release and Production's page carry it.
      return (
        <PlaceCard data-zerops-place="stage" key="stage">
          <FirstStageSeat
            adding={facts.addingStage === true}
            blocked={facts.addingBlocked}
            name={slot.name}
            onAdd={slot.add ? facts.onAddStage : undefined}
            onOpen={facts.onStageDetails === undefined ? undefined : () => facts.onStageDetails?.()}
          />
        </PlaceCard>
      );
    }
    if (slot.kind === "devstage" || slot.kind === "creating" || slot.kind === "half-made") {
      return (
        <PlaceCard data-zerops-place={tier} key={slot.id}>
          <OpensRow
            label={slot.line}
            onOpen={
              slot.kind === "creating" && tier === "stage" && facts.onStageDetails !== undefined
                ? () => facts.onStageDetails?.(slot.id)
                : undefined
            }
          >
            <PlaceLine
              density="row"
              line={{
                projectId: undefined,
                kind: tier,
                name: tier,
                dot: slot.kind === "creating" ? "releasing" : "none",
                words: [slot.line],
                trouble: false,
                addresses: [],
              }}
              trailing={
                slot.kind === "half-made" && slot.finish ? (
                  <Button
                    disabled={facts.finishing}
                    onClick={() => {
                      facts.onFinish(slot.id);
                    }}
                    size="sm"
                    variant="secondary"
                  >
                    Finish setup
                  </Button>
                ) : undefined
              }
            />
          </OpensRow>
        </PlaceCard>
      );
    }
    const environment = environments.find((row) => row.id === slot.id);
    if (environment === undefined) return null;
    if (environment.target.kind === "git")
      return (
        <PlaceCard data-zerops-place={environment.tier} key={slot.id}>
          <StopLine environment={environment} groupId={groupId} notice={null} />
          <GitDeliveryStatus
            delivery={environment.git}
            environment={{ target: environment.target, tier: environment.tier }}
            repos={facts.repos}
            showExpiry={false}
          />
        </PlaceCard>
      );
    const { projectId } = environment.target;
    // The flow keys a place's line by HQ's environment, which HQ mints apart from its Zerops
    // project; its doors (Sites, Vault) are the project's.
    const own = lineOf(environment.id);
    const held =
      own !== undefined && environment.tier === "stage" && environment.id in removing
        ? stageRemovingLine(own, removing[environment.id] ?? undefined)
        : own;
    const line = held === undefined ? undefined : { ...held, projectId };
    const notice = facts.withheldNotice?.(projectId) ?? null;
    return (
      <PlaceCard data-zerops-place={environment.tier} key={slot.id}>
        {line === undefined || notice !== null ? (
          <StopLine
            environment={environment}
            firstDeploy={facts.firstDeployOf?.(projectId)}
            groupId={groupId}
            notice={notice}
          />
        ) : (
          // Opened by its environment, as a bookmark names it: the same through a rename.
          <PlaceLine
            density="row"
            groupId={groupId}
            line={{ ...line, projectId: environment.id }}
            says={placeSays(line, projectId)}
            sited={sited(line, environment.id)}
            sites={
              sited(line, environment.id) ? (
                <PlaceSitesLine
                  addressable={line.dot === "running" && line.addresses.length === 0}
                  environmentId={environment.id}
                  groupId={groupId}
                  name={placeLabel(line)}
                />
              ) : undefined
            }
            tiles={placeVerb(line, projectId)}
            trailing={placeDoors(line, environment.id)}
          />
        )}
        {stageTrouble(environment.stage?.environment, stageRowOf(environment.stage)?.held)}
        {notice !== null ? null : environment.tier === "production" ? (
          productionTail(line, slot.note?.text)
        ) : slot.note === undefined ? null : (
          <p className={PAGE_WORDS}>{slot.note.text}</p>
        )}
      </PlaceCard>
    );
  };
  return (
    <Section
      action={
        facts.onAddAnotherStage === undefined ? undefined : (
          <Button onClick={facts.onAddAnotherStage} size="sm" variant="secondary">
            {STAGE_MISSING_WORDS.add}
          </Button>
        )
      }
      data-zerops-surface="project-places"
      title="Production and stage"
    >
      {facts.release.offered ? <ReleaseAhead groupId={groupId} /> : null}
      {/* Put live opens on an answer: what it asks is read while its press stands here. */}
      {productionSlot.slot.kind === "offer" ? <FirstReleaseAhead groupId={groupId} /> : null}
      <Card>
        {!facts.declared ? (
          lines.length === 0 ? (
            <PlaceCard aria-busy="true" data-zerops-places-held="">
              <PlaceHeld />
            </PlaceCard>
          ) : (
            lines.map((line) => (
              <PlaceCard
                data-zerops-place={line.kind}
                key={`${line.kind}:${line.projectId ?? line.name}`}
              >
                <PlaceLine
                  density="row"
                  groupId={groupId}
                  line={line}
                  says={placeSays(line, line.projectId)}
                  // HQ has not told its environments yet: no Sites until it does.
                  tiles={placeVerb(line)}
                  trailing={placeDoors(line, undefined)}
                />
                {line.kind === "production" ? productionTail(line, undefined) : null}
              </PlaceCard>
            ))
          )
        ) : (
          productionFirst(slots).map(placeCard)
        )}
      </Card>
    </Section>
  );
}

/** Production said to run outside Mate, before its place's line is read. */
const OUTSIDE_LINE: PlaceLineData = {
  projectId: undefined,
  kind: "production",
  name: "production",
  dot: "none",
  words: [PRODUCTION_OUTSIDE_MATE],
  trouble: false,
  addresses: [],
};

/** A place's line held while none is read: its room, and nothing that will be taken back. */
function PlaceHeld() {
  return (
    <div aria-hidden="true" className="flex min-h-8 items-center gap-2">
      <Skeleton className="h-4 w-48" />
    </div>
  );
}

/**
 * Every Mate of the project as a card in a grid, drawn as the Team page draws people (`OverviewMateCard`),
 * each saying what the menu says of it; what one waits on the person for is Waiting on you's, so
 * its card stays quiet. An automated Mate stands among them, marked, saying what it is on and what
 * it spent this month; under the heading, what they do, what they spent against what they may and
 * the press that adds one (`AutomatedMatesLine`). The grid's last card is the page's one *Add a
 * Mate*; with no Mate yet it is the whole section, saying so.
 */
function ProjectMates<T>({
  entry,
  props,
  addMateWhy,
  addMateHidden,
  onAddMate,
  onAddAutomated,
  automated,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  /** Why the project takes no Mate now, known before the press. */
  readonly addMateWhy: string | null;
  readonly addMateHidden: boolean;
  readonly onAddMate: () => void;
  readonly onAddAutomated: () => void;
  readonly automated: ProjectPageAutomated | undefined;
}) {
  const mates = matesOf(entry);
  const setUps = props.setUpMate?.(entry) ?? [];
  const draw = (mate: FlowMateEntry<T>) =>
    mate.kind === "coming" ? (
      <ComingMate
        birth={props.renderComingBirth?.(mate.mate.projectId)}
        key={comingKeyOf(entry.group, mate.mate.projectId)}
        mate={mate}
      />
    ) : (
      <Fragment key={props.getKey(mate.item)}>
        {props.renderMate(mate.item, {
          layout: "page-card",
          spent: automated?.spentOf(mate.mate.projectId),
        })}
      </Fragment>
    );
  return (
    <Section
      count={mates.length > 1 ? mates.length : undefined}
      data-zerops-step="mates"
      line={automated?.line}
      title="Mates"
    >
      <MateCards>
        {mates.map(draw)}
        {setUps.map((setUp) => (
          <ZeropsMateVerb
            disabled={setUp.disabled}
            key={setUp.key}
            label={setUp.label}
            onClick={setUp.onPress}
          />
        ))}
        {addMateHidden ? null : (
          <OverviewAddMateCard
            alone={mates.length === 0}
            line={ADD_MATE_GIVES}
            onAdd={onAddMate}
            onAddAutomated={onAddAutomated}
            why={addMateWhy}
          />
        )}
      </MateCards>
    </Section>
  );
}

/** What the add card says of a Mate, under its words. */
const ADD_MATE_GIVES = "Its own workspace and preview";

/** A Mate being created: waking, named, how far its birth has got; its card opens the birth's page. */
function ComingMate<T>({
  mate,
  birth,
}: {
  readonly mate: Extract<FlowMateEntry<T>, { kind: "coming" }>;
  readonly birth: ComingBirthRow | undefined;
}) {
  return (
    <ComingMateCard
      face={<ComingMateFace coming={mate.coming} size={64} />}
      line={birth?.line ?? comingMateLine(mate.coming)}
      menu={birth?.menu}
      name={mate.mate.name}
      onOpen={birth?.onOpen}
      stopped={birth?.stopped ?? false}
    />
  );
}

/**
 * What a side row's *Manage* opens: a dialog over the page, named as its row is, whose content
 * scrolls inside it. `wide`: a table or a ledger; `flush`: what it holds runs to the dialog's
 * edges (a masthead's hairline, a ledger's rows).
 */
function SetupDialog({
  label,
  open,
  onClose,
  wide = false,
  flush = false,
  children,
}: {
  readonly label: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly wide?: boolean;
  readonly flush?: boolean;
  readonly children: ReactNode;
}) {
  // Focus lands on what the dialog holds, not on its first row: a row focused unasked says its
  // tooltip, and the arrow keys scroll what is focused.
  const body = useRef<HTMLDivElement>(null);
  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      open={open}
    >
      <DialogPopup className={wide ? "max-w-3xl" : "max-w-lg"} initialFocus={body}>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
        </DialogHeader>
        {flush ? (
          // Flush, it runs to the dialog's edges under a hairline and scrolls by itself.
          <div
            className="min-h-0 overflow-y-auto rounded-b-sheet border-t border-border outline-none"
            data-flush=""
            data-sections="bare"
            ref={body}
            tabIndex={-1}
          >
            {children}
          </div>
        ) : (
          <DialogPanel>
            <div className="outline-none" data-sections="bare" ref={body} tabIndex={-1}>
              {children}
            </div>
          </DialogPanel>
        )}
      </DialogPopup>
    </Dialog>
  );
}

/** The project's state beside its title, where it is not calm: "Not live yet" on a hollow dot. */

/**
 * A place's card: its line, then what its release brought, then what goes to it next, in a content
 * card's room (16 px over and under, 20 px at its sides), a hairline from the place before it. A
 * phone gives its address the card's width, and a finger its line's height.
 */
function PlaceCard({
  children,
  ...data
}: { readonly children: ReactNode } & {
  readonly [key: `${"data" | "aria"}-${string}`]: string | undefined;
}) {
  return (
    <div {...data} className="group/place [[data-zerops-place]+&]:border-t">
      <div className="grid gap-2 px-5 py-4 max-sm:px-4 pointer-coarse:[&_[data-zerops-place-line=row]]:min-h-10">
        {children}
      </div>
    </div>
  );
}

/**
 * A place whose line is not read, or whose project the grant withholds: its title, which opens it,
 * and what is said in place of its content.
 */
export function StopLine({
  environment,
  firstDeploy,
  groupId,
  notice,
}: {
  readonly environment: Pick<EnvironmentRow, "id" | "name" | "tier">;
  readonly groupId: string;
  readonly notice: string | null;
  /** A stage that runs nothing yet: where its first deploy stands, said as its cell says it. */
  readonly firstDeploy?: FirstDeploy | undefined;
}) {
  const firstWord = firstDeployLine(firstDeploy);
  return (
    <span className="flex min-w-0 items-baseline gap-3 py-2 text-body">
      {notice === null ? (
        <InlineButton
          data-zerops-environment-id={environment.id}
          render={
            <Link params={{ groupId, projectId: environment.id }} to="/group/$groupId/$projectId" />
          }
          tone="plain"
        >
          {environmentTitle(environment.tier, environment.name)}
        </InlineButton>
      ) : null}
      {notice === null && firstWord !== undefined ? (
        <Text
          className="min-w-0"
          variant={firstDeployTone(firstDeploy) === "failed" ? "error" : "note"}
        >
          {firstWord}
        </Text>
      ) : null}
      {notice === null ? null : (
        <>
          <Text className="shrink-0" variant="heading">
            {environmentTitle(environment.tier, environment.tier)}
          </Text>
          <Text className="min-w-0" variant="note">
            {notice}
          </Text>
        </>
      )}
    </span>
  );
}
