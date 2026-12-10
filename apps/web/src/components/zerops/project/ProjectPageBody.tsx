/**
 * A project's own page, in the place page's frame: the project's overview. A header (its state
 * beside its name where not calm, the Board's door with what waits there), then going live or its
 * places, its Mates (the automated ones among them, and the doors that add either) and the one
 * card of what is set up once: who has access, merging, spend, code.
 * The work itself (what waits on the person, changes, the next release) is the Board's. It reads
 * the group the overview's flow reads and draws through the same slots and system components its
 * card does, so a place and a Mate say the same on both; nothing on it is said twice.
 */
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { ZeropsMateVerb } from "../ZeropsMateCard";
import { GlobeIcon } from "lucide-react";
import { Fragment, useRef, useState, type ReactElement, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Card } from "~/components/ui/card";
import { cn } from "~/lib/utils";

import type { CanonicalEnvironmentRow as EnvironmentRow } from "@t3tools/client-runtime/zerops";
import type { EnvironmentSlotRow, FirstDeploy } from "@t3tools/client-runtime/zerops";
import { firstDeployLine, firstDeployTone } from "@t3tools/client-runtime/zerops";
import { environmentDoorLabel } from "~/zerops/putLive.logic";
import { usePlaceLines } from "../system/usePlaceLines";
import { comingKeyOf } from "~/zerops/projectsInventory";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

import { PageHeader } from "../../ui/page-header";
import { Button, InlineButton } from "../../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../../ui/dialog";
import { Skeleton } from "../../ui/skeleton";
import { GitDeliveryStatus } from "../GitDeliveryStatus";
import {
  ENVIRONMENT_NOT_ADDED,
  firstAddress,
  PRODUCTION_OUTSIDE_MATE,
} from "@t3tools/client-runtime/zerops";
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
import { AddMateCard, ComingMateCard, MateCards } from "../system/MateCard";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { placeVaultOf } from "../vault/placeVault.logic";
import { PlaceDoors, ProjectSitesDoor } from "../place/PlaceDoors";
import { placeSitesOf } from "../place/placeDoors.logic";
import {
  automatedMatesLine,
  BROUGHT_SHOWN,
  firstReleaseWaiting,
  linesProductionFirst,
  productionFirst,
} from "./projectPage.logic";
import { SetupCard } from "./SetupCard";
import { BoardDoor } from "../projectAutomation/BoardDoor";
import {
  ALREADY_LIVE_ELSEWHERE,
  ProductionOutside,
  OutsideProductionForm,
  type OutsideControl,
} from "./OutsideProduction";
import { DRAFT_MODE_HASH, MERGING_TITLE } from "../projectMerging/projectMerging.logic";
import { flowProjectIds } from "../projects/ProjectCards";
import { ProjectCreditLine } from "../projects/ProjectCreditLine";
import { RealName } from "~/components/ui/real-name";
import {
  HERO,
  HERO_ICON,
  HERO_TEXT,
  HERO_WHY,
  PAGE,
  PAGE_COLS,
  PAGE_GROUP,
  PAGE_MAIN,
  PAGE_SIDE,
  PAGE_WORDS,
} from "./pageLayout";
import { Text } from "~/components/ui/text";
import { Separator } from "~/components/ui/separator";
import { SectionHeader } from "~/components/ui/section";

/** What the page reads beyond the overview's group: the project's environments and its release. */
export interface ProjectPageFacts {
  /** What production's live release brought (`liveBrought`). */
  readonly brought: ReadonlyArray<string>;
  /** Its repositories, as a git place's delivery names them. */
  readonly repos: ZeropsProjectFlow["repos"];
  readonly environments: ReadonlyArray<EnvironmentRow>;
  readonly hasMatePreview: boolean;
  /** Its places: what exists, and a slot for each tier that does not (`environmentSlots`). */
  readonly slots: ReadonlyArray<EnvironmentSlotRow>;
  readonly release: ReleaseOffer;
  /** HQ or this account is setting up an environment of this application. */
  readonly addingBlocked?: boolean | undefined;
  /** *Add stage* or *Put it live*, pressed on a missing tier. */
  readonly onAdd: (tier: EnvironmentRow["tier"]) => void;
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
  readonly fixOf?: ((line: PlaceLineData) => PlaceFix | undefined) | undefined;
  /**
   * Saying its production is deployed outside Mate, changing its address or
   * taking it back (`useAppOutsideProduction`): who may, and the press. Absent outside an account.
   */
  readonly outside?: OutsideControl | undefined;
}

