import { WORK_GROUP_WORDS } from "@t3tools/client-runtime/zerops";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { useState, type ComponentProps, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Loading } from "~/components/ui/loading";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";
import type { MergedWorkStep } from "~/rightPanelStore";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import {
  putLiveDisabled,
  putLiveAddress,
  putLiveRun,
  type PutLiveRun,
  type PutLiveSheetModel,
} from "~/zerops/putLive.logic";
import { useZeropsReviewMates, type ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";
import { useAppReleaseEnded } from "~/zerops/useZeropsChangeLandedEvents";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";

import { usePutLiveRunActions, type PutLiveRunActions } from "../ProductionRun";
import { usePutLiveForm } from "../PutLiveHost";
import { PutLiveBody } from "../PutLiveSheet";
import type { ReleaseChangeRow } from "../review/ZeropsReview.logic";
import { ZeropsReleaseReview, type ReleasePanelContent } from "../review/ZeropsReleaseReview";
import { firstReleaseBar } from "./mergedStep.logic";
import { OfferedWorkBar, WorkBar } from "./WorkBar";
import { WorkDetailFrame } from "./WorkDetailFrame";
import { ReleaseWorkGroups } from "./ReleaseWorkGroups";
import {
  OpenProduction,
  ProductionDomainLink,
  ProductionLiveLine,
  WorkDomainStep,
  useProductionDomain,
  type ProductionDomain,
} from "./WorkDomainStep";
import { WorkGroupHead } from "./WorkGroupHead";
import { WorkRow } from "./WorkRow";
import { workRowLine } from "./work.logic";
import { shortAge } from "./workTime";

interface MergedStepNavigation {
  readonly onBack: () => void;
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
    <FirstReleaseStep groupId={groupId} key={groupId} onLive={onLive} {...navigation} />
  );
}

function FirstReleaseStep({
  groupId,
  onBack,
  onLive,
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
  const live = run?.kind === "ended" && run.event.outcome === "live" ? run.event : undefined;
  const [step, setStep] = useState<"ending" | "live" | "domain">("ending");
  const projectId = live === undefined ? undefined : form.productionProject;
  const domain = useProductionDomain(projectId, step === "ending");
  const address = putLiveAddress(usePlaceAddresses(projectId));
  if (live !== undefined) {
    const change = form.changes?.length === 1 ? form.changes[0] : undefined;
    const title = change?.title ?? form.project;
    const number = change?.change?.number;
    const release = { tag: live.tag, since: live.endedAt };
    return step === "domain" && domain !== undefined ? (
      <WorkDomainStep
        back={{ label: number === undefined ? title : `#${number}`, press: () => setStep("live") }}
        domain={domain}
        onClose={onBack}
        release={release}
      />
    ) : (
      <FirstReleaseLiveView
        address={address}
        domain={domain}
        number={number}
        onBack={onBack}
        onDomain={() => setStep("domain")}
        onLater={() => setStep("live")}
        release={release}
        title={title}
      />
    );
  }

  const start = () => void form.start();
  return (
    <MergedStepView
      changes={form.changes}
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
    />
  );
}

export function FirstReleaseLiveView({
  address,
  domain,
  number,
  onBack,
  onDomain,
  onLater,
  release,
  title,
}: MergedStepNavigation & {
  readonly address: ReturnType<typeof putLiveAddress>;
  readonly domain: ProductionDomain | undefined;
  readonly number: number | undefined;
  readonly onDomain: () => void;
  readonly onLater: () => void;
  readonly release: { readonly tag: string; readonly since: string };
  readonly title: string;
}) {
  const ending = domain?.offer === "ending";
  return (
    <WorkDetailFrame
      bar={
        ending || address !== undefined ? (
          <PanelBar className="flex-wrap justify-end" edge="top">
            {ending ? (
              <>
                <InlineButton onClick={onLater} tone="muted">
                  Later, keep this address
                </InlineButton>
                <Button onClick={onDomain} size="sm">
                  Put it on your domain…
                </Button>
              </>
            ) : (
              <OpenProduction address={address} />
            )}
          </PanelBar>
        ) : undefined
      }
      line={`live in ${release.tag}`}
      number={number}
      onBack={onBack}
      surface={ending ? "first-release-ending" : "first-release-live"}
      title={title}
    >
      <div className="grid min-w-0 justify-items-start gap-1.5">
        <ProductionLiveLine address={address} invite={ending} since={release.since} />
        <ProductionDomainLink domain={domain} onOpen={onDomain} />
      </div>
    </WorkDetailFrame>
  );
}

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
}: MergedStepNavigation & {
  readonly changes: ReadonlyArray<ReleaseChangeRow> | undefined;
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
          key: change.key,
          work: change.work,
          title: change.title,
          number: change.change?.number,
          mergedAt: change.mergedAt,
          ...(mate === undefined ? {} : { face: mate, mate: mate.name }),
        };
      })}
      onBack={onBack}
      title={model.title}
    >
      <PutLiveBody
        fix={fix}
        model={model}
        onShape={onShape}
        run={run === undefined ? undefined : { state: run, project, actions: runActions }}
      />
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
      {body}
    </MergedStepFrame>
  );
}

function MergedStepFrame({
  bar,
  changes,
  children,
  onBack,
  otherChanges,
  status,
  title,
  titleAction,
}: MergedStepNavigation & {
  readonly bar: ReactNode;
  readonly changes: ReleasePanelContent["changes"];
  readonly children: ReactNode;
  readonly otherChanges?: ReactNode;
  readonly status?: ReactNode;
  readonly title: string;
  readonly titleAction?: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-slot="merged-step">
      <WorkDetailFrame actions={titleAction} bar={bar} focusBack onBack={onBack} title={title}>
        {status === undefined ? null : (
          <Text render={<p />} role="status" variant="error">
            {status}
          </Text>
        )}
        {changes === undefined ? (
          <Loading label={WORK_GROUP_WORDS.carries} shape="line" />
        ) : (
          <WhatGoesOut changes={changes} otherChanges={otherChanges} />
        )}
        {children}
      </WorkDetailFrame>
    </div>
  );
}

function WhatGoesOut({
  changes,
  otherChanges,
}: {
  readonly changes: NonNullable<ReleasePanelContent["changes"]>;
  readonly otherChanges: ReactNode;
}) {
  const hasRows = changes.length > 0 || otherChanges !== undefined;
  return (
    <Collapsible defaultOpen>
      <WorkGroupHead
        count={changes.length}
        group={{
          key: "carries",
          label: WORK_GROUP_WORDS.carries,
          ...(hasRows ? { fold: "open" } : {}),
        }}
      />
      <CollapsiblePanel>
        {changes.length === 0 ? null : (
          <ReleaseWorkGroups
            rows={changes}
            renderRows={(rows) => (
              <ul className="my-2 list-none p-0" aria-label={WORK_GROUP_WORDS.carries}>
                {rows.map((change) => (
                  <li key={change.key}>
                    <WorkRow
                      mate={
                        change.face === undefined
                          ? undefined
                          : { tint: change.face.tint, shape: change.face.shape }
                      }
                      number={change.number === undefined ? undefined : `#${change.number}`}
                      title={change.title}
                      line={
                        change.work === undefined
                          ? {
                              owner: change.mate,
                              time:
                                change.mergedAt === undefined
                                  ? undefined
                                  : shortAge(change.mergedAt),
                            }
                          : { ...workRowLine(change.work), words: undefined }
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          />
        )}
        {otherChanges}
      </CollapsiblePanel>
    </Collapsible>
  );
}
