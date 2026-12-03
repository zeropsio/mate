import { Link, useNavigate } from "@tanstack/react-router";
import { GlobeIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import {
  ENVIRONMENT_NOT_ADDED,
  type CanonicalEnvironmentRow as EnvironmentRow,
  type EnvironmentSlotRow,
  type FirstDeploy,
} from "@t3tools/client-runtime/zerops";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { List } from "~/components/ui/list";
import { RealName } from "~/components/ui/real-name";
import { SectionHeader } from "~/components/ui/section";
import { Separator } from "~/components/ui/separator";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { environmentDoorLabel } from "~/zerops/putLive.logic";
import { ZeropsStopDetailPage } from "../PlacePage";
import { StopLine } from "../ZeropsGroupDetail";
import { ZeropsMateVerb } from "../ZeropsMateCard";
import { environmentTitle } from "../place/place.logic";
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
import { AddMateCard, ComingMateCard, MateCards } from "../system/MateCard";
import { usePlaceLines } from "../system/usePlaceLines";
import { placeVaults } from "../vault/placeVault.logic";
import { HERO, HERO_ICON, HERO_TEXT, HERO_TITLE, HERO_WHY, PAGE_GROUP } from "./pageLayout";
import { MateSettings } from "./MateSettings";
import { linesProductionFirst, productionFirst } from "./projectPage.logic";
import { ProjectSettingsFrame } from "./ProjectSettingsFrame";
import {
  mateSettingsActions,
  type ProjectSettingsSection,
  type SettingsAttention,
} from "./projectSettings.logic";
import type { SettingsPlace } from "./projectSettingsReads";

export interface ProjectPageFacts {
  readonly environments: ReadonlyArray<EnvironmentRow>;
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
        : environmentTitle(selectedPlace.tier, selectedPlace.name);
  const content = (activeSection: ProjectSettingsSection) => {
    switch (activeSection) {
      case "vault":
        return <ProjectVaults entry={entry} props={props} />;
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
            addMateHidden={addMateHidden}
            addMateWhy={addMateWhy}
            attention={attention.mateOperations}
            entry={entry}
            onAddMate={onAddMate}
            props={props}
            roster={roster}
            selected={selectedMate}
          />
        );
      default:
        return setup[activeSection];
    }
  };
  return (
    <ProjectSettingsFrame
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

function ProjectVaults<T>({
  entry,
  props,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
}) {
  const open = props.openPlaceVault;
  const vaults = [
    ...placeVaults(entry.flow).filter(
      ({ projectId }) => entry.stops.get(projectId)?.item !== undefined,
    ),
    ...matesOf(entry).flatMap((mate) =>
      mate.kind === "listed" ? [props.workspaceVault(mate.item)] : [],
    ),
  ];
  if (open === undefined || vaults.length === 0)
    return (
      <Text render={<p />} variant="description">
        No vaults are available for this project.
      </Text>
    );
  return (
    <Card>
      <List render={<ul />}>
        {vaults.map((vault) => (
          <li className="flex items-center justify-between gap-3 px-4 py-2" key={vault.projectId}>
            <Text className="min-w-0 wrap-anywhere" variant="heading">
              {vault.name}
            </Text>
            <Button onClick={() => open(vault)} size="sm" variant="secondary">
              Open vault
            </Button>
          </li>
        ))}
      </List>
    </Card>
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
            settings={{}}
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
          {/* A Put it live run stands under the production it is making, its failure and
              its one fixing verb included. */}
          {tier === "production" ? props.renderProductionRun?.(entry) : null}
        </PlaceCard>
      );
    }
    const environment = environments.find((row) => row.id === slot.id);
    if (environment === undefined) return null;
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
        <PlaceCard data-zerops-place={environment.tier} key={slot.id}>
          <PlaceLine
            density="row"
            groupId={groupId}
            line={line}
            settings={{ attention: read?.attention, environmentId: environment.id, kind: "git" }}
            sites
          />
        </PlaceCard>
      );
    }
    const { projectId } = environment.target;
    const count = read?.addressCount;
    const line = lineOf(environment.id) ?? lineOf(projectId);
    const notice = facts.withheldNotice?.(projectId) ?? null;
    return (
      <PlaceCard data-zerops-place={environment.tier} key={slot.id}>
        {line === undefined || notice !== null ? (
          <StopLine
            attention={read?.attention}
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
            line={line}
            settings={{
              attention: read?.attention,
              environmentId: environment.id,
              releaseFailure: placeFacts?.releaseFailure,
            }}
            sites
            trailing={
              count === undefined ? undefined : (
                <Text variant="description">
                  {count} {count === 1 ? "address" : "addresses"}
                </Text>
              )
            }
          />
        )}
        {notice === null && environment.tier === "production"
          ? props.renderProductionRun?.(entry)
          : null}
      </PlaceCard>
    );
  };
  return (
    <>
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
        <section className={PAGE_GROUP} data-zerops-surface="project-places">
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
                      settings={{
                        attention:
                          line.projectId === undefined
                            ? undefined
                            : placeReads.find(
                                ({ id, projectId }) =>
                                  line.projectId === id || line.projectId === projectId,
                              )?.attention,
                        kind:
                          line.kind === "production" && entry.flow.production.kind === "outside"
                            ? "outside"
                            : undefined,
                        releaseFailure: placeFacts?.releaseFailure,
                      }}
                      sites
                    />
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

function ProjectMates<T>({
  entry,
  props,
  addMateWhy,
  addMateHidden,
  onAddMate,
  roster,
  selected,
  attention,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  /** Why the project takes no Mate now, known before the press. */
  readonly addMateWhy: string | null;
  readonly addMateHidden: boolean;
  readonly onAddMate: () => void;
  readonly roster: ReadonlyArray<FlowMateEntry<T>>;
  readonly selected: FlowMateEntry<T> | undefined;
  readonly attention: ReadonlyArray<string> | undefined;
}) {
  const groupId = entry.group.groupId;
  const navigate = useNavigate();
  const [filter, setFilter] = useState("");
  if (selected !== undefined) {
    return selected.kind === "coming" ? (
      <ComingMate birth={props.renderComingBirth?.(selected.mate.projectId)} mate={selected} />
    ) : (
      props.renderMateSettings(selected.item)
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
      <MateCards>
        {mates.map(({ mate, ...entry }) => {
          const needsAttention = attention?.includes(mate.projectId) === true;
          const route = {
            params: { groupId },
            search: { setup: "mates", mate: mate.projectId },
            to: "/group/$groupId/flow",
          } as const;
          return entry.kind === "coming" ? (
            <li key={mate.projectId}>
              <Button
                className="w-full justify-start"
                render={<Link {...route} />}
                variant="secondary"
              >
                <ComingMateFace coming={entry.coming} size={24} />
                <RealName>{mate.name}</RealName>
                <Text variant="note">{comingMateLine(entry.coming)}</Text>
                {needsAttention && (
                  <Badge aria-label="Needs attention" dot role="img" tone="warning" />
                )}
              </Button>
            </li>
          ) : (
            props.renderMate(entry.item, {
              layout: "page-card",
              parts: [],
              settings: {
                attention: needsAttention,
                onOpen: () => {
                  void navigate(route);
                },
              },
            })
          );
        })}
        {setUps.map((setUp) => (
          <li key={setUp.key}>
            <ZeropsMateVerb disabled={setUp.disabled} label={setUp.label} onClick={setUp.onPress} />
          </li>
        ))}
        {addMateHidden ? null : (
          <AddMateCard
            alone={roster.length === 0}
            line={roster.length === 0 ? NO_MATES_YET : ADD_MATE_GIVES}
            onAdd={onAddMate}
            why={addMateWhy}
          />
        )}
      </MateCards>
    </div>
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