/** The one verb on a place that is not well: the person's Mate, asked with the problem written. */
export interface PlaceFix {
  readonly name: string;
  readonly onAsk: () => void;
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
 * The automated Mates' line under the Mates' heading: what they do, by name, then what the
 * organization's automated Mates spent this month against what they may (`spend`, `spendLine`;
 * `null` while unread), the press that adds another (`onAdd`, where the reader may), then for an
 * Owner or Admin the way to Settings › Automation (`settings`, the link it renders as), where what
 * they may spend, their model and its key are set. With none yet, the line is the press that adds
 * the first, saying what one does.
 */
export function AutomatedMatesLine({
  names,
  spend,
  onAdd,
  settings,
}: {
  readonly names: ReadonlyArray<string>;
  readonly spend: string | null;
  readonly onAdd?: (() => void) | undefined;
  readonly settings?: ReactElement | undefined;
}) {
  if (names.length === 0)
    return (
      <span data-zerops-surface="project-automated-line">
        <InlineButton data-zerops-surface="add-automated-mate" onClick={onAdd}>
          {ADD_AUTOMATED_MATE}
        </InlineButton>{" "}
        {AUTOMATED_MATE_GIVES}
      </span>
    );
  return (
    <span data-zerops-surface="project-automated-line">
      {automatedMatesLine(names)}
      {/* Each dot goes with what follows it: a wrapped line never ends on one. */}
      {spend === null ? null : (
        <>
          {" "}
          <span className="whitespace-nowrap tabular-nums">· {spend}</span>
        </>
      )}
      {onAdd === undefined ? null : (
        <>
          {" "}
          <span className="whitespace-nowrap">
            ·{" "}
            <InlineButton data-zerops-surface="add-automated-mate" onClick={onAdd}>
              Add another
            </InlineButton>
          </span>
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

const ADD_AUTOMATED_MATE = "Add an automated Mate";
/** What an automated Mate does, after the press that adds the first. */
const AUTOMATED_MATE_GIVES = "to take tasks from the Board by itself";

/** The side column's rows, and what their *Manage* opens: each a dialog over the page. */
export interface ProjectPageSetup {
  /** Code, Who has access, Merging and Spend, in that order; each given its *Manage*. */
  readonly rows: (open: { readonly access: () => void; readonly merging: () => void }) => ReactNode;
  /** Who has access where: opened from People, or by a place's link to its column. */
  readonly access: ReactNode;
  /**
   * Its Board's Needs you count, shown at the header's
   * *Board* says; `undefined` until the Board is read.
   */
  readonly boardWaiting: number | undefined;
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
  /** Its automated Mates, where it has some or the reader may add one. */
  readonly automated?: ProjectPageAutomated | undefined;
  readonly facts: ProjectPageFacts;
  readonly setup: ProjectPageSetup;
}

export function ProjectPageBody<T>({
  entry,
  props,
  addMateWhy,
  addMateHidden = false,
  onAddMate,
  automated,
  facts,
  setup,
}: ProjectPageBodyProps<T>) {
  const { group, flow } = entry;
  const firstRelease = firstReleaseWaiting(flow);
  const placeFacts = props.cardPlaces?.(entry);
  const lines = linesProductionFirst(usePlaceLines(flow, placeFacts));
  const hash = useRouterState({ select: (state) => state.location.hash });
  const [open, setOpen] = useState(() => ({ access: hash.startsWith("access-"), merging: false }));
  const modeLinked = hash === DRAFT_MODE_HASH;
  const navigate = useNavigate();
  return (
    <div className={PAGE} data-zerops-surface="project-page">
      <PageHeader
        actions={
          // *Add a Mate* is the Mates grid's last card: one door on the page.
          <>
            <BoardDoor count={setup.boardWaiting} groupId={group.groupId} place="page" />
            {/* Every address of the project, by where it runs: an address is reached through a
                Sites door, the project's own here. */}
            <ProjectSitesDoor groupId={group.groupId} name={group.name} />
            {props.renderGroupMenu(entry, { page: true })}
          </>
        }
        placeholder={entry.placeholder}
        tag={
          // Its state where it is not calm; a live project's places say theirs.
          flow.production.kind === "absent" ? (
            <ProjectState>
              {firstRelease === undefined
                ? "Not live yet"
                : nextReleaseTitle(firstRelease.count, firstRelease.atLeast)}
            </ProjectState>
          ) : flow.production.kind === "outside" ? (
            <ProjectState>{PRODUCTION_OUTSIDE_MATE}</ProjectState>
          ) : undefined
        }
        title={group.name}
      />
      <div className={PAGE_COLS}>
        <div className={PAGE_MAIN}>
          {facts.readFailures}
          {facts.accessAsks}
          <ProjectCreditLine projectIds={flowProjectIds(entry.flow)} />
          <ProjectPlaces entry={entry} facts={facts} lines={lines} props={props} />
          <ProjectMates
            addMateHidden={addMateHidden}
            addMateWhy={addMateWhy}
            automated={automated}
            entry={entry}
            onAddMate={onAddMate}
            props={props}
          />
        </div>
        <div className={PAGE_SIDE}>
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
        </div>
      </div>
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
        focusAt={modeLinked ? DRAFT_MODE_HASH : undefined}
        label={MERGING_TITLE}
        onClose={() => {
          setOpen((now) => ({ ...now, merging: false }));
          if (modeLinked) void navigate({ hash: "", replace: true, hashScrollIntoView: false });
        }}
        open={open.merging || modeLinked}
      >
        {setup.merging}
      </SetupDialog>
    </div>
  );
}

/**
 * One card per place, production first: its line (which opens it) ending in its Sites and its
 * Vault, and on a place that is not well the person's Mate to ask; on production what its live release brought, then what goes to it
 * next — the page's one *Review release*, ready, on its way or refused, whoever started it — or,
 * where nothing goes next, its own note and a Put it live run. A project not live yet has Going
 * live in their place (`GoingLive`), a missing stage its optional row; a half-made place offers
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
  const productionLine = lines.find(({ kind }) => kind === "production");
  const slots = facts.hasMatePreview
    ? facts.slots.filter((slot) => slot.kind !== "slot" || slot.tier !== "stage")
    : facts.slots;
  const lineOf = (projectId: string) => lines.find((line) => line.projectId === projectId);
  const nextInput = {
    release: facts.release,
    ready: cardReady(entry.flow),
    onStage: props.cardPlaces?.(entry).releaseOnStage,
  };
  const view = nextReleaseView(nextInput);
  // A release ready to go is offered only where the page's door offers it: a Put it live run
  // releases the production it makes. One on its way, or refused, is said from the flow, whoever
  // started it.
  const next =
    view.kind === "none" ||
    (view.kind === "ready" &&
      props.renderReleaseVerb !== undefined &&
      !drawn(props.renderReleaseVerb(entry)))
      ? null
      : nextInput;
  /** Production's own lines below its place line: what it brought, then what goes next. */
  const productionTail = (line: PlaceLineData | undefined, note: string | undefined) => (
    <>
      {line === undefined || line.trouble ? null : (
        <Brought brought={facts.brought} version={liveVersion(entry)} />
      )}
      {next === null ? (
        <>
          {note === undefined ? null : <p className={PAGE_WORDS}>{note}</p>}
          {props.renderProductionRun?.(entry)}
        </>
      ) : view.kind === "ready" ? (
        // The release is work: the Board asks it. Production keeps the fact, quietly.
        <p className={PAGE_WORDS} data-zerops-release-waits="">
          {view.title} ·{" "}
          <InlineButton render={<Link params={{ groupId }} to="/group/$groupId/board" />}>
            Review on the Board
          </InlineButton>
        </p>
      ) : (
        <NextRelease {...next} failureSaid={line?.trouble === true} />
      )}
    </>
  );
  const fixVerb = (line: PlaceLineData) => {
    const fix = line.trouble ? facts.fixOf?.(line) : undefined;
    return fix === undefined ? undefined : (
      <Button onClick={fix.onAsk} size="sm" variant="secondary">
        Ask {fix.name} to fix it
      </Button>
    );
  };
  /** A place line's end: its fix where it is not well, then its doors, Sites and Vault. */
  const placeEnd = (line: PlaceLineData) => {
    const fix = fixVerb(line);
    const open = props.openPlaceVault;
    const vault = open === undefined ? undefined : placeVaultOf(line);
    const sites = placeSitesOf(line, groupId);
    if (vault === undefined && sites === undefined) return fix;
    return (
      <span className="flex items-center gap-2">
        {fix}
        <PlaceDoors
          look={fix === undefined ? "line" : "beside-verb"}
          name={placeLabel(line)}
          sites={sites}
          vault={
            vault === undefined || open === undefined ? undefined : { onOpen: () => open(vault) }
          }
        />
      </span>
    );
  };
  // Not live yet: production's empty slot is the Going live card, an empty stage slot its
  // optional row; every other place keeps its own card under Places.
  const productionSlot = facts.declared
    ? facts.slots.find((slot) => slot.kind === "slot" && slot.tier === "production")
    : undefined;
  const stageSlot =
    productionSlot === undefined
      ? undefined
      : slots.find((slot) => slot.kind === "slot" && slot.tier === "stage");
  const placeSlots = productionFirst(slots).filter(
    (slot) => slot !== productionSlot && slot !== stageSlot,
  );
  const placeCard = (slot: EnvironmentSlotRow) => {
    if (slot.kind === "slot")
      return (
        <PlaceCard data-zerops-place={slot.tier} key={slot.tier}>
          <PlaceLine
            density="row"
            line={{
              projectId: undefined,
              kind: slot.tier,
              name: slot.name,
              dot: "none",
              words: [slot.tier === "stage" ? STAGE_IS_FOR : slot.line],
              trouble: false,
              addresses: [],
            }}
            trailing={
              slot.add ? (
                <Button
                  disabled={facts.addingBlocked}
                  onClick={() => {
                    facts.onAdd(slot.tier);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {environmentDoorLabel(slot.tier, slot.name)}
                </Button>
              ) : undefined
            }
          />
          {slot.tier === "production" ? props.renderProductionRun?.(entry) : null}
        </PlaceCard>
      );
    if (slot.kind === "devstage" || slot.kind === "creating" || slot.kind === "half-made") {
      const tier = slot.kind === "devstage" ? "stage" : slot.tier;
      return (
        <PlaceCard data-zerops-place={tier} key={slot.id}>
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
          {/* A Put it live run stands under the production it is making, its failure and
              its one fixing verb included. */}
          {tier === "production" ? props.renderProductionRun?.(entry) : null}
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
    const line = lineOf(projectId);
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
            // A line whose Sites door is drawn prints no address: the door opens every one of them.
            sites={placeSitesOf(line, groupId) !== undefined}
            trailing={placeEnd(line)}
          />
        )}
        {notice !== null ? null : environment.tier === "production" ? (
          productionTail(line, slot.note?.text)
        ) : slot.note === undefined ? null : (
          <p className={PAGE_WORDS}>{slot.note.text}</p>
        )}
      </PlaceCard>
    );
  };
  return (
    <>
      {productionSlot?.kind === "slot" ? (
        <GoingLive
          addingBlocked={facts.addingBlocked}
          name={entry.group.name}
          onAdd={facts.onAdd}
          outside={facts.outside}
          production={productionSlot}
          run={props.renderProductionRun?.(entry)}
          stage={stageSlot?.kind === "slot" ? stageSlot : undefined}
          productionOutside={
            entry.flow.production.kind === "outside"
              ? {
                  address: entry.flow.production.addresses[0]?.url ?? null,
                  line: productionLine?.addressVersion?.line ?? [],
                  offeredAddress:
                    productionLine === undefined
                      ? undefined
                      : firstAddress(productionLine.addresses, { kind: "application" }),
                }
              : undefined
          }
        />
      ) : null}
      {facts.declared && placeSlots.length === 0 ? null : (
        <section
          aria-labelledby="pp-places"
          className={PAGE_GROUP}
          data-zerops-surface="project-places"
        >
          <SectionHeader id="pp-places" title="Places" />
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
                      sites={placeSitesOf(line, groupId) !== undefined}
                      trailing={placeEnd(line)}
                    />
                    {line.kind === "production" ? productionTail(line, undefined) : null}
                  </PlaceCard>
                ))
              )
            ) : (
              placeSlots.map(placeCard)
            )}
          </Card>
        </section>
      )}
    </>
  );
}

