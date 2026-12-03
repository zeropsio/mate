import { displayChangeTitle, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import type { MergedWorkStep } from "~/rightPanelStore";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import {
  putLiveDisabled,
  putLiveRun,
  type PutLiveRun,
  type PutLiveSheetModel,
} from "~/zerops/putLive.logic";
import { useZeropsReviewMates, type ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";
import { useAppReleaseEnded } from "~/zerops/useZeropsChangeLandedEvents";

import { usePutLiveRunActions, type PutLiveRunActions } from "../ProductionRun";
import { usePutLiveForm } from "../PutLiveHost";
import { PutLiveBody } from "../PutLiveSheet";
import { ZeropsReleaseReview, type ReleasePanelContent } from "../review/ZeropsReleaseReview";
import { firstReleaseBar } from "./mergedStep.logic";
import { OfferedWorkBar, WorkBar } from "./WorkBar";
import { WorkListRow } from "./WorkList";
import { WorkTabs } from "./WorkTabs";

interface MergedStepNavigation {
  readonly onBack: () => void;
  readonly tabs: ComponentProps<typeof WorkTabs>;
}

export function MergedStep({
  step,
  groupId,
  onLive,
  ...navigation
}: MergedStepNavigation & {
  readonly groupId: string;
  readonly onLive: () => void;
  readonly step: MergedWorkStep;
}) {
  return step === "release" ? (
    <ZeropsReleaseReview
      frame="panel"
      onClose={navigation.onBack}
      onLive={onLive}
      renderPanel={(content) => <MergedReleaseStepView {...navigation} {...content} />}
      target={{ kind: "release", groupId }}
    />
  ) : (
    <FirstReleaseStep groupId={groupId} onLive={onLive} {...navigation} />
  );
}

function FirstReleaseStep({
  groupId,
  onBack,
  onLive,
  tabs,
}: MergedStepNavigation & {
  readonly groupId: string;
  readonly onLive: () => void;
}) {
  const form = usePutLiveForm(groupId);
  const mates = useZeropsReviewMates(groupId);
  const ended = useAppReleaseEnded(groupId);
  const run = putLiveRun({
    attempt: form.attempt,
    operationId: form.operation?.id,
    standing: form.standing,
    suggestedTag: form.release?.suggestion,
    recorded: form.releases,
    ended,
  });
  const actions = usePutLiveRunActions(groupId, run?.kind === "stopped" ? run.standing : undefined);
  const failed = run?.kind === "ended" && run.event.outcome === "failed" ? run.event : undefined;
  const [fixer] = useFixMates(failed === undefined ? undefined : { projectId: groupId, groupId });
  const askToFix = useAskMateToFix();
  const live = run?.kind === "ended" && run.event.outcome === "live";
  const followed = useRef(false);
  useEffect(() => {
    if (live && !followed.current) {
      followed.current = true;
      onLive();
    }
  }, [live, onLive]);

  const start = () => void form.start();
  return (
    <MergedStepView
      changes={form.merged}
      mates={mates}
      model={form.sheet}
      onBack={onBack}
      onPutLive={form.sheet.placed === true ? onLive : start}
      onShape={form.setShape}
      project={form.project}
      run={run}
      runActions={{
        ...actions,
        onAgain: form.sheet.placed === true || putLiveDisabled(form.sheet) ? undefined : start,
      }}
      fix={
        fixer === undefined || failed === undefined
          ? undefined
          : {
              name: fixer.name,
              press: () =>
                askToFix(fixer.mateProjectId, {
                  what: `Production's first release ${failed.tag} failed`,
                  at: failed.endedAt,
                  error: failed.cause,
                  ask: "Find out why and fix the release.",
                }),
            }
      }
      tabs={tabs}
    />
  );
}

type MergedChange = Pick<FlowPullRequest, "title" | "kind" | "repository" | "number"> &
  Partial<Pick<FlowPullRequest, "mateProjectId">>;

export function MergedStepView({
  changes,
  fix,
  mates,
  model,
  onBack,
  onPutLive,
  onShape,
  project,
  run,
  runActions,
  tabs,
}: MergedStepNavigation & {
  readonly changes: ReadonlyArray<MergedChange> | undefined;
  readonly fix?: ComponentProps<typeof PutLiveBody>["fix"];
  readonly mates?: ReadonlyMap<string, ZeropsReviewMate>;
  readonly model: PutLiveSheetModel;
  readonly onPutLive: () => void;
  readonly onShape: (shape: ProductionShape) => void;
  readonly project: string;
  readonly run?: PutLiveRun | undefined;
  readonly runActions: PutLiveRunActions;
}) {
  return (
    <MergedStepFrame
      bar={<OfferedWorkBar {...firstReleaseBar(project, model, run)} onPress={onPutLive} />}
      changes={changes?.map((change) => {
        const mate =
          change.mateProjectId === undefined ? undefined : mates?.get(change.mateProjectId);
        return {
          key: `${change.repository}:${change.number}`,
          title: displayChangeTitle(change),
          number: change.number,
          sub: mate?.name,
          ...(mate === undefined ? {} : { face: mate }),
        };
      })}
      onBack={onBack}
      tabs={tabs}
      title={model.title}
    >
      <Card size="sm" variant="inset">
        <PutLiveBody
          fix={fix}
          model={model}
          onShape={onShape}
          run={run === undefined ? undefined : { state: run, project, actions: runActions }}
        />
      </Card>
      {run !== undefined || model.later === undefined ? null : (
        <Text render={<p />} variant="note">
          {model.later}
        </Text>
      )}
    </MergedStepFrame>
  );
}

export function MergedReleaseStepView({
  bar,
  body,
  ...props
}: MergedStepNavigation & ReleasePanelContent) {
  return (
    <MergedStepFrame
      {...props}
      bar={
        <WorkBar
          model={bar}
          onPress={(intent) => {
            if (intent.kind === "press") intent.action();
          }}
        />
      }
    >
      <Card size="sm" variant="inset">
        {body}
      </Card>
    </MergedStepFrame>
  );
}

function MergedStepFrame({
  bar,
  changes,
  children,
  onBack,
  otherChanges,
  since,
  status,
  tabs,
  title,
  titleAction,
}: MergedStepNavigation & {
  readonly bar: ReactNode;
  readonly changes: ReleasePanelContent["changes"];
  readonly children: ReactNode;
  readonly otherChanges?: ReactNode;
  readonly since?: string | undefined;
  readonly status?: ReactNode;
  readonly title: string;
  readonly titleAction?: ReactNode;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-slot="merged-step">
      <WorkTabs {...tabs} />
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        <div>
          <Button className="-ms-1.5" onClick={onBack} ref={back} size="sm" variant="ghost-muted">
            <ChevronLeftIcon aria-hidden="true" />
            Merged
          </Button>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
            <Text render={<h2 />} variant="title">
              {title}
            </Text>
            {titleAction}
          </div>
          {status === undefined ? null : (
            <Text className="mt-1" render={<p />} role="status" variant="error">
              {status}
            </Text>
          )}
        </div>
        {changes === undefined ? (
          <Loading label="What goes out" shape="line" />
        ) : (
          <WhatGoesOut changes={changes} otherChanges={otherChanges} since={since} />
        )}
        {children}
      </div>
      {bar}
    </div>
  );
}

function WhatGoesOut({
  changes,
  otherChanges,
  since,
}: {
  readonly changes: NonNullable<ReleasePanelContent["changes"]>;
  readonly otherChanges: ReactNode;
  readonly since: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const latest = changes[0];
  const summary =
    latest === undefined
      ? undefined
      : `Everything merged ${since === undefined ? "so far" : `since ${since}`}.` +
        (open || changes.length === 1 ? "" : ` The latest: ${latest.title}`);
  return (
    <Collapsible onOpenChange={setOpen} open={open}>
      <CollapsibleTrigger
        disabled={latest === undefined && otherChanges === undefined}
        render={<Button className="group -ms-1.5" size="sm" variant="ghost-muted" />}
      >
        <ChevronRightIcon aria-hidden="true" className="group-aria-expanded:rotate-90" />
        <Text variant="heading">What goes out</Text>
        <Text variant="meta">· {changes.length}</Text>
      </CollapsibleTrigger>
      {summary === undefined ? null : (
        <Text className="block ps-6" title={summary} truncate variant="remark">
          {summary}
        </Text>
      )}
      <CollapsiblePanel>
        {changes.length === 0 ? null : (
          <ul className="my-2 max-h-48 list-none overflow-y-auto p-0" aria-label="What goes out">
            {changes.map((change) => (
              <li key={change.key}>
                <WorkListRow
                  mate={
                    change.face === undefined
                      ? undefined
                      : { tint: change.face.tint, shape: change.face.shape }
                  }
                  number={change.number === undefined ? undefined : `#${change.number}`}
                  title={change.title}
                  words={change.sub ?? ""}
                />
              </li>
            ))}
          </ul>
        )}
        {otherChanges}
      </CollapsiblePanel>
    </Collapsible>
  );
}
