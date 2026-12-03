import { displayChangeTitle, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useRef, type ComponentProps } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import {
  putLiveDisabled,
  putLiveRun,
  type PutLiveRun,
  type PutLiveSheetModel,
} from "~/zerops/putLive.logic";
import { useAppReleaseEnded } from "~/zerops/useZeropsChangeLandedEvents";

import { usePutLiveRunActions, type PutLiveRunActions } from "../ProductionRun";
import { usePutLiveForm } from "../PutLiveHost";
import { PutLiveBody } from "../PutLiveSheet";
import { firstReleaseBar } from "./mergedStep.logic";
import { OfferedWorkBar } from "./WorkBar";
import { WorkTabs } from "./WorkTabs";

export function MergedStep({
  groupId,
  onBack,
  onLive,
  tabs,
}: {
  readonly groupId: string;
  readonly onBack: () => void;
  readonly onLive: () => void;
  readonly tabs: ComponentProps<typeof WorkTabs>;
}) {
  const form = usePutLiveForm(groupId);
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

type MergedChange = Pick<FlowPullRequest, "title" | "kind" | "repository" | "number">;

export function MergedStepView({
  changes,
  fix,
  model,
  onBack,
  onPutLive,
  onShape,
  project,
  run,
  runActions,
  tabs,
}: {
  readonly changes: ReadonlyArray<MergedChange> | undefined;
  readonly fix?: ComponentProps<typeof PutLiveBody>["fix"];
  readonly model: PutLiveSheetModel;
  readonly onBack: () => void;
  readonly onPutLive: () => void;
  readonly onShape: (shape: ProductionShape) => void;
  readonly project: string;
  readonly run?: PutLiveRun | undefined;
  readonly runActions: PutLiveRunActions;
  readonly tabs: ComponentProps<typeof WorkTabs>;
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
          <Text className="mt-1" render={<h2 />} variant="title">
            {model.title}
          </Text>
        </div>
        {changes === undefined ? (
          <Loading label="What goes out" shape="line" />
        ) : (
          <WhatGoesOut changes={changes} />
        )}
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
      </div>
      <OfferedWorkBar {...firstReleaseBar(project, model, run)} onPress={onPutLive} />
    </div>
  );
}

function WhatGoesOut({ changes }: { readonly changes: ReadonlyArray<MergedChange> }) {
  const latest = changes[0];
  const summary =
    latest === undefined
      ? undefined
      : `Everything merged so far. The latest: ${displayChangeTitle(latest)}`;
  return (
    <Collapsible>
      <CollapsibleTrigger
        disabled={latest === undefined}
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
        <ul className="my-2 max-h-48 space-y-1 overflow-y-auto ps-6" aria-label="What goes out">
          {changes.map((change) => (
            <li key={`${change.repository}:${change.number}`}>
              <Text variant="remark">{displayChangeTitle(change)}</Text>
            </li>
          ))}
        </ul>
      </CollapsiblePanel>
    </Collapsible>
  );
}
