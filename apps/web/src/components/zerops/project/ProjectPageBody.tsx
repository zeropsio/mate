import { ChevronRightIcon, GlobeIcon, PlusIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import {
  ENVIRONMENT_NOT_ADDED,
  type CanonicalEnvironmentRow as EnvironmentRow,
  type EnvironmentSlotRow,
  type FirstDeploy,
} from "@t3tools/client-runtime/zerops";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import { environmentDoorLabel } from "~/zerops/putLive.logic";
import { environmentTitle } from "../place/place.logic";
import { ZeropsStopDetailPage } from "../PlacePage";
import { StopLine } from "../ZeropsGroupDetail";
import { ZeropsMateVerb } from "../ZeropsMateCard";
import {
  ALREADY_LIVE_ELSEWHERE,
  OutsideProductionForm,
  ProductionOutside,
  type OutsideControl,
} from "./OutsideProduction";
import { ComingMateFace, drawn, matesOf, type FlowMateEntry } from "../projects/flowSteps";
import type { PlaceLine as PlaceLineData } from "../projects/projectCard.logic";
import { comingMateLine } from "../projects/projectsView.logic";
import type {
  ComingBirthRow,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "../projects/ZeropsProjectsFlow";
import { PlaceLine } from "../system";
import { placeLineAddress, settingsPlaceMoment } from "../system/PlaceLine.logic";
import { ComingMateCard } from "../system/MateCard";
import { usePlaceLines } from "../system/usePlaceLines";
import { placeVaults } from "../vault/placeVault.logic";
import { HERO, HERO_ICON, HERO_TEXT, HERO_TITLE, HERO_WHY, PAGE_GROUP } from "./pageLayout";
import { MateRosterLink } from "./MateConfigurationRow";
import { MateSettings } from "./MateSettings";
import { linesProductionFirst, productionFirst } from "./projectPage.logic";
import { ProjectSettingsFrame } from "./ProjectSettingsFrame";
import { ProjectVaults } from "./ProjectVaults";
import {
  mateSettingsActions,
  type ProjectSettingsSection,
  type SettingsAttention,
} from "./projectSettings.logic";
import type { SettingsPlace } from "./projectSettingsReads";
import type { AgentSettingsTarget } from "../../settings/agentSettingsLocation";

export interface ProjectPageFacts {
  readonly environments: ReadonlyArray<EnvironmentRow>;
  /** The place names declared by HQ, even where a Zerops project has another name. */
  readonly declarations: ZeropsProjectFlow["declarations"] | undefined;
  /** Its places: what exists, and a slot for each tier that does not (`environmentSlots`). */
  readonly slots: ReadonlyArray<EnvironmentSlotRow>;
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
  /**
   * Saying its production is deployed outside Mate, changing its address or
   * taking it back (`useAppOutsideProduction`): who may, and the press. Absent outside an account.
   */
  readonly outside?: OutsideControl | undefined;
}

interface ProjectPageBodyProps<T> {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly addMateWhy: string | null;
  readonly addMateHidden: boolean;
  readonly onAddMate: () => void;
  readonly facts: ProjectPageFacts;
  readonly section: ProjectSettingsSection | undefined;
  readonly place: string | undefined;
  readonly mate: string | undefined;
  readonly agentSettings?: AgentSettingsTarget | undefined;
  readonly attention: SettingsAttention;
  readonly placeReads: ReadonlyArray<SettingsPlace>;
  readonly setup: Readonly<
    Record<Exclude<ProjectSettingsSection, "vault" | "places" | "mates">, ReactNode>
  >;
}

export function ProjectPageBody<T>({
  entry,
  props,
  addMateWhy,
  addMateHidden,
  onAddMate,
  facts,
  section,
  place,
  mate,
  agentSettings,
  attention,
  setup,
  placeReads,
}: ProjectPageBodyProps<T>) {
  const { group } = entry;
  const { mateIsMine } = props;
  const roster = useMemo(
    () =>
      matesOf(entry).toSorted(
        (left, right) =>
          Number(mateIsMine(right.mate.projectId)) - Number(mateIsMine(left.mate.projectId)),
      ),
    [entry, mateIsMine],
  );
  const selectedMate = roster.find(({ mate: row }) => row.projectId === mate);
  const selectedPlace = facts.environments.find(({ id }) => id === place);
  const item =
    place === undefined
      ? selectedMate?.mate.name
      : selectedPlace === undefined
        ? "Place"
        : environmentTitle(
            selectedPlace.tier,
            facts.declarations?.find(({ id }) => id === selectedPlace.id)?.name ??
              selectedPlace.name,
          );
  const content = (activeSection: ProjectSettingsSection) => {
    switch (activeSection) {
      case "vault":
        return (
          <ProjectVaults
            mates={roster.flatMap((member) =>
              member.kind === "listed" ? [props.workspaceVault(member.item)] : [],
            )}
            open={props.openPlaceVault}
            places={placeVaults(entry.flow).flatMap((vault) => {
              if (entry.stops.get(vault.projectId)?.item === undefined) return [];
              const place = facts.declarations?.find(
                ({ target }) => target.kind === "zerops" && target.projectId === vault.projectId,
              );
              return [
                place === undefined
                  ? vault
                  : { ...vault, name: environmentTitle(place.tier, place.name) },
              ];
            })}
          />
        );
      case "places":
        return place === undefined ? (
          <ProjectPlaces entry={entry} facts={facts} props={props} placeReads={placeReads} />
        ) : (
          <ZeropsStopDetailPage
            environmentId={place}
            groupId={group.groupId}
            key={place}
            openVault={props.openPlaceVault}
          />
        );
      case "mates":
        return (
          <ProjectMates
            agentSettings={agentSettings}
            addMateHidden={addMateHidden}
            addMateWhy={addMateWhy}
            entry={entry}
            onAddMate={onAddMate}
            props={props}
            roster={roster}
            selected={selectedMate}
            waitingMates={attention.mateOperations}
          />
        );
      default:
        return setup[activeSection];
    }
  };
  return (
    <ProjectSettingsFrame
      agentSettings={selectedMate?.kind === "listed" ? agentSettings : undefined}
      attention={attention}
      groupId={group.groupId}
      item={item}
      mates={section === "mates" ? roster.map(({ mate: row }) => row) : undefined}
      name={group.name}
      section={section}
      selectedMate={selectedMate?.mate.projectId}
      summary={{ flow: entry.flow, mateCount: roster.length }}
    >
      {content}
    </ProjectSettingsFrame>
  );
}

function ProjectPlaces<T>({
  entry,
  props,
  facts,
  placeReads,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly facts: ProjectPageFacts;
  readonly placeReads: ReadonlyArray<SettingsPlace>;
}) {
  const groupId = entry.group.groupId;
  const { environments } = facts;
  const placeFacts = props.cardPlaces?.(entry);
  const lines = linesProductionFirst(usePlaceLines(entry.flow, placeFacts, settingsPlaceMoment));
  const productionLine = lines.find(({ kind }) => kind === "production");
  const { slots } = facts;
  const lineOf = (projectId: string) => lines.find((line) => line.projectId === projectId);
  // Not live yet: production's empty slot is the Going live card, an empty stage slot its
  // optional row; every other place goes in the places list.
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
  const placeItem = (slot: EnvironmentSlotRow) => {
    if (slot.kind === "slot")
      return (
        <PlaceItem
          key={slot.tier}
          run={slot.tier === "production" ? props.renderProductionRun?.(entry) : undefined}
          tier={slot.tier}
        >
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
        </PlaceItem>
      );
    if (slot.kind === "devstage" || slot.kind === "creating" || slot.kind === "half-made") {
      const tier = slot.kind === "devstage" ? "stage" : slot.tier;
      return (
        <PlaceItem
          key={slot.id}
          run={tier === "production" ? props.renderProductionRun?.(entry) : undefined}
          tier={tier}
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
            settings={{ attention: slot.kind === "half-made" && slot.finish }}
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
        </PlaceItem>
      );
    }
    const environment = environments.find((row) => row.id === slot.id);
    if (environment === undefined) return null;
    const name =
      facts.declarations?.find(({ id }) => id === environment.id)?.name ?? environment.name;
    const read = placeReads.find(({ id }) => id === environment.id);
    if (environment.target.kind === "git") {
      const line: PlaceLineData = lineOf(environment.id) ?? {
        projectId: undefined,
        kind: environment.tier,
        name: environment.name,
        dot: "unknown",
        words: environment.git === undefined ? [] : [environment.git.line],
        trouble: false,
        addresses: [],
      };
      return (
        <PlaceItem key={slot.id} tier={environment.tier}>
          <PlaceLine
            density="row"
            groupId={groupId}
            line={{ ...line, name }}
            settings={{ environmentId: environment.id, kind: "git", attention: read?.attention }}
          />
        </PlaceItem>
      );
    }
    const { projectId } = environment.target;
    const line = lineOf(environment.id) ?? lineOf(projectId);
    const notice = facts.withheldNotice?.(projectId) ?? null;
    return (
      <PlaceItem
        key={slot.id}
        run={
          notice === null && environment.tier === "production"
            ? props.renderProductionRun?.(entry)
            : undefined
        }
        tier={environment.tier}
      >
        {line === undefined || notice !== null ? (
          <StopLine
            environment={{ ...environment, name }}
            firstDeploy={facts.firstDeployOf?.(projectId)}
            groupId={groupId}
            notice={notice}
            projectId={projectId}
            settings={read}
          />
        ) : (
          // Opened by its environment, as a bookmark names it: the same through a rename.
          <PlaceLine
            density="row"
            groupId={groupId}
            line={{ ...line, name }}
            settings={{
              ...read,
              environmentId: environment.id,
              releaseFailure: placeFacts?.releaseFailure,
            }}
          />
        )}
      </PlaceItem>
    );
  };
  return (
    <div className="grid min-w-0 gap-6">
      {facts.readFailures}
      {facts.accessAsks}
      {productionSlot?.kind === "slot" ? (
        <GoingLive
          name={entry.group.name}
          onAdd={facts.onAdd}
          outside={facts.outside}
          production={productionSlot}
          run={props.renderProductionRun?.(entry)}
          stage={stageSlot?.kind === "slot" ? stageSlot : undefined}
          productionOutside={
            entry.flow.production.kind === "outside"
              ? {
                  address: entry.flow.production.address,
                  offeredAddress:
                    productionLine === undefined ? undefined : placeLineAddress(productionLine),
                }
              : undefined
          }
        />
      ) : null}
      {facts.declared && placeSlots.length === 0 ? null : (
        <List edges data-zerops-surface="project-places" render={<ul />}>
          {!facts.declared ? (
            lines.length === 0 ? (
              <Row
                aria-busy="true"
                data-zerops-places-held=""
                render={<li />}
                setting
                size="sm"
                title={<Skeleton aria-hidden="true" className="h-4 w-48 max-w-full" />}
              />
            ) : (
              lines.map((line) => {
                const read =
                  line.projectId === undefined
                    ? undefined
                    : placeReads.find(
                        ({ projectId, id }) =>
                          projectId === line.projectId || id === line.projectId,
                      );
                return (
                  <PlaceItem key={`${line.kind}:${line.projectId ?? line.name}`} tier={line.kind}>
                    <PlaceLine
                      density="row"
                      groupId={groupId}
                      line={line}
                      settings={{
                        ...read,
                        kind:
                          line.kind === "production" && entry.flow.production.kind === "outside"
                            ? "outside"
                            : undefined,
                        releaseFailure: placeFacts?.releaseFailure,
                      }}
                    />
                  </PlaceItem>
                );
              })
            )
          ) : (
            placeSlots.map(placeItem)
          )}
        </List>
      )}
    </div>
  );
}

function GoingLive({
  name,
  production,
  stage,
  run,
  onAdd,
  outside,
  productionOutside,
}: {
  readonly name: string;
  readonly production: Extract<EnvironmentSlotRow, { kind: "slot" }>;
  readonly stage: Extract<EnvironmentSlotRow, { kind: "slot" }> | undefined;
  readonly run: ReactNode;
  readonly onAdd: ProjectPageFacts["onAdd"];
  readonly outside: OutsideControl | undefined;
  readonly productionOutside:
    | {
        readonly address: string | null;
        readonly offeredAddress: ReturnType<typeof placeLineAddress>;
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
        title="Production"
      />
      <Card className="overflow-hidden" data-zerops-place="production">
        {productionOutside === undefined ? (
          <div className={HERO}>
            <span aria-hidden="true" className={cn(HERO_ICON, "bg-primary/14 text-primary")}>
              <GlobeIcon className="size-5" />
            </span>
            <div className={HERO_TEXT}>
              <p className={HERO_TITLE}>Not live yet</p>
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
                onClick={() => {
                  onAdd("production");
                }}
              >
                {environmentDoorLabel("production", production.name)}
              </Button>
            ) : null}
          </div>
        ) : (
          <ProductionOutside address={productionOutside.offeredAddress} />
        )}
        {/* What is under way (a first deploy); nothing under way draws no strip. */}
        {drawn(run) ? <div className="px-5 pb-4 empty:hidden max-sm:px-4">{run}</div> : null}
        {stage === undefined ? null : (
          <List edges="top">
            <Row
              control={
                stage.add ? (
                  <Button onClick={() => onAdd("stage")} size="sm" variant="secondary">
                    {environmentDoorLabel("stage", stage.name)}
                  </Button>
                ) : undefined
              }
              controlStays
              data-zerops-place="stage"
              line={`Optional · ${STAGE_IS_FOR.toLowerCase()}`}
              lineWraps
              setting
              size="sm"
              title={stage.name}
            />
          </List>
        )}
      </Card>
    </section>
  );
}

/** What a stage is for, where the project has none yet. */
const STAGE_IS_FOR = "A place to try a change before production";

function ProjectMates<T>({
  agentSettings,
  entry,
  props,
  addMateWhy,
  addMateHidden,
  onAddMate,
  roster,
  selected,
  waitingMates,
}: {
  readonly agentSettings: AgentSettingsTarget | undefined;
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  /** Why the project takes no Mate now, known before the press. */
  readonly addMateWhy: string | null;
  readonly addMateHidden: boolean;
  readonly onAddMate: () => void;
  readonly roster: ReadonlyArray<FlowMateEntry<T>>;
  readonly selected: FlowMateEntry<T> | undefined;
  readonly waitingMates: ReadonlyArray<string> | undefined;
}) {
  const groupId = entry.group.groupId;
  const [filter, setFilter] = useState("");
  if (selected !== undefined) {
    return selected.kind === "coming" ? (
      <ComingMate birth={props.renderComingBirth?.(selected.mate.projectId)} mate={selected} />
    ) : (
      props.renderMateSettings(selected.item, groupId, agentSettings)
    );
  }
  const mates = roster.filter(({ mate }) => mate.name.toLowerCase().includes(filter.toLowerCase()));
  const setUps = props.setUpMate?.(entry) ?? [];
  return (
    <div className={PAGE_GROUP} data-zerops-step="mates">
      {roster.length > 12 ? (
        <Input
          aria-label="Filter Mates"
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter Mates"
          value={filter}
        />
      ) : null}
      <List aria-label="Mates" edges render={<ul />}>
        {mates.map((row) => {
          const { name, projectId } = row.mate;
          const operationWaiting = waitingMates?.includes(projectId) === true;
          return (
            <li key={projectId}>
              {row.kind === "coming" ? (
                <MateRosterLink
                  attention={operationWaiting || row.coming.failed === true}
                  face={<ComingMateFace coming={row.coming} size={24} />}
                  groupId={groupId}
                  line={comingMateLine(row.coming)}
                  name={name}
                  projectId={projectId}
                />
              ) : (
                props.renderMateConfiguration(row.item, groupId, name, operationWaiting)
              )}
            </li>
          );
        })}
        {setUps.map((setUp) => (
          <li className="px-4 py-2" key={setUp.key}>
            <ZeropsMateVerb disabled={setUp.disabled} label={setUp.label} onClick={setUp.onPress} />
          </li>
        ))}
        {addMateHidden ? null : (
          <li>
            <Row
              aria-disabled={addMateWhy !== null}
              className="aria-disabled:[&_[data-slot=row-title]]:text-muted-foreground [&_[data-slot=row-line]]:wrap-anywhere"
              control={
                addMateWhy === null ? (
                  <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                ) : undefined
              }
              controlStays
              data-zerops-surface="add-mate"
              lead={<PlusIcon aria-hidden="true" />}
              line={addMateWhy ?? (roster.length === 0 ? NO_MATES_YET : ADD_MATE_GIVES)}
              lineWraps
              pressable
              render={<button disabled={addMateWhy !== null} onClick={onAddMate} type="button" />}
              setting
              size="sm"
              title="Add a Mate"
            />
          </li>
        )}
      </List>
    </div>
  );
}

/** What the add row says of a Mate, under its words. */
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
    <MateSettings
      actions={mateSettingsActions({
        entries: birth?.actions ?? [],
        muted: false,
        setupOnly: true,
      })}
      renderHeader={(actions) => (
        <ComingMateCard
          actions={actions}
          face={<ComingMateFace coming={mate.coming} size={64} />}
          line={birth?.line ?? comingMateLine(mate.coming)}
          name={mate.mate.name}
          onOpen={birth?.onOpen}
          stopped={birth?.stopped ?? false}
        />
      )}
    />
  );
}

function PlaceItem({
  children,
  run,
  tier,
}: {
  readonly children: ReactNode;
  readonly run?: ReactNode;
  readonly tier: PlaceLineData["kind"];
}) {
  return (
    <li data-zerops-place={tier}>
      {children}
      {drawn(run) ? <div className="px-4 pb-3 empty:hidden">{run}</div> : null}
    </li>
  );
}
