/**
 * A project's own page, a signpost of rows: what needs the person, then Production and stage, its
 * Mates, its Task Board as the drawing that heads it, its Designs, and after them what the page is
 * given (`after`: Spend, Code, Who has access, Project settings). The work itself (what waits on the
 * person, changes, the next release) is the Board's and Production's page's. It reads the group
 * the overview's flow reads and draws through the same slots and system components its card does,
 * so a place and a Mate say the same on both; nothing on it is said twice.
 */
import { pressSaid, type ProjectPress } from "@t3tools/client-runtime/data";
import { PressBeside } from "../place/PressBeside";
import { Link, useNavigate } from "@tanstack/react-router";
import { AddValue } from "~/components/settingsNext/places/AddValue";
import { ZeropsMateVerb } from "../ZeropsMateCard";
import { Fragment, useState, type ReactElement, type ReactNode } from "react";
import { BotIcon, PlusIcon } from "lucide-react";

import type { CanonicalEnvironmentRow as EnvironmentRow } from "@t3tools/client-runtime/zerops";
import type { EnvironmentSlotRow, FirstDeploy } from "@t3tools/client-runtime/zerops";
import { firstDeployLine, firstDeployTone } from "@t3tools/client-runtime/zerops";
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { usePlaceLines } from "../system/usePlaceLines";
import { comingKeyOf } from "~/zerops/projectsInventory";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { NO_MATE_ROWS, rowFace } from "~/zerops/mateRowFallback";

