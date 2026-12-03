import { Link } from "@tanstack/react-router";
import {
  applicationEnvironments,
  buildStepWords,
  displayChangeTitle,
} from "@t3tools/client-runtime/zerops";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { ArrowUpRightIcon } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { CopyButton } from "~/components/ui/copy-button";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Row } from "~/components/ui/row";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { MergedWorkStep, WorkReference } from "~/rightPanelStore";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import { previewWindowLocation, usePreviewWindowSource } from "~/zerops/previewWindowLocation";
import { useAddEnvironment, useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";

import type { PlaceLine } from "../projects/projectCard.logic";
import { PlaceDot } from "../projects/ProjectCards";
import { placeLineView } from "../system/PlaceLine.logic";
import type { useApplicationPlaces } from "../system/useApplicationPlaces";
import { MergedStep } from "./MergedStep";
import { mergedBar, mergedList, mergedStageBuild, type MergedAction } from "./mergedTab.logic";
import type { WorkPhase } from "./work.logic";
import { OfferedWorkBar } from "./WorkBar";
import { WorkTabs } from "./WorkTabs";

interface MergedRowsProps {
  readonly phase: WorkPhase;
  readonly mine: boolean;
  readonly others: number;
  readonly reading?: boolean;
  readonly readFailed?: boolean;
  readonly onOpenChange: (change: WorkReference) => void;
}

interface MergedTabViewProps extends MergedRowsProps {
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
}: MergedRowsProps & {
  readonly application: ReturnType<typeof useApplicationPlaces>;
  readonly changes: ReadonlyArray<HqChange> | undefined;
  readonly groupId: string;
  readonly children: ReactNode;
  readonly mergedStep: MergedWorkStep | undefined;
  readonly onLive: () => void;
  readonly onMergedStep: (step: MergedWorkStep | undefined) => void;
  readonly tabs: ComponentProps<typeof WorkTabs>;
}) {
  const { places, groupRead, groupFlow, flow, next } = application;
  const stageId = groupFlow?.mainStages?.[0]?.id;
  const stage =
    (stageId === undefined
      ? undefined
      : places.find((line) => line.kind === "stage" && line.projectId === stageId)) ??
    places.find((line) => line.kind === "stage");
  const liveTag =
    places.find(({ kind }) => kind === "production")?.addressVersion?.release ??
    flow?.releases.find(({ standing }) => standing === "live")?.tag;
  const factsOf = useApplicationEnvironmentFacts();
  const { addable } = applicationEnvironments(
    factsOf(
      groupId,
      flow === undefined ? undefined : { ...flow, environments: flow.environmentInputs },
    ),
  );
  const release = next?.release;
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
        release?.onReview(from);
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
        delivery={{
          production: groupRead === "unavailable" ? "unavailable" : groupFlow?.production.kind,
          liveTag,
          addable,
          release,
        }}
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
  onAction,
  tabs,
  children,
  ...rows
}: MergedTabViewProps) {
  return (
    <div className={hidden ? "hidden" : "flex min-h-0 flex-1 flex-col"} data-slot="merged-tab">
      <WorkTabs {...tabs} />
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {children}
        <StagePicture groupId={groupId} stage={stage} building={building} read={placesRead} />
        <MergedRows key={String(rows.mine)} {...rows} liveTag={delivery.liveTag} />
      </div>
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
  read,
}: {
  readonly groupId: string;
  readonly stage: PlaceLine | undefined;
  readonly building: string | undefined;
  readonly read: MergedTabViewProps["placesRead"];
}) {
  const view = stage === undefined ? undefined : placeLineView(stage);
  const source = usePreviewWindowSource();
  const title = view?.title ?? "Stage";
  const address = view?.address;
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
  const frame = previewFrameNavigation(address, 0);
  return (
    <div className="space-y-1" data-slot="merged-stage">
      <PictureFrame className="h-32" render={<div />}>
        <iframe
          aria-hidden="true"
          className="pointer-events-none block size-full border-0"
          key={frame.key}
          referrerPolicy="no-referrer"
          sandbox={previewFrameSandbox(frame.src)}
          src={frame.src}
          tabIndex={-1}
          title={`${title} preview`}
        />
        <Button
          className="absolute end-2 top-2"
          render={<Link {...previewWindowLocation(groupId, address.host, source)} />}
          size="sm"
          variant="secondary"
        >
          Open
        </Button>
      </PictureFrame>
      <div className="flex min-w-0 items-center gap-2">
        <PlaceDot dot={stage.dot} />
        <Text className="shrink-0" variant="heading">
          {title}
        </Text>
        <Text className="min-w-0 flex-1" truncate variant="code">
          {address.host}
        </Text>
        <CopyButton label={`the ${title} address`} value={address.url} />
        <Button
          aria-label={`Open ${title} at ${address.host}`}
          render={<a href={address.url} rel="noreferrer" target="_blank" />}
          size="icon-sm"
          variant="ghost-muted"
        >
          <ArrowUpRightIcon aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

function MergedRows({
  phase,
  mine,
  others,
  reading,
  readFailed,
  liveTag,
  onOpenChange,
}: MergedRowsProps & { readonly liveTag: string | undefined }) {
  const [expanded, setExpanded] = useState(false);
  const { rows, more } = mergedList(phase, mine, expanded);
  if (phase.count === 0 && others === 0) {
    if (readFailed) return null;
    return reading ? (
      <Loading label="Merged work" shape="lines" />
    ) : (
      <EmptyState size="line">Nothing waits to go live</EmptyState>
    );
  }
  const heading = `${liveTag === undefined ? "Merged so far" : `Merged since ${liveTag}`} · ${phase.count}`;
  return (
    <div className="space-y-1">
      <Text render={<h3 />} variant="heading">
        {heading}
      </Text>
      <ul aria-label={heading} className="m-0 list-none p-0" data-slot="merged-rows">
        {rows.map((row) => {
          if (row.kind === "task")
            return (
              <li key={row.key}>
                <Row
                  title={row.row.title}
                  meta={row.change?.numberLabel ?? row.row.age}
                  size="sm"
                />
              </li>
            );
          const { pull, who, status, numberLabel } = row.change;
          return (
            <li key={row.key}>
              <Row
                line={`${who} · ${row.stage?.short ?? status.short}`}
                meta={row.age ?? numberLabel}
                onClick={() => onOpenChange(pull)}
                pressable
                render={<button type="button" />}
                size="sm"
                title={row.task?.title ?? displayChangeTitle(pull)}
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
          {expanded ? "Show less" : mine ? `Show ${more} more of yours` : `Show all ${phase.count}`}
        </Button>
      )}
      {others === 0 ? null : (
        <Text className="block" variant="meta">
          and {others} of others
        </Text>
      )}
    </div>
  );
}
