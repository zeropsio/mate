/**
 * A project's own page, in the place page's frame: the project's overview, a signpost. Its
 * production and stage, its Mates (each card opens its detail; one *Add a Mate* for either
 * kind) and the one card of what is set up once: who has access, merging, spend, code; last, the
 * project's quiet verbs (rename, delete).
 * The work itself (what waits on the person, changes, the next release) is the Board's. It reads
 * the group the overview's flow reads and draws through the same slots and system components its
 * card does, so a place and a Mate say the same on both; nothing on it is said twice.
 */
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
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
import { PRODUCTION_SLOT_WORDS, productionRowsOf } from "~/zerops/putLive.logic";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../../ui/dialog";
import { Skeleton } from "../../ui/skeleton";
import { GitDeliveryStatus } from "../GitDeliveryStatus";
import {
  PRODUCTION_OUTSIDE_MATE,
  STAGE_SETTING_UP,
  type ProductionOffer,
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
import { OverviewAddMateCard, ComingMateCard, MateCards } from "../system/MateCard";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { placeVaultOf } from "../vault/placeVault.logic";
import type {
  NextReleaseLinks,
  NextReleaseStanding,
} from "@t3tools/client-runtime/data/projections/work";
import type { ReleaseSheetChangeRow } from "~/zerops/useReleaseSheet";
import {
  LiveLabel,
  NextReleaseCarries,
  NextReleaseLabel,
  NextReleaseStandingWords,
  NextReleaseTiles,
} from "../place/NextReleaseLinks";
import { PlaceDoors } from "../place/PlaceDoors";
import { placeLineView } from "../system/PlaceLine.logic";
import { LINK_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { placeSitesOf } from "../place/placeDoors.logic";
import {
  automatedMatesLine,
  BROUGHT_SHOWN,
  linesProductionFirst,
  productionFirst,
  missingStageRow,
} from "./projectPage.logic";
import { SetupCard } from "./SetupCard";
import { OutsideProductionForm, type OutsideControl } from "./OutsideProduction";
import { useOpenLiveElsewhere } from "~/zerops/placeSheet";
import { useOpenNextRelease, useProductionSlot } from "~/zerops/putLive";
import { ProductionRow } from "../ProductionRow";
import { DRAFT_MODE_HASH, MERGING_TITLE } from "../projectMerging/projectMerging.logic";
import { flowProjectIds } from "../projects/ProjectCards";
import { ProjectCreditLine } from "../projects/ProjectCreditLine";
import { RealName } from "~/components/ui/real-name";
import { PAGE, PAGE_COLS, PAGE_GROUP, PAGE_MAIN, PAGE_SIDE, PAGE_WORDS } from "./pageLayout";
import { Text } from "~/components/ui/text";
import { SectionHeader } from "~/components/ui/section";

/** What the page reads beyond the overview's group: the project's environments and its release. */
export interface ProjectPageFacts {
  /** What production's live release brought (`liveBrought`). */
  readonly brought: ReadonlyArray<string>;
  /** What the next release carries, each change once, as its sheet lists it (`releaseOfferRows`). */
  readonly carries: ReadonlyArray<ReleaseSheetChangeRow>;
  /** Its repositories, as a git place's delivery names them. */
  readonly repos: ZeropsProjectFlow["repos"];
  readonly environments: ReadonlyArray<EnvironmentRow>;
  /**
   * Its next release (`nextReleaseLinksOf`): what its Stage row holds, and in a project with no
   * Stage its Mates' main's previews, in the stage's place.
   */
  readonly nextRelease: NextReleaseLinks;
  /** Its places: what exists, and a slot for each tier that does not (`environmentSlots`). */
  readonly slots: ReadonlyArray<EnvironmentSlotRow>;
  readonly release: ReleaseOffer;
  /** HQ or this account is setting up an environment of this application. */
  readonly addingBlocked?: boolean | undefined;
  /** A stage is being added, from its press on until HQ holds it: its row says so in place of Add. */
  readonly addingStage?: boolean | undefined;
  /** *Add stage*, pressed on a missing stage. */
  readonly onAddStage: () => void;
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
  readonly fixOf?: ((line: PlaceLineData) => PlaceFix | undefined) | undefined;
  /**
   * Changing the address of a production said to be deployed outside Mate, or taking it back
   * (`useAppOutsideProduction`): who may, and the press. Absent outside an account.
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
  settings,
}: {
  readonly names: ReadonlyArray<string>;
  readonly spend: string | null;
  readonly settings?: ReactElement | undefined;
}) {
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
   * no Mate, where deleting it is what is left to do and stands in view (Karel 12-12).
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
  const modeLinked = hash === DRAFT_MODE_HASH;
  const navigate = useNavigate();
  return (
    <div className={PAGE} data-zerops-surface="project-page">
      <div className={PAGE_COLS}>
        <div className={PAGE_MAIN}>
          {facts.readFailures}
          {facts.accessAsks}
          <ProjectCreditLine projectIds={flowProjectIds(entry.flow)} />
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
 * One card, Production and stage, the same for a project not live yet and a live one, so the page
 * keeps its shape from the first press to live: one row per place, production first, its line
 * (which opens it) ending in its Sites and its Vault, and on a place that is not well the person's
 * Mate to ask; on production what its live release brought, then what goes to it next — the page's
 * one *Review release*, ready, on its way or refused, whoever started it. Production not live yet,
 * or under a Put it live, is its one row with its one slot (`ProductionRow`); said to run outside
 * Mate, its quiet line with *Change* in that slot. A missing stage is its optional row; a half-made
 * place offers *Finish setup*. Until HQ has told which environments exist, the places are the
 * group's own lines, their room held while none is read, so Mates and Changes never move down.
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
  const openLiveElsewhere = useOpenLiveElsewhere();
  const { slots } = facts;
  const lineOf = (id: string) => lines.find((line) => line.projectId === id);
  const openNextRelease = useOpenNextRelease(groupId);
  /**
   * Beside the next release's label, what it holds: against Live, how many merged since; before
   * the first release, the changes that go out (`NextReleaseCarries`).
   */
  const nextReleaseHolds = (standing: NextReleaseStanding | undefined) =>
    standing?.kind === "first" ? (
      <NextReleaseCarries rows={facts.carries} />
    ) : (
      <NextReleaseStandingWords counted inLine standing={standing} />
    );
  /**
   * What a calm place holds, in the words every link uses: Production, Live and its version, the
   * door to that release's sheet; the Stage that follows main, the next release, the door to its
   * sheet, and what it holds against Live.
   */
  const placeSays = (line: PlaceLineData, projectId: string | undefined) => {
    if (line.dot !== "running" || projectId === undefined) return undefined;
    const { standing, where } = facts.nextRelease;
    if (line.kind === "production") {
      // When it went live, as the line's own version words say it.
      const [, , moment] = placeLineView(line).addressLine;
      return standing === undefined || standing.kind === "first" ? undefined : (
        <LiveLabel
          groupId={groupId}
          since={moment === undefined ? undefined : LINK_WORDS.since(moment)}
          tag={standing.live}
        />
      );
    }
    return where.kind !== "stage" || where.projectId !== projectId ? undefined : (
      <>
        <NextReleaseLabel groupId={groupId} inLine />
        {nextReleaseHolds(standing)}
      </>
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
  /** Production's own lines below its place line: what it brought, then what goes next. */
  const productionTail = (line: PlaceLineData | undefined, note: string | undefined) => (
    <>
      {line === undefined || line.trouble ? null : (
        <Brought brought={facts.brought} version={liveVersion(entry)} />
      )}
      {progressOnLine(line) ? null : next === null ? (
        note === undefined ? null : (
          <p className={PAGE_WORDS}>{note}</p>
        )
      ) : view.kind === "ready" ? null : (
        // What is ready is the next release's to say, on its own row, its sheet one press away.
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
  /**
   * A place line's end: its fix where it is not well, or the release on its way's progress, then
   * its doors, Sites and Vault.
   */
  const placeEnd = (line: PlaceLineData) => {
    const fix = fixVerb(line) ?? progressVerb(line);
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
  const productionLine = lines.find(({ kind }) => kind === "production");
  /**
   * Production's row while it is not live here, or a Put it live runs (`ProductionRow`); beside a
   * production outside Mate, that production's own line (`productionRowsOf`), Put it live at its
   * end where HQ allows it.
   */
  const productionRow = (key: string, beside: boolean) => {
    const outside = entry.flow.production.kind === "outside";
    const rows = productionRowsOf(productionSlot.slot, outside);
    const offerAtLine = outside && productionSlot.slot.kind === "offer";
    return (
      <PlaceCard data-zerops-place="production" key={key}>
        {entry.flow.production.kind === "outside" && (rows.own || offerAtLine) ? (
          <PlaceLine
            density="row"
            line={productionLine ?? OUTSIDE_LINE}
            trailing={
              facts.outside?.editable === true || productionSlot.slot.kind === "offer" ? (
                <span className="flex items-center gap-x-4">
                  {facts.outside?.editable === true ? (
                    <OutsideProductionForm
                      control={facts.outside}
                      current={{ address: entry.flow.production.addresses[0]?.url ?? null }}
                      name={entry.group.name}
                    />
                  ) : null}
                  {/* HQ allows Put it live beside it: the production it makes takes this one's place. */}
                  {productionSlot.slot.kind === "offer" ? (
                    <Button onClick={productionSlot.onOpen} size="sm" variant="primary">
                      {PRODUCTION_SLOT_WORDS.putLive}
                    </Button>
                  ) : null}
                </span>
              ) : undefined
            }
          />
        ) : null}
        {rows.slot && !offerAtLine ? (
          <ProductionRow
            beside={beside || rows.own}
            density="page"
            onElsewhere={
              facts.outside?.editable === true ? () => openLiveElsewhere(groupId) : undefined
            }
            slot={productionSlot}
          />
        ) : null}
      </PlaceCard>
    );
  };
  const placeCard = (slot: EnvironmentSlotRow) => {
    const tier = slot.kind === "devstage" ? "stage" : slot.tier;
    if (tier !== "production") return ownPlaceCard(slot);
    // A Put it live under way or at its review is production's one row, whatever stands; one that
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
      const row = missingStageRow({
        name: slot.name,
        adding: facts.addingStage === true,
        nextRelease: facts.nextRelease,
        settingUp: STAGE_SETTING_UP,
        isFor: STAGE_IS_FOR,
      });
      const runs = row.mates.length > 0;
      return (
        <PlaceCard data-zerops-place={runs ? "next" : "stage"} key="stage">
          <PlaceLine
            density="row"
            line={row.line}
            onName={runs ? (from) => openNextRelease(from) : undefined}
            says={runs ? nextReleaseHolds(facts.nextRelease.standing) : undefined}
            trailing={
              runs || (slot.add && row.add) ? (
                <span className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                  {runs ? fixVerb(row.line) : null}
                  {runs ? <NextReleaseTiles links={facts.nextRelease} /> : null}
                  {slot.add && row.add ? (
                    <Button
                      disabled={facts.addingBlocked}
                      onClick={facts.onAddStage}
                      size="sm"
                      variant="secondary"
                    >
                      Add {slot.name.toLocaleLowerCase()}
                    </Button>
                  ) : null}
                </span>
              ) : undefined
            }
          />
        </PlaceCard>
      );
    }
    if (slot.kind === "devstage" || slot.kind === "creating" || slot.kind === "half-made") {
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
    const held = lineOf(environment.id);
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
    <section
      aria-labelledby="pp-places"
      className={PAGE_GROUP}
      data-zerops-surface="project-places"
    >
      <SectionHeader id="pp-places" title="Production and stage" />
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
                  sites={placeSitesOf(line, groupId) !== undefined}
                  trailing={placeEnd(line)}
                />
                {line.kind === "production" ? productionTail(line, undefined) : null}
              </PlaceCard>
            ))
          )
        ) : (
          productionFirst(slots).map(placeCard)
        )}
      </Card>
    </section>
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
          <OverviewAddMateCard
            alone={mates.length === 0}
            line={mates.length === 0 ? NO_MATES_YET : ADD_MATE_GIVES}
            onAdd={onAddMate}
            onAddAutomated={onAddAutomated}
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
