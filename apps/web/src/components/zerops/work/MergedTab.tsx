import { buildStepWords, workActivityWords } from "@t3tools/client-runtime/zerops";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { MergedWorkStep, WorkLook, WorkReference } from "~/rightPanelStore";
import { previewWindowLocation, usePreviewWindowSource } from "~/zerops/previewWindowLocation";
import { useAddEnvironment } from "~/zerops/useAddEnvironment";

import { placeAddress } from "../place/place.logic";
import { PreviewFrame } from "../preview/PreviewFrame";
import { lookTarget } from "../preview/preview.logic";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { PlaceLine } from "../projects/projectCard.logic";
import { PlaceDot } from "../projects/ProjectCards";
import { placeLineView } from "../system/PlaceLine.logic";
import type { useApplicationPlaces } from "../system/useApplicationPlaces";
import { MergedStep } from "./MergedStep";
import { mergedBar, mergedList, mergedStageBuild, type MergedAction } from "./mergedTab.logic";
import { PlaceLook, STAGE_SUMMARY } from "./PlaceLook";
import { useMergedDelivery } from "./useMergedDelivery";
import type { WorkPhase } from "./work.logic";
import { OfferedWorkBar } from "./WorkBar";
import { WorkListHead, WorkListRow } from "./WorkList";
import { WorkTabs } from "./WorkTabs";

interface MergedRowsProps {
  readonly phase: WorkPhase;
  readonly mateOf: BoardChangeMateOf;
  readonly reading?: boolean;
  readonly readFailed?: boolean;
  readonly onOpenChange: (change: WorkReference) => void;
}

interface MergedLookProps {
  readonly lookHost: string | undefined;
  readonly onLook: (look: WorkLook) => void;
  readonly onLeaveLook: () => void;
}

interface MergedTabViewProps extends MergedRowsProps, MergedLookProps {
  readonly groupId: string;
  readonly stage: PlaceLine | undefined;
  readonly building?: string;
  readonly placesRead: ReturnType<typeof useApplicationPlaces>["groupRead"];
  readonly delivery: Parameters<typeof mergedBar>[0];
  readonly onAction: (action: MergedAction, from: HTMLElement) => void;
  readonly hidden: boolean;
  readonly tabs: ComponentProps<typeof WorkTabs>;
  readonly children?: ReactNode;
}

export function MergedTab({
  application,
  changes,
  groupId,
  mergedStep,
  onLive,
  onMergedStep,
  tabs,
  ...props
}: MergedRowsProps &
  MergedLookProps & {
    readonly application: ReturnType<typeof useApplicationPlaces>;
    readonly changes: ReadonlyArray<HqChange> | undefined;
    readonly groupId: string;
    readonly children: ReactNode;
    readonly mergedStep: MergedWorkStep | undefined;
    readonly onLive: () => void;
    readonly onMergedStep: (step: MergedWorkStep | undefined) => void;
    readonly tabs: ComponentProps<typeof WorkTabs>;
  }) {
  const { places, groupRead, groupFlow, flow } = application;
  const stageId = groupFlow?.mainStages?.[0]?.id;
  const stage =
    (stageId === undefined
      ? undefined
      : places.find((line) => line.kind === "stage" && line.projectId === stageId)) ??
    places.find((line) => line.kind === "stage");
  const delivery = useMergedDelivery(groupId, application);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (mergedStep === undefined) {
      opener.current?.focus();
      opener.current = null;
    }
  }, [mergedStep]);
  const addEnvironment = useAddEnvironment();
  const mainStage = flow?.stageEnvironments.find(({ id }) => id === stage?.projectId);
  const building = mergedStageBuild(changes, mainStage === undefined ? undefined : [mainStage]);

  function act(action: MergedAction, from: HTMLElement) {
    switch (action) {
      case "put-live":
        opener.current = from;
        onMergedStep("put-live");
        break;
      case "release":
        opener.current = from;
        delivery.release?.onReview(from);
        break;
      case "add-stage":
        addEnvironment(groupId, "stage");
        break;
    }
  }

  return (
    <>
      <MergedTabView
        {...props}
        {...(building === undefined ? {} : { building })}
        delivery={delivery}
        groupId={groupId}
        hidden={mergedStep !== undefined}
        onAction={act}
        placesRead={groupRead}
        stage={stage}
        tabs={tabs}
      />
      {mergedStep === undefined ? null : (
        <MergedStep
          groupId={groupId}
          onBack={() => onMergedStep(undefined)}
          onLive={onLive}
          step={mergedStep}
          tabs={tabs}
        />
      )}
    </>
  );
}