/**
 * A project with no production here: what putting it live gives, and its one verb;
 * a Put it live run stands in the card while it goes. Once somebody said its production is
 * deployed outside Mate (`productionOutside`), the same card is production's quiet row (`ProductionOutside`).
 * Whoever may say so does from the section's own action, as a side row's *Manage*: *Already live
 * elsewhere*, then *Change*. Under either, quiet and optional, a stage to try a change on first.
 */
function GoingLive({
  addingBlocked,
  name,
  production,
  stage,
  run,
  onAdd,
  outside,
  productionOutside,
}: {
  readonly addingBlocked: ProjectPageFacts["addingBlocked"];
  readonly name: string;
  readonly production: Extract<EnvironmentSlotRow, { kind: "slot" }>;
  readonly stage: Extract<EnvironmentSlotRow, { kind: "slot" }> | undefined;
  readonly run: ReactNode;
  readonly onAdd: ProjectPageFacts["onAdd"];
  readonly outside: OutsideControl | undefined;
  readonly productionOutside:
    | {
        readonly address: string | null;
        readonly line: ReadonlyArray<string>;
        readonly offeredAddress: AppAddress | undefined;
      }
    | undefined;
}) {
  return (
    <section
      aria-labelledby="pp-golive"
      className={PAGE_GROUP}
      data-zerops-surface="project-going-live"
    >
      <SectionHeader
        action={
          outside?.editable === true ? (
            <OutsideProductionForm
              control={outside}
              current={productionOutside ?? null}
              name={name}
            >
              {productionOutside === undefined ? ALREADY_LIVE_ELSEWHERE : "Change"}
            </OutsideProductionForm>
          ) : undefined
        }
        id="pp-golive"
        title={productionOutside === undefined ? "Going live" : "Production"}
      />
      <Card className="overflow-hidden" data-zerops-place="production">
        {productionOutside === undefined ? (
          <div className={HERO}>
            <span aria-hidden="true" className={cn(HERO_ICON, "bg-primary/14 text-primary")}>
              <GlobeIcon className="size-5" />
            </span>
            <div className={HERO_TEXT}>
              <p className={HERO_WHY}>
                Putting it live gives {name} a production of its own: its own address, and every
                release after it.
                {production.line === ENVIRONMENT_NOT_ADDED ? null : ` ${production.line}.`}
                {production.unlock === undefined ? null : ` ${production.unlock}`}
              </p>
            </div>
            {production.add ? (
              <Button
                className="max-sm:col-start-2 max-sm:justify-self-start"
                disabled={addingBlocked}
                onClick={() => {
                  onAdd("production");
                }}
              >
                {environmentDoorLabel("production", production.name)}
              </Button>
            ) : null}
          </div>
        ) : (
          <ProductionOutside
            address={productionOutside.offeredAddress}
            line={productionOutside.line}
          />
        )}
        {/* What is under way (a first deploy); nothing under way draws no strip. */}
        {drawn(run) ? <div className="px-5 pb-4 empty:hidden max-sm:px-4">{run}</div> : null}
        {stage === undefined ? null : (
          // A stage, optional, under it.
          <>
            <Separator />
            <Text
              className="flex min-w-0 items-center justify-between gap-4 px-5 py-3 max-sm:px-4"
              data-zerops-place="stage"
              render={<div />}
              variant="remark"
            >
              <span>
                <strong className="font-medium text-foreground">{stage.name}</strong> · optional ·{" "}
                {STAGE_IS_FOR.toLocaleLowerCase()}
              </span>
              {stage.add ? (
                <Button
                  disabled={addingBlocked}
                  onClick={() => {
                    onAdd("stage");
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {environmentDoorLabel("stage", stage.name)}
                </Button>
              ) : null}
            </Text>
          </>
        )}
      </Card>
    </section>
  );
}

/** A place's line held while none is read: its room, and nothing that will be taken back. */
function PlaceHeld() {
  return (
    <div aria-hidden="true" className="flex min-h-8 items-center gap-2">
      <Skeleton className="h-4 w-48" />
    </div>
  );
}

/** What a stage is for, where the project has none yet. */
const STAGE_IS_FOR = "A place to try a change before production";

/** What production runs, as its version names it. */
function liveVersion<T>(entry: ProjectsFlowGroup<T>): string | undefined {
  const { production } = entry.flow;
  return "stop" in production ? production.stop.version?.label : undefined;
}

/**
 * "v0.1.3 brought: … · … · + 3" — what production's live release brought, on one wrapped line; "+ N"
 * names the rest.
 */
function Brought({
  brought,
  version,
}: {
  readonly brought: ReadonlyArray<string>;
  readonly version: string | undefined;
}) {
  const [all, setAll] = useState(false);
  if (brought.length === 0 || version === undefined) return null;
  const shown = all ? brought : brought.slice(0, BROUGHT_SHOWN);
  const more = brought.length - shown.length;
  return (
    <Text render={<p />} variant="remark" data-zerops-surface="project-brought">
      <RealName>{version}</RealName> brought: {shown.join(" · ")}
      {more > 0 ? (
        <>
          {" · "}
          <InlineButton
            onClick={() => {
              setAll(true);
            }}
          >
            + {more}
          </InlineButton>
        </>
      ) : null}
    </Text>
  );
}

/**
 * Every Mate of the project as a card in a grid, drawn as the Team page draws people (`MateCard`),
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
  automated,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  /** Why the project takes no Mate now, known before the press. */
  readonly addMateWhy: string | null;
  readonly addMateHidden: boolean;
  readonly onAddMate: () => void;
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
          parts: mate.mate.parts ?? [],
          spent: automated?.spentOf(mate.mate.projectId),
        })}
      </Fragment>
    );
  return (
    <section aria-labelledby="pp-mates" className={PAGE_GROUP} data-zerops-step="mates">
      <SectionHeader
        count={mates.length > 1 ? mates.length : undefined}
        id="pp-mates"
        line={automated?.line}
        title="Mates"
      />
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
          <AddMateCard
            alone={mates.length === 0}
            line={mates.length === 0 ? NO_MATES_YET : ADD_MATE_GIVES}
            onAdd={onAddMate}
            why={addMateWhy}
          />
        )}
      </MateCards>
    </section>
  );
}

