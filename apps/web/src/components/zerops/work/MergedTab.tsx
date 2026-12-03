import { Link, useNavigate } from "@tanstack/react-router";
import {
  applicationEnvironments,
  WORK_COUNT_WORDS,
  WORK_EMPTY_WORDS,
  WORK_GROUP_WORDS,
  WORK_PLACE_WORDS,
  WORK_PRESS_WORDS,
} from "@t3tools/client-runtime/zerops";
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";

import { Text } from "~/components/ui/text";
import type { MergedWorkStep, WorkLook, WorkReference } from "~/rightPanelStore";
import { useOpenReview } from "~/zerops/review";
import { useAddEnvironment, useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";

import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import { placeLineAddress } from "../system/PlaceLine.logic";
import type { useApplicationPlaces } from "../system/useApplicationPlaces";
import { MergedStep } from "./MergedStep";
import { mergedBar, type MergedAction, type MergedDelivery } from "./mergedTab.logic";
import { PlaceLook } from "./PlaceLook";
import { workActivity, type WorkActivity } from "./ActivityLine";
import { OfferedWorkBar } from "./WorkBar";
import { WorkEmptyLine } from "./WorkEmptyLine";
import { WorkGroupSection } from "./WorkList";
import { ApplicationWorkPlace } from "./WorkPlace";
import { workPlace, type WorkStageStanding } from "./workPlace.logic";
import type { WorkPhase } from "./work.logic";
import { WorkTabs } from "./WorkTabs";

interface MergedTabProps {
  readonly application: ReturnType<typeof useApplicationPlaces>;
  readonly groupId: string;
  readonly phase: WorkPhase;
  readonly stageStanding?: WorkStageStanding | undefined;
  readonly mateOf: BoardChangeMateOf;
  readonly mateScoped: boolean;
  readonly otherCarries: number;
  readonly reading: boolean;
  readonly readFailed: boolean;
  readonly delivery: MergedDelivery;
  readonly lookHost: string | undefined;
  readonly onLook: (look: WorkLook) => void;
  readonly onLeaveLook: () => void;
  readonly onOpenChange: (change: WorkReference) => void;
  readonly children: ReactNode;
  readonly mergedStep: MergedWorkStep | undefined;
  readonly onLive: () => void;
  readonly onMergedStep: (step: MergedWorkStep | undefined) => void;
  readonly tabs: ComponentProps<typeof WorkTabs>;
}

export function MergedTab({
  application,
  groupId,
  phase,
  stageStanding,
  mateOf,
  mateScoped,
  otherCarries,
  reading,
  readFailed,
  delivery,
  lookHost,
  onLook,
  onLeaveLook,
  onOpenChange,
  children,
  mergedStep,
  onLive,
  onMergedStep,
  tabs,
}: MergedTabProps) {
  const { places, groupRead, groupFlow, flow } = application;
  const stageId = groupFlow?.mainStages?.[0]?.id;
  const stage =
    places.find((line) => line.kind === "stage" && line.projectId === stageId) ??
    places.find((line) => line.kind === "stage");
  const openReview = useOpenReview();
  const navigate = useNavigate();
  const addEnvironment = useAddEnvironment();
  const factsOf = useApplicationEnvironmentFacts();
  const { addable } = applicationEnvironments(
    factsOf(
      groupId,
      flow === undefined ? undefined : { ...flow, environments: flow.environmentInputs },
    ),
  );
  const step = mateScoped ? undefined : mergedStep;
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (step === undefined) {
      opener.current?.focus();
      opener.current = null;
    }
  }, [step]);

  function act(action: MergedAction, from: HTMLElement) {
    if (mateScoped) {
      void navigate({ to: "/group/$groupId/board", params: { groupId } });
      return;
    }
    opener.current = from;
    if (action === "put-live") onMergedStep("put-live");
    else openReview({ kind: "release", groupId }, { from });
  }

  const empty = phase.count === 0;
  const unknown = delivery.release?.carries === null;
  const bar = mergedBar(delivery, empty && !unknown);
  const stageWork =
    phase.items.find((row) => row.failed.includes("stage")) ??
    phase.items.find((row) => row.busy.includes("stage"));
  const stageActivity: WorkActivity | undefined =
    stageWork === undefined
      ? undefined
      : workActivity({
          busy: stageWork.busy.filter((code) => code === "stage"),
          failed: stageWork.failed.filter((code) => code === "stage"),
        });
  const choice = workPlace({
    kind: "stage",
    stage: stageStanding ?? (stage === undefined && groupRead === "known" ? "none" : undefined),
    liveTag: delivery.liveTag,
    carries: phase.count,
    address: stage === undefined ? undefined : placeLineAddress(stage),
  });
  const stageBlock =
    reading || choice === null ? null : (
      <ApplicationWorkPlace
        choice={choice}
        groupId={groupId}
        line={{
          activity: stageActivity,
          addStage: addable.stage ? () => addEnvironment(groupId, "stage") : undefined,
          place: stage,
          title: WORK_PLACE_WORDS.stage,
          words: groupRead === "unavailable" ? WORK_PLACE_WORDS.unavailable : undefined,
        }}
        onLook={onLook}
      />
    );

  return (
    <>
      <div
        className={step === undefined ? "flex min-h-0 flex-1 flex-col" : "hidden"}
        data-slot="merged-tab"
      >
        <WorkTabs {...tabs} />
        {lookHost === undefined ? (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {children}
            {choice?.kind === "picture" ? stageBlock : null}
            {empty ? (
              <WorkEmptyLine
                readFailed={readFailed}
                reading={reading}
                words={
                  unknown
                    ? WORK_EMPTY_WORDS.stageUnavailable
                    : WORK_EMPTY_WORDS.stage(delivery.liveTag)
                }
              />
            ) : (
              <WorkGroupSection
                group={{
                  key: "merged",
                  label: WORK_GROUP_WORDS.merged(delivery.liveTag),
                  rows: phase.items,
                }}
                mateOf={mateOf}
                onOpen={(work) => {
                  if ("repository" in work) onOpenChange(work);
                }}
                showAll
              />
            )}
            {choice?.kind === "quiet" ? stageBlock : null}
            {otherCarries === 0 ? null : (
              <Text render={<p />} variant="meta">
                {WORK_COUNT_WORDS.outside(otherCarries)} ·{" "}
                <Link
                  className="text-primary underline-offset-2 hover:underline"
                  params={{ groupId }}
                  to="/group/$groupId/board"
                >
                  {WORK_PRESS_WORDS.board}
                </Link>
              </Text>
            )}
          </div>
        ) : (
          <PlaceLook
            groupId={groupId}
            groupRead={groupRead}
            host={lookHost}
            onBack={onLeaveLook}
            place={stage}
            tab="stage"
          />
        )}
        {bar === null ? null : (
          <OfferedWorkBar
            {...bar}
            edge="top"
            onPress={(intent, from) => {
              if (intent.kind === "press") act(intent.action, from);
            }}
          />
        )}
      </div>
      {step === undefined ? null : (
        <MergedStep
          groupId={groupId}
          onBack={() => onMergedStep(undefined)}
          onLive={onLive}
          step={step}
          tabs={tabs}
        />
      )}
    </>
  );
}