import { Button } from "../../ui/button";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";
import { productionRowsOf } from "~/zerops/putLive.logic";
import { Dot } from "../../ui/dot";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Skeleton } from "../../ui/skeleton";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { cn } from "~/lib/utils";
import { useReleaseMoment } from "~/hooks/useHourClock";
import { GitDeliveryStatus } from "../GitDeliveryStatus";
import { PRODUCTION_OUTSIDE_MATE, type ProductionOffer } from "@t3tools/client-runtime/zerops";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { ComingMateFace, drawn, matesOf, type FlowMateEntry } from "../projects/flowSteps";
import {
  cardReady,
  keyGapOnLine,
  placeLabel,
  type PlaceLine as PlaceLineData,
} from "../projects/projectCard.logic";
import { comingMateLine } from "../projects/projectsView.logic";
import type {
  ComingBirthRow,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "../projects/ZeropsProjectsFlow";
import { NextRelease, nextReleaseView } from "../system";
import { MovedPlaceRow, ProjectPlaceRow } from "./ProjectPlaceRow";
import { ProjectMateRow } from "./ProjectMateRow";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { placeVaultOf } from "../vault/placeVault.logic";
import { PlaceDoors } from "../place/PlaceDoors";
import { FirstStageSeat, STAGE_MISSING_WORDS } from "../place/StageMissing";
import { MATES_TITLE, MatesHelp, PLACES_TITLE, PlacesHelp } from "./projectHelp";
import { linesProductionFirst, productionFirst } from "./projectPage.logic";
import { LiveSays, StageSays, type LiveRelease } from "./PlaceSays";
import { ProjectBoard } from "./ProjectBoard";
import { ProjectDesigns } from "./ProjectDesigns";
import { STAGE_BEHIND_WORDS, StageUpdate } from "./StageFollow";
import { stageRowOf, type StageRowFacts } from "~/zerops/stage.logic";
import { useOpenReview } from "~/zerops/review";
import { useStageUpdate } from "~/zerops/useStageUpdate";
import { useMovedPlaceRemovable } from "~/zerops/movedAway";
import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";
import { OutsideProductionForm, type OutsideControl } from "./OutsideProduction";
import { useProductionSlot } from "~/zerops/putLive";
import { FirstReleaseAhead } from "~/zerops/useFirstReleaseReads";
import { ProductionPageRow } from "./ProductionPageRow";
import { flowProjectIds } from "../projects/ProjectCards";
import { ProjectCreditLine } from "../projects/ProjectCreditLine";
import { PAGE_WORDS } from "./pageLayout";
import type { WayPlace } from "../workWay/workWay.logic";
import { PageBody } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { MateFace } from "../primitives";
import { PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import {
  PageRow,
  PageRows,
  RowOpens,
  RowSeat,
  RowUnfolds,
} from "~/components/settingsNext/pageRows";
import { useStagesBeingRemoved } from "../system/useStagesBeingRemoved";
import { stageRemovingLine } from "../projects/projectCard.logic";
import type { usePlaceFix } from "../projects/usePlaceFix";
import { ReleaseAhead } from "~/zerops/useReleaseServicePlan";

/** No Stage can be added here (`stageAddable`): its seat says it is optional and offers nothing. */
const NO_STAGE_TO_ADD: ProjectPress = { kind: "absent", why: "" };

/** What the page reads beyond the overview's group: the project's environments and its release. */
export interface ProjectPageFacts {
  /** What production runs: its release, when it went out, a roll back's target and who made it. */
  readonly live: LiveRelease | undefined;
  /** Its repositories, as a git place's delivery names them. */
  readonly repos: ZeropsProjectFlow["repos"];
  readonly environments: ReadonlyArray<EnvironmentRow>;
  /** Its places: what exists, and a slot for each tier that does not (`environmentSlots`). */
  readonly slots: ReadonlyArray<EnvironmentSlotRow>;
  readonly release: ReleaseOffer;
  /** The one answer about *Add a Stage*. */
  readonly addStage: ProjectPress;
  /** A stage is being added, from its press on until HQ holds it: its row says so in place of Add. */
  readonly addingStage?: boolean | undefined;
  /** *Add a Stage*, pressed on a missing stage. */
  readonly onAddStage: () => void;
  /** A Stage's run, from its row while it is being created: its steps. */
  readonly onStageDetails?: ((projectId?: string) => void) | undefined;
  /** One Stage stands: *Add a Stage* is at the head of the places. */
  readonly another?: boolean | undefined;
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
  /** The places its Board's drawing hangs after main. */
  readonly wayPlaces: ReadonlyArray<WayPlace>;
  /** The stages and productions Zerops hides from the reader, each with its ask for read access. */
  readonly hidden?: ReadonlyArray<{
    readonly kind: "hidden";
    readonly id: string;
    readonly tier: string;
    readonly row: ReactNode;
  }>;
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
  /** Settings › Automation, as the link it renders as, for who may open it. */
  readonly automation?: ReactElement | undefined;
  readonly facts: ProjectPageFacts;
  /** The sections after Designs: Spend, Code, Who has access, Project settings. */
  readonly after: ReactNode;
}

export function ProjectPageBody<T>({
  entry,
  props,
  addMateWhy,
  addMateHidden = false,
  onAddMate,
  onAddAutomated,
  automation,
  facts,
  after,
}: ProjectPageBodyProps<T>) {
  const { flow } = entry;
  const placeFacts = props.cardPlaces?.(entry);
  const lines = linesProductionFirst(usePlaceLines(flow, placeFacts));
  return (
    <PageBody data-zerops-surface="project-page">
      {/* What needs the person, together: a read that failed, credit run out. */}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 empty:hidden">
        {facts.readFailures}
        <ProjectCreditLine projectIds={flowProjectIds(entry.flow)} />
      </div>
      <ProjectPlaces entry={entry} facts={facts} lines={lines} props={props} />
      <ProjectMates
        addMateHidden={addMateHidden}
        addMateWhy={addMateWhy}
        automation={automation}
        entry={entry}
        onAddAutomated={onAddAutomated}
        onAddMate={onAddMate}
        props={props}
      />
      <ProjectBoard
        groupId={entry.group.groupId}
        merged={facts.release.carries ?? null}
        places={facts.wayPlaces}
      />
      <ProjectDesigns
        addMateHidden={addMateHidden}
        groupId={entry.group.groupId}
        onAddMate={onAddMate}
      />
      {after}
    </PageBody>
  );
}

/**
 * Production and stage, one card of rows, the same for a project not live yet and a live one, so
 * the page keeps its shape from the first press to live: one row per place, production first, its
 * dot, its name, what it runs and when, its app's tiles under it, and at its end Manage domains,
 * Vault (each place's own page) and the arrow to its page. A place that is not well says why in
 * red with the person's Mate to ask; a Stage behind what it builds from is amber with its Update;
 * under production a release on its way or refused, whoever started it. Production not live yet,
 * or under a Put live, is its one row with its one press (`ProductionRow`); said to run outside
 * Mate, its quiet row with *Change*. With no Stage, the missing Stage is one quiet row with
 * *Add a Stage* (`FirstStageSeat`); a half-made place offers *Finish setup*. Until HQ has told
 * which environments exist, the places are the group's own rows, their room held while none is
 * read, so the sections under them never move down.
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
  const moment = useReleaseMoment();
  const lineOf = (id: string) => lines.find((line) => line.projectId === id);
  // Stages HQ removes now: their rows say so on every device.
  const removing = useStagesBeingRemoved(groupId);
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
  /** A Stage that runs, also one behind what it builds from. */
  const stageRuns = (line: PlaceLineData) => line.dot === "running" || line.state === "behind";
  /**
   * What a calm place runs and when: Production its version and the day it went out (or the roll
   * back it runs), a Stage the day what it runs was chosen. A Stage that runs another version than
   * HQ last put there says that sentence instead (its line's facts).
   */
  const placeSays = (line: PlaceLineData, projectId: string | undefined) => {
    if (projectId === undefined) return undefined;
    if (line.kind === "production")
      return line.dot !== "running" || facts.live === undefined ? undefined : (
        <LiveSays live={facts.live} />
      );
    const stage = stageOf(projectId);
    if (!stageRuns(line) || line.byHand !== undefined || stage === undefined) return undefined;
    return <StageSays when={moment(stageRowOf(stage)?.chosenAt)} />;
  };
  /** A calm Stage whose source moved past what it runs: its amber dot and words. */
  const behindOf = (line: PlaceLineData, projectId: string | undefined) =>
    line.kind === "stage" && stageRuns(line) && stageRowOf(stageOf(projectId))?.behind
      ? STAGE_BEHIND_WORDS
      : undefined;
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
  /** Production's own words under its row: a release on its way, or one that did not go. */
  const productionTail = (line: PlaceLineData | undefined, note: string | undefined) =>
    progressOnLine(line) ? null : next === null ? (
      note === undefined ? null : (
        <p className={PAGE_WORDS}>{note}</p>
      )
    ) : view.kind === "ready" ? null : (
      // What is ready is said by the app bar's Release and Production's page: its sheet one press
      // away either way.
      <NextRelease
        {...next}
        // Only the line that says Failed says the release's failure; under a worse word it is the bar's.
        failureSaid={line?.dot === "failed" && !keyGapOnLine(line)}
      />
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
  /** *Update* on a Stage whose source moved past what it runs. */
  const updateVerb = (line: PlaceLineData, projectId: string | undefined) => {
    const stage = line.kind === "stage" ? stageOf(projectId) : undefined;
    if (stage === undefined || stageRowOf(stage)?.update !== true) return undefined;
    return (
      <StageUpdate
        onUpdate={() => {
          stageUpdates.update(stage.environment);
        }}
        updating={stageUpdates.stages[stage.environment]?.kind === "updating"}
      />
    );
  };
  /** *Add value* on a Stage that misses one: its page holds the field. */
  const valueVerb = (line: PlaceLineData, projectId = line.projectId) =>
    line.lacks === undefined || line.lacks.restarting || projectId === undefined ? undefined : (
      <AddValue groupId={groupId} projectId={projectId} />
    );
  /**
   * A place row's press before its doors: its fix where it is not well, the value it misses, the
   * release's progress, or a behind Stage's Update.
   */
  const placeVerb = (line: PlaceLineData, projectId?: string) =>
    fixVerb(line) ??
    valueVerb(line, projectId) ??
    progressVerb(line) ??
    updateVerb(line, projectId);
  /** A place HQ has told, that is no Git place and has something deployed, has sites. */
  const sited = (line: PlaceLineData, environmentId: string | undefined) =>
    environmentId !== undefined && line.git === undefined && line.nothingDeployed !== true;
  /**
   * A place row's doors at its end, by its HQ environment (`environmentId`): Manage domains and its
   * app's button where it has sites (`sited`), and its Vault, each its own page.
   */
  const placeDoors = (line: PlaceLineData, environmentId: string | undefined) => {
    if (environmentId === undefined || placeVaultOf(line) === undefined) return undefined;
    return (
      <PlaceDoors
        look="row"
        name={placeLabel(line)}
        place={
          sited(line, environmentId)
            ? {
                groupId,
                environmentId,
                addressable: line.dot === "running" && line.addresses.length === 0,
              }
            : undefined
        }
        vault={{ link: <PlacePageLink groupId={groupId} place={environmentId} sub="vault" /> }}
      />
    );
  };
  const productionLine = lines.find(({ kind }) => kind === "production");
  /**
   * Production's row while it is not live here, or a Put live runs (`ProductionRow`); a
   * production outside Mate is that production's own row (`productionRowsOf`), with its *Change*
   * where the reader may.
   */
  const productionRow = (key: string, beside: boolean) => {
    const rows = productionRowsOf(productionSlot.slot, entry.flow.production.kind === "outside");
    return (
      <Fragment key={key}>
        {entry.flow.production.kind === "outside" && rows.own ? (
          <ProjectPlaceRow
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
        {rows.slot ? <ProductionPageRow beside={beside || rows.own} slot={productionSlot} /> : null}
      </Fragment>
    );
  };
  const placeRow = (slot: EnvironmentSlotRow) => {
    const tier = slot.kind === "devstage" ? "stage" : slot.tier;
    if (tier !== "production") return ownPlaceRow(slot);
    // A Put live under way or at its review is production's one row, whatever stands; one that
    // stopped after production was placed stands beside production's own row.
    if (slot.kind === "slot") return productionRow("production", false);
    const rows = productionRowsOf(productionSlot.slot, true);
    if (!rows.own) return productionRow(slot.id, false);
    if (!rows.slot) return ownPlaceRow(slot);
    return (
      <Fragment key={slot.id}>
        {ownPlaceRow(slot)}
        {productionRow(`${slot.id}:put-live`, true)}
      </Fragment>
    );
  };
  /** A place's own row, and what is said under it. */
  const ownPlaceRow = (slot: EnvironmentSlotRow) => {
    const tier = slot.kind === "devstage" ? "stage" : slot.tier;
    if (slot.kind === "slot") {
      // No Stage: its quiet row where Stage would stand, Add a Stage at its end, then its
      // setting-up row from the confirm's press on. The section holds places only, so a release
      // nothing runs has no row here: the app bar's Release and Production's page carry it.
      return (
        <PlaceItem data-zerops-place="stage" key="stage">
          <FirstStageSeat
            adding={facts.addingStage === true}
            name={slot.name}
            onAdd={facts.onAddStage}
            press={slot.add ? facts.addStage : NO_STAGE_TO_ADD}
            onOpen={facts.onStageDetails === undefined ? undefined : () => facts.onStageDetails?.()}
          />
        </PlaceItem>
      );
    }
    if (slot.kind === "devstage" || slot.kind === "creating" || slot.kind === "half-made") {
      return (
        <PlaceItem data-zerops-place={tier} key={slot.id}>
          <ProjectPlaceRow
            line={{
              projectId: undefined,
              kind: tier,
              name: tier,
              dot: slot.kind === "creating" ? "releasing" : "none",
              words: [slot.line],
              trouble: false,
              addresses: [],
            }}
            onOpen={
              slot.kind === "creating" && tier === "stage" && facts.onStageDetails !== undefined
                ? () => facts.onStageDetails?.(slot.id)
                : undefined
            }
            tiles={
              slot.kind === "half-made" && slot.finish ? (
                <Button
                  disabled={facts.finishing || slot.held === true}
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
        </PlaceItem>
      );
    }
    const environment = environments.find((row) => row.id === slot.id);
    if (environment === undefined) return null;
    if (environment.target.kind === "git")
      return (
        <PlaceItem
          data-zerops-place={environment.tier}
          key={slot.id}
          under={
            <GitDeliveryStatus
              delivery={environment.git}
              environment={{ target: environment.target, tier: environment.tier }}
              repos={facts.repos}
              showExpiry={false}
            />
          }
        >
          <StopLine environment={environment} groupId={groupId} notice={null} />
        </PlaceItem>
      );
    const { projectId } = environment.target;
    // The flow keys a place's line by HQ's environment, which HQ mints apart from its Zerops
    // project; its doors (Domains, Vault) are the environment's pages.
    const own = lineOf(environment.id);
    const held =
      own !== undefined && environment.tier === "stage" && environment.id in removing
        ? stageRemovingLine(own, removing[environment.id] ?? undefined)
        : own;
    const line = held === undefined ? undefined : { ...held, projectId };
    const notice = facts.withheldNotice?.(projectId) ?? null;
    return (
      <PlaceItem
        data-zerops-place={environment.tier}
        key={slot.id}
        under={
          <>
            {environment.elsewhereSince !== undefined
              ? null
              : stageTrouble(environment.stage?.environment, stageRowOf(environment.stage)?.held)}
            {environment.elsewhereSince !== undefined ||
            notice !== null ? null : environment.tier === "production" ? (
              productionTail(line, slot.note?.text)
            ) : slot.note === undefined ? null : (
              <p className={PAGE_WORDS}>{slot.note.text}</p>
            )}
          </>
        }
      >
        {environment.elsewhereSince !== undefined && !(environment.id in removing) ? (
          <MovedPlace
            groupId={groupId}
            name={environment.name}
            place={environment.id}
            tier={environment.tier}
          />
        ) : line === undefined || notice !== null ? (
          <StopLine
            environment={environment}
            firstDeploy={facts.firstDeployOf?.(projectId)}
            groupId={groupId}
            notice={notice}
          />
        ) : (
          // Opened by its environment, as a bookmark names it: the same through a rename.
          <ProjectPlaceRow
            behind={behindOf(line, projectId)}
            groupId={groupId}
            line={{ ...line, projectId: environment.id }}
            says={placeSays(line, projectId)}
            sited={sited(line, environment.id)}
            tiles={placeVerb(line, projectId)}
            trailing={placeDoors(line, environment.id)}
          />
        )}
      </PlaceItem>
    );
  };
  return (
    <Section
      action={
        facts.another !== true || facts.addStage.kind === "absent" ? undefined : (
          <PressBeside why={pressSaid(facts.addStage)}>
            <Button
              disabled={facts.addStage.kind === "held"}
              onClick={facts.onAddStage}
              size="sm"
              variant="secondary"
            >
              <PlusIcon aria-hidden="true" />
              {STAGE_MISSING_WORDS.addShort}
            </Button>
          </PressBeside>
        )
      }
      data-zerops-surface="project-places"
      help={<PlacesHelp />}
      title={PLACES_TITLE}
    >
      {facts.release.offered ? <ReleaseAhead groupId={groupId} /> : null}
      {/* Put live opens on an answer: what it asks is read while its press stands here. */}
      {productionSlot.slot.kind === "offer" && productionSlot.slot.held === undefined ? (
        <FirstReleaseAhead groupId={groupId} />
      ) : null}
      <PageRows>
        {!facts.declared ? (
          lines.length === 0 ? (
            <div aria-busy="true" data-zerops-places-held="">
              <PageRow lead={<RowSeat />} title={<Skeleton className="h-4 w-48" />} />
            </div>
          ) : (
            lines.map((line) => (
              <PlaceItem
                data-zerops-place={line.kind}
                key={`${line.kind}:${line.projectId ?? line.name}`}
                under={line.kind === "production" ? productionTail(line, undefined) : null}
              >
                <ProjectPlaceRow
                  behind={behindOf(line, line.projectId)}
                  groupId={groupId}
                  line={line}
                  says={placeSays(line, line.projectId)}
                  // HQ has not told its environments yet: no sites until it does.
                  tiles={placeVerb(line)}
                />
              </PlaceItem>
            ))
          )
        ) : (
          productionFirst(slots, facts.hidden ?? []).map((place) =>
            place.kind === "hidden" ? (
              <PlaceItem data-zerops-place={place.tier} key={place.id}>
                {place.row}
              </PlaceItem>
            ) : (
              placeRow(place)
            ),
          )
        )}
      </PageRows>
    </Section>
  );
}

/** A place another organization has now, with the way to its removal for who may remove it. */
function MovedPlace({
  groupId,
  name,
  place,
  tier,
}: {
  readonly groupId: string;
  readonly name: string;
  readonly place: string;
  readonly tier: "stage" | "production";
}) {
  const navigate = useNavigate();
  const removes = useMovedPlaceRemovable(groupId, { id: place, tier });
  return (
    <MovedPlaceRow
      kind={tier}
      onOpen={() => {
        void navigate(placePageLocation(groupId, place));
      }}
      remove={
        removes === true ? (
          <PlacePageLink groupId={groupId} place={place} sub="settings" />
        ) : undefined
      }
      title={environmentTitle(tier, name)}
    />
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

/**
 * One place in the card: its row, then what is said under it (a release on its way, what holds
 * an Update, a Git place's delivery) on the row's words' edge.
 */
function PlaceItem({
  children,
  under,
  ...data
}: {
  readonly children: ReactNode;
  readonly under?: ReactNode;
} & {
  readonly [key: `${"data" | "aria"}-${string}`]: string | undefined;
}) {
  return (
    <div {...data}>
      {children}
      <div className="grid gap-2 ps-16 pe-5 pb-3 empty:hidden max-sm:pe-4">{under}</div>
    </div>
  );
}

/** Past this many, a colleague's Mate that needs nothing of the reader folds behind one row. */
const FOLD_PAST = 7;
/** How many folded Mates' faces the fold's row shows. */
const FOLDED_FACES = 5;

/**
 * The project's Mates, one row each (`ProjectMateRow`), read as the menu reads them; then Mates
 * being made and the set-up verbs HQ offers, rows too. Past seven, the reader's own and those that
 * need something of them first, and every colleague's quiet one behind one row, "N more" with
 * their faces, which unfolds. The heading says how many, then *Automation* (Settings ›
 * Automation, for who may open it) and the page's one *Add a Mate*, which asks which kind.
 */
function ProjectMates<T>({
  entry,
  props,
  addMateWhy,
  addMateHidden,
  onAddMate,
  onAddAutomated,
  automation,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  /** Why the project takes no Mate now, known before the press. */
  readonly addMateWhy: string | null;
  readonly addMateHidden: boolean;
  readonly onAddMate: () => void;
  readonly onAddAutomated: () => void;
  readonly automation: ReactElement | undefined;
}) {
  const mates = matesOf(entry);
  const setUps = props.setUpMate?.(entry) ?? [];
  const orgId = useAccountOrgId();
  const rows = useProjection(orgMateRows, orgId, NO_MATE_ROWS);
  const [unfolded, setUnfolded] = useState(false);
  // A colleague's or nobody's Mate that waits on nobody here.
  const quiet = (mate: FlowMateEntry<T>) =>
    mate.kind === "listed" &&
    rows[mate.mate.projectId]?.mine === false &&
    rows[mate.mate.projectId]?.actsForViewer !== true;
  const folds = !unfolded && mates.length > FOLD_PAST;
  const shown = folds ? mates.filter((mate) => !quiet(mate)) : mates;
  const folded = folds ? mates.filter(quiet) : [];
  const draw = (mate: FlowMateEntry<T>) =>
    mate.kind === "coming" ? (
      <ComingMate
        birth={props.renderComingBirth?.(mate.mate.projectId)}
        key={comingKeyOf(entry.group, mate.mate.projectId)}
        mate={mate}
      />
    ) : (
      <Fragment key={props.getKey(mate.item)}>
        {props.renderMate(mate.item, { layout: "page-row", row: ProjectMateRow })}
      </Fragment>
    );
  return (
    <Section
      action={
        <span className="flex items-center gap-1">
          {automation === undefined ? null : (
            <Button render={automation} size="sm" variant="ghost">
              <BotIcon aria-hidden="true" />
              Automation
            </Button>
          )}
          {addMateHidden ? null : (
            <AddMate onAdd={onAddMate} onAddAutomated={onAddAutomated} why={addMateWhy} />
          )}
        </span>
      }
      count={mates.length > 1 ? mates.length : undefined}
      data-zerops-step="mates"
      help={<MatesHelp />}
      title={MATES_TITLE}
    >
      <PageRows aria-label="Mates">
        {shown.map(draw)}
        {folded.length === 0 ? null : (
          <PageRow
            end={
              <>
                <span className="flex items-center -space-x-1 max-sm:hidden">
                  {folded.slice(0, FOLDED_FACES).map((mate) => {
                    const face = rowFace(rows, mate.mate.projectId);
                    return (
                      <MateFace
                        key={mate.mate.projectId}
                        shape={face.shape}
                        size={20}
                        state="idle"
                        tint={face.tint}
                      />
                    );
                  })}
                </span>
                <RowUnfolds />
              </>
            }
            lead={<RowSeat />}
            onPress={() => {
              setUnfolded(true);
            }}
            title={<span className="text-muted-foreground">{`${String(folded.length)} more`}</span>}
          />
        )}
        {setUps.map((setUp) => (
          <PageRow
            fix={
              <ZeropsMateVerb
                disabled={setUp.disabled}
                label={setUp.label}
                onClick={setUp.onPress}
              />
            }
            key={setUp.key}
            lead={
              <RowSeat>
                <Dot hollow />
              </RowSeat>
            }
            line={setUp.why ?? NOT_SET_UP}
            title={MATE_WORD}
          />
        ))}
        {mates.length + setUps.length === 0 ? (
          <PageRow lead={<RowSeat />} line={ADD_MATE_GIVES} title="No Mate yet" />
        ) : null}
      </PageRows>
    </Section>
  );
}

/** What a set-up verb's row says of the Mate it sets up. */
const NOT_SET_UP = "Not set up yet";
/** What a project with no Mate says in their row's place. */
const ADD_MATE_GIVES = "Each Mate has its own workspace and preview";

/**
 * The page's one *Add a Mate*: it asks which kind, a menu from the first frame, so no press lands
 * on a swap. Held, it says why in its tooltip.
 */
function AddMate({
  onAdd,
  onAddAutomated,
  why,
}: {
  readonly onAdd: () => void;
  readonly onAddAutomated: () => void;
  readonly why: string | null;
}) {
  const press = (
    <Button data-zerops-surface="add-mate" disabled={why !== null} size="sm" variant="secondary">
      <PlusIcon aria-hidden="true" />
      Add a Mate
    </Button>
  );
  if (why !== null)
    return (
      <Tooltip>
        <TooltipTrigger render={<span className="flex" />}>{press}</TooltipTrigger>
        <TooltipPopup>{why}</TooltipPopup>
      </Tooltip>
    );
  return (
    <Menu>
      <MenuTrigger render={press} />
      <MenuPopup align="end" width="fit">
        <MenuItem data-zerops-surface="add-mate-kind" onClick={onAdd}>
          <span className="grid">
            <span>A Mate</span>
            <span className="text-muted-foreground">
              Its own workspace and preview, for you to work with
            </span>
          </span>
        </MenuItem>
        <MenuItem data-zerops-surface="add-automated-mate" onClick={onAddAutomated}>
          <span className="grid">
            <span>An automated Mate</span>
            <span className="text-muted-foreground">Takes tasks from the Board by itself</span>
          </span>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

/** A Mate being created: waking, named, how far its birth has got; its row opens the birth's page. */
function ComingMate<T>({
  mate,
  birth,
}: {
  readonly mate: Extract<FlowMateEntry<T>, { kind: "coming" }>;
  readonly birth: ComingBirthRow | undefined;
}) {
  const stopped = birth?.stopped ?? false;
  const line = birth?.line ?? comingMateLine(mate.coming);
  return (
    // Under way it is busy; stopped, nothing is coming until someone continues it.
    <div aria-busy={stopped ? undefined : true} data-zerops-surface="mate-coming">
      <PageRow
        end={
          <>
            {drawn(birth?.menu) ? birth?.menu : null}
            {birth?.onOpen === undefined ? null : <RowOpens />}
          </>
        }
        lead={
          <span className="relative flex size-8 items-center justify-center">
            <ComingMateFace coming={mate.coming} size={40} />
          </span>
        }
        line={<span className={cn(stopped && "text-status-attention-text")}>{line}</span>}
        onPress={birth?.onOpen}
        title={mate.mate.name}
      />
    </div>
  );
}

/**
 * A place whose line is not read, or whose project the grant withholds: its row, which opens it,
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
  const failed = firstDeployTone(firstDeploy) === "failed";
  return (
    <div data-zerops-environment-id={environment.id}>
      <PageRow
        end={notice === null ? <RowOpens /> : undefined}
        lead={
          <RowSeat>
            <Dot hollow />
          </RowSeat>
        }
        line={
          notice ??
          (firstWord === undefined ? undefined : (
            <span className={cn(failed && "text-status-failed-text")}>{firstWord}</span>
          ))
        }
        render={
          notice === null ? (
            <Link params={{ groupId, projectId: environment.id }} to="/group/$groupId/$projectId" />
          ) : undefined
        }
        title={
          notice === null
            ? environmentTitle(environment.tier, environment.name)
            : environmentTitle(environment.tier, environment.tier)
        }
      />
    </div>
  );
}
