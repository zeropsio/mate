import { WORK_GROUP_WORDS } from "@t3tools/client-runtime/zerops";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { useState, type ComponentProps, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Loading } from "~/components/ui/loading";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";
import type { MergedWorkStep, WorkReference } from "~/rightPanelStore";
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
import { useAddEnvironment } from "~/zerops/useAddEnvironment";
import { useAppReleaseEnded } from "~/zerops/useZeropsChangeLandedEvents";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";

import { usePutLiveRunActions, type PutLiveRunActions } from "../ProductionRun";
import { PutLiveBody } from "../PutLiveSheet";
import { usePutLiveForm } from "../usePutLiveForm";
import type { ReleaseChangeRow } from "../review/ZeropsReview.logic";
import { ZeropsReleaseReview, type ReleasePanelContent } from "../review/ZeropsReleaseReview";
import { firstReleaseBar } from "./mergedStep.logic";
import { WorkBar } from "./WorkBar";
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
  readonly backLabel?: string | undefined;
  readonly onClose?: (() => void) | undefined;
}

export function MergedStep({
  step,
  groupId,
  onLive,
  workKey,
  onSetUpYourself,
  onSeeCode,
  ...navigation
}: MergedStepNavigation & {
  readonly groupId: string;
  readonly onLive: () => void;
  readonly step: MergedWorkStep;
  readonly workKey?: string | undefined;
  readonly onSetUpYourself?: (() => void) | undefined;
  readonly onSeeCode?: ((work: WorkReference) => void) | undefined;
}) {
  return step === "release" ? (
    <MergedReleaseStep groupId={groupId} onLive={onLive} workKey={workKey} {...navigation} />
  ) : (
    <FirstReleaseStep
      groupId={groupId}
      key={groupId}
      onLive={onLive}
      onSetUpYourself={onSetUpYourself}
      onSeeCode={onSeeCode}
      {...navigation}
    />
  );
}

function MergedReleaseStep({
  groupId,
  onLive,
  workKey,
  ...navigation
}: MergedStepNavigation & {
  readonly groupId: string;
  readonly onLive: (tag: string) => void;
  readonly workKey?: string | undefined;
}) {
  return (
    <ZeropsReleaseReview
      frame="panel"
      onClose={navigation.onClose ?? navigation.onBack}
      onLive={onLive}
      renderPanel={(content) => <MergedReleaseStepView {...navigation} {...content} />}
      target={{ kind: "release", groupId }}
      workKey={workKey}
    />
  );
}