/** What the add card says of a Mate, under its words. */
const ADD_MATE_GIVES = "Its own workspace and preview";
const NO_MATES_YET = "No Mates yet. Add one to start work here.";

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
  focusAt,
  open,
  onClose,
  wide = false,
  flush = false,
  children,
}: {
  readonly label: string;
  readonly focusAt?: string | undefined;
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
      <DialogPopup
        className={wide ? "max-w-3xl" : "max-w-lg"}
        initialFocus={
          focusAt === undefined
            ? body
            : () => body.current?.querySelector<HTMLElement>(`#${focusAt}`) ?? body.current
        }
      >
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
function ProjectState({ children }: { readonly children: ReactNode }) {
  return (
    <Text className="whitespace-nowrap" variant="description" data-zerops-project-state="">
      <Badge dot hollow tone="neutral">
        {children}
      </Badge>
    </Text>
  );
}

/**
 * A place's card: its line, then what its release brought, then what goes to it next, 4 px under
 * the place before it. A phone gives its address the card's width, and a finger its line's height.
 */
function PlaceCard({
  children,
  ...data
}: { readonly children: ReactNode } & {
  readonly [key: `${"data" | "aria"}-${string}`]: string | undefined;
}) {
  return (
    <div {...data} className="group/place [[data-zerops-place]+&]:border-t">
      <div className="grid gap-1.5 px-4 py-3 max-sm:px-3 pointer-coarse:[&_[data-zerops-place-line=row]]:min-h-10">
        {children}
      </div>
    </div>
  );
}

/** "2 changes ready for production", "At least 3 changes ready for production". */
function nextReleaseTitle(count: number | undefined, atLeast = false): string {
  if (count === undefined) return "Changes ready for production";
  const changes = `${String(count)} ${count === 1 ? "change" : "changes"}`;
  return `${atLeast ? `At least ${changes}` : changes} ready for production`;
}

/**
 * A place whose line is not read, or whose project the grant withholds: its title, which opens it,
 * and what is said in place of its content.
 */
function StopLine({
  environment,
  firstDeploy,
  groupId,
  notice,
}: {
  readonly environment: EnvironmentRow;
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
        <Text truncate variant={firstDeployTone(firstDeploy) === "failed" ? "error" : "note"}>
          {firstWord}
        </Text>
      ) : null}
      {notice === null ? null : (
        <>
          <Text className="shrink-0" variant="heading">
            {environmentTitle(environment.tier, environment.tier)}
          </Text>
          <Text truncate variant="note">
            {notice}
          </Text>
        </>
      )}
    </span>
  );
}