function MergedTabView({
  groupId,
  stage,
  building,
  placesRead,
  delivery,
  hidden,
  lookHost,
  onAction,
  onLeaveLook,
  onLook,
  tabs,
  children,
  ...rows
}: MergedTabViewProps) {
  return (
    <div className={hidden ? "hidden" : "flex min-h-0 flex-1 flex-col"} data-slot="merged-tab">
      <WorkTabs {...tabs} />
      {lookHost === undefined ? (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {children}
          <StagePicture
            building={building}
            groupId={groupId}
            onLook={onLook}
            read={placesRead}
            stage={stage}
          />
          <MergedRows {...rows} liveTag={delivery.liveTag} />
        </div>
      ) : (
        <PlaceLook
          groupId={groupId}
          groupRead={placesRead}
          host={lookHost}
          onBack={onLeaveLook}
          place={stage}
          tab="stage"
        />
      )}
      <OfferedWorkBar
        {...mergedBar(delivery)}
        edge="top"
        onPress={(intent, from) => {
          if (intent.kind === "press") onAction(intent.action, from);
        }}
      />
    </div>
  );
}

function StagePicture({
  groupId,
  stage,
  building,
  onLook,
  read,
}: {
  readonly groupId: string;
  readonly stage: PlaceLine | undefined;
  readonly building: string | undefined;
  readonly onLook: (look: WorkLook) => void;
  readonly read: MergedTabViewProps["placesRead"];
}) {
  const source = usePreviewWindowSource();
  const view = stage === undefined ? undefined : placeLineView(stage);
  const title = view?.title ?? "Stage";
  const address =
    view?.address ?? (stage === undefined ? undefined : placeAddress(stage.kind, stage.addresses));
  if (building !== undefined) {
    return (
      <Card data-slot="merged-stage-building" role="status" size="sm" tone="busy" variant="flat">
        <div className="flex items-center gap-2">
          <Spinner aria-hidden="true" size="sm" tone="busy" />
          <Text variant="heading">{title}</Text>
          <Text variant="meta">{buildStepWords({ state: "building" })}</Text>
        </div>
        <Text variant="remark">
          Putting {building} on {title}
        </Text>
      </Card>
    );
  }
  if (view === undefined && read === "reading") return <Loading label="Stage" shape="lines" />;
  if (view === undefined && read === "unavailable")
    return <EmptyState size="line">Stage is unavailable</EmptyState>;
  if (address === undefined || stage === undefined) {
    const line = [view?.pill?.word ?? view?.state, ...(view?.facts ?? [])]
      .filter(Boolean)
      .join(" · ");
    return (
      <div className="flex items-center gap-2" data-slot="merged-stage">
        {stage === undefined ? null : <PlaceDot dot={stage.dot} />}
        <Text variant="heading">{title}</Text>
        <Text variant="meta">{view === undefined ? "Not added" : line}</Text>
      </div>
    );
  }
  const look = lookTarget(address);
  return (
    <div className="space-y-2" data-slot="merged-stage">
      <PreviewFrame
        address={address}
        fullPage={previewWindowLocation(groupId, look.host, source, look.work)}
        onOpen={() => onLook(look)}
        size="picture"
      />
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        <PlaceDot dot={stage.dot} />
        <Text variant="heading">{title}</Text>
        <Text variant="meta">· {STAGE_SUMMARY}</Text>
      </div>
    </div>
  );
}

function MergedRows({
  phase,
  mateOf,
  reading,
  readFailed,
  liveTag,
  onOpenChange,
}: MergedRowsProps & { readonly liveTag: string | undefined }) {
  const [expanded, setExpanded] = useState(false);
  const { rows, more } = mergedList(phase, expanded);
  if (phase.count === 0) {
    if (readFailed) return null;
    return reading ? (
      <Loading label="Merged work" shape="lines" />
    ) : (
      <EmptyState size="line">Nothing waits to go live</EmptyState>
    );
  }
  const heading = liveTag === undefined ? "Merged so far" : `Merged since ${liveTag}`;
  return (
    <div className="space-y-1">
      <WorkListHead count={phase.count} level={3} title={heading} />
      <ul aria-label={heading} className="m-0 list-none p-0" data-slot="merged-rows">
        {rows.map(({ key, change, title, mateProjectId, stands, busy, failed }) => {
          const mate = mateProjectId ? mateOf(mateProjectId) : undefined;
          const status =
            failed.length > 0
              ? workActivityWords(failed[0], true)
              : busy.length > 0
                ? workActivityWords(busy[0])
                : stands?.stage === true
                  ? "On Stage"
                  : undefined;
          const membership =
            stands?.release === "carried"
              ? "Goes out in the release"
              : stands?.release === "pending"
                ? "Release membership pending"
                : stands?.release === "not-carried"
                  ? "Not carried"
                  : "Release status unavailable";
          return (
            <li key={key}>
              <WorkListRow
                mate={
                  mate === undefined ? undefined : { shape: mate.shape, tint: mate.tint ?? "slate" }
                }
                number={change === null ? undefined : `#${change.number}`}
                onOpen={
                  change === null
                    ? undefined
                    : () => onOpenChange({ repository: change.repo, number: change.number })
                }
                title={title}
                words={[mate?.name, status, membership].filter(Boolean).join(" · ")}
              />
            </li>
          );
        })}
      </ul>
      {more === 0 ? null : (
        <Button
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          size="sm"
          variant="link"
        >
          {expanded ? "Show less" : `Show all ${phase.count}`}
        </Button>
      )}
    </div>
  );
}