function FirstReleaseStep({
  groupId,
  onLive,
  onSetUpYourself,
  onSeeCode,
  ...navigation
}: MergedStepNavigation & {
  readonly groupId: string;
  readonly onLive: () => void;
  readonly onSetUpYourself?: (() => void) | undefined;
  readonly onSeeCode?: ((work: WorkReference) => void) | undefined;
}) {
  const form = usePutLiveForm(groupId);
  const addEnvironment = useAddEnvironment();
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
  const [review, setReview] = useState<{ readonly watchTag: string | undefined }>();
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
        onClose={navigation.onClose ?? navigation.onBack}
        release={release}
      />
    ) : (
      <FirstReleaseLiveView
        address={address}
        domain={domain}
        number={number}
        onDomain={() => setStep("domain")}
        onLater={() => setStep("live")}
        release={release}
        title={title}
        {...navigation}
      />
    );
  }

  if (review !== undefined && (review.watchTag === undefined || failed === undefined)) {
    return (
      <MergedReleaseStep
        backLabel={navigation.backLabel ?? "Put it live"}
        groupId={groupId}
        onBack={navigation.backLabel === undefined ? () => setReview(undefined) : navigation.onBack}
        onClose={navigation.onClose ?? navigation.onBack}
        onLive={(tag) => {
          if (review.watchTag !== tag) onLive();
        }}
      />
    );
  }

  const start = () => void form.start();
  const only = form.changes?.length === 1 ? form.changes[0]?.change : undefined;
  return (
    <MergedStepView
      {...navigation}
      changes={form.changes}
      excluded={form.excluded}
      mates={mates}
      model={form.sheet}
      onPutLive={form.sheet.placed === true ? onLive : start}
      onSeeCode={only === undefined || onSeeCode === undefined ? undefined : () => onSeeCode(only)}
      onSetUpYourself={
        form.sheet.setUpYourself === true
          ? (onSetUpYourself ?? (() => addEnvironment(groupId, "production")))
          : undefined
      }
      onShape={form.setShape}
      project={form.project}
      run={run}
      runActions={{
        ...actions,
        onReview: () =>
          setReview({
            watchTag:
              run?.kind === "stopped" &&
              run.standing.kind === "review" &&
              form.attempt?.stage === "accepted"
                ? form.attempt.tag
                : undefined,
          }),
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
  backLabel,
  domain,
  number,
  onBack,
  onClose,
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
      back={backLabel === undefined ? undefined : { label: backLabel, press: onBack }}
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
      focusBack
      line={`live in ${release.tag}`}
      number={number}
      onBack={onClose ?? onBack}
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
  excluded,
  fix,
  mates,
  model,
  onPutLive,
  onSeeCode,
  onSetUpYourself,
  onShape,
  project,
  run,
  runActions,
  ...navigation
}: MergedStepNavigation & {
  readonly changes: ReadonlyArray<ReleaseChangeRow> | undefined;
  readonly excluded?: ReadonlyArray<{ readonly key: string; readonly title: string }>;
  readonly fix?: ComponentProps<typeof PutLiveBody>["fix"];
  readonly mates?: ReadonlyMap<string, ZeropsReviewMate>;
  readonly model: PutLiveSheetModel;
  readonly onPutLive: () => void;
  readonly onSeeCode?: (() => void) | undefined;
  readonly onSetUpYourself?: (() => void) | undefined;
  readonly onShape: (shape: ProductionShape) => void;
  readonly project: string;
  readonly run?: PutLiveRun | undefined;
  readonly runActions: PutLiveRunActions;
}) {
  const summary = run === undefined && changes?.length === 1 ? model.what?.lines : undefined;
  return (
    <MergedStepFrame
      {...navigation}
      bar={<WorkBar model={firstReleaseBar(project, model, run)} onPress={onPutLive} />}
      changes={changes?.map((change) => {
        const mate =
          change.mateProjectId === undefined ? undefined : mates?.get(change.mateProjectId);
        return {
          key: change.key,
          work: change.work,
          title: change.title,
          mergedAt: change.mergedAt,
          ...(mate === undefined ? {} : { face: mate, mate: mate.name }),
        };
      })}
      surface="put-live-sheet"
      title={model.title}
    >
      {summary === undefined || summary.length === 0 ? null : (
        <Text className="line-clamp-2" render={<p />} variant="description">
          {summary.join(" · ")}
        </Text>
      )}
      {run !== undefined || onSeeCode === undefined ? null : (
        <InlineButton className="justify-self-start" onClick={onSeeCode}>
          See the code
        </InlineButton>
      )}
      {excluded === undefined || excluded.length === 0 ? null : (
        <Collapsible>
          <WorkGroupHead
            count={excluded.length}
            group={{ key: "excluded", label: "Not in this release", fold: "closed" }}
          />
          <CollapsiblePanel>
            <ul className="my-2 list-none space-y-1 px-0">
              {excluded.map(({ key, title }) => (
                <li key={key}>
                  <Text variant="description">{title}</Text>
                </li>
              ))}
            </ul>
          </CollapsiblePanel>
        </Collapsible>
      )}
      <PutLiveBody
        fix={fix}
        model={model}
        onSetUpYourself={onSetUpYourself}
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
  backLabel,
  onBack,
  onClose,
  otherChanges,
  status,
  surface,
  title,
  titleAction,
}: MergedStepNavigation & {
  readonly bar: ReactNode;
  readonly changes: ReleasePanelContent["changes"];
  readonly children: ReactNode;
  readonly otherChanges?: ReactNode;
  readonly status?: ReactNode;
  readonly surface?: string;
  readonly title: string;
  readonly titleAction?: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-slot="merged-step">
      <WorkDetailFrame
        actions={titleAction}
        back={backLabel === undefined ? undefined : { label: backLabel, press: onBack }}
        bar={bar}
        focusBack
        onBack={onClose ?? onBack}
        surface={surface}
        title={title}
      >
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
