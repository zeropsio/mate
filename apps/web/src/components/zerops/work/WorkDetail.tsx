import { changeWorkKey, type AppWorkRead, type AppWorkRow } from "@t3tools/client-runtime/data";
import {
  productionProjectOf,
  releaseFailureOf,
  type AppAddress,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import { workStep, type WorkStepApp } from "@t3tools/client-runtime/zerops/work/workStep";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { repoUrl, type ChangeMetadataResponse, type HqChange } from "@t3tools/shared/hqChanges";
import { useState, type ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useWorkConversation } from "~/zerops/chatWorkLocation";
import { workKey, type WorkSearch } from "~/zerops/mainViewSwitch";
import type { MergedWorkStep, WorkReference, WorkSelection } from "~/rightPanelStore";
import { resolveThreadRouteRef } from "~/threadRoutes";
import { useOfficialHq } from "~/zerops/accountHq";
import { useChangeReviewPress } from "~/zerops/changeActs";
import {
  previewWindowLocation,
  usePreviewWindowSource,
  type PreviewRunRequest,
} from "~/zerops/previewWindowLocation";
import { projectBoardLocation } from "~/zerops/projectBoardLocation";
import { useChangePlacement } from "~/zerops/projectFlows";
import { putLiveOf } from "~/zerops/putLive.logic";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { useAskMate } from "~/zerops/useAskMate";
import { useChangeDiscussion } from "~/zerops/useChangeDiscussion";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useMainView } from "~/zerops/useMainView";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useNowMs } from "~/zerops/useNowMs";
import { useRunVersionSource } from "~/zerops/useRunVersion";
import { useHqPersonNames, useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { receiveWork } from "~/zerops/workReceipts";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import type { PreviewLocation } from "../preview/PreviewFoot";
import { PreviewFrame } from "../preview/PreviewFrame";
import {
  workPreviewCopy,
  type WorkPreviewWindow,
  type WorkVersionRun,
} from "../previewWindow/previewWindow.logic";
import { useWorkVersionRun } from "../previewWindow/useWorkVersionRun";
import { MateFace } from "../primitives";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { BoardRow } from "../projectAutomation/taskBoard.logic";
import { useChangeReviewRead, useChangeReviewSections } from "../review/reviewReads";
import { ChangeReviewView } from "../review/ZeropsChangeReview";
import { placeLineAddress } from "../system/PlaceLine.logic";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { ChangeWorkBar } from "./WorkBar";
import { WorkDetailFrame } from "./WorkDetailFrame";
import {
  ProductionDomainLink,
  WorkDomainStep,
  useProductionDomain,
  type ProductionDomain,
} from "./WorkDomainStep";
import { WorkDropStep } from "./WorkDropStep";
import {
  WORK_DRAFT_MODE_LINK,
  WorkDraftModeStep,
  useWorkDraftModes,
  type WorkDraftModes,
} from "./WorkDraftModeStep";
import { workRowLine, type WorkRowLineModel } from "./work.logic";
import { WorkRowLine } from "./WorkRow";
import { WorkPlace } from "./WorkPlace";
import { workPlace } from "./workPlace.logic";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardRows } from "../projectAutomation/boardView";
import type { ChangeWorkBarInput, ChangeWrite, WorkBarIntent } from "./workBar.logic";
import { workDropMoment, workMoment } from "./workTime";
import { MergedStep } from "./MergedStep";
import { useChangeWorkRecovery } from "./useWorkRecovery";
import { StageLinePress } from "./StageLinePress";
import { type StageStanding } from "@t3tools/client-runtime/zerops/work/stageLine";
import { workStageStanding } from "./stageLine.logic";

type Mate = ReturnType<BoardChangeMateOf>;
type Press = ReturnType<typeof useChangeReviewPress>;

interface DetailTarget {
  readonly groupId: string;
  readonly onBack: () => void;
  readonly answer?: AppWorkRead["answer"];
  readonly releaseAction?: AppWorkRead["releaseAction"];
  readonly mayRelease?: boolean | undefined;
  readonly onOpenBase?: ((repo: string, number: number) => void) | undefined;
}

interface DetailLook {
  readonly onLook: (request: PreviewRunRequest | undefined) => void;
  readonly look?:
    | {
        readonly back: () => void;
        readonly runRequest?: PreviewRunRequest | undefined;
      }
    | undefined;
}

export function WorkDetail({
  work,
  row,
  selection = work,
  fromBoard = false,
  mateOf,
  threadRef,
  onConfirmDrop,
  onLook,
  look,
  ...target
}: DetailTarget &
  DetailLook & {
    readonly work: WorkReference;
    readonly selection?: WorkSelection;
    readonly fromBoard?: boolean;
    readonly row: AppWorkRow | undefined;
    readonly mateOf: BoardChangeMateOf;
    readonly threadRef?: ScopedThreadRef | undefined;
    readonly onConfirmDrop?: (() => void) | undefined;
  }) {
  const { groupId, onBack } = target;
  const { read, readAgain, changes } = useChangeReviewRead({
    appId: groupId,
    repo: work.repository,
    number: work.number,
  });
  const { board } = useAppBoard(groupId);
  const line = row === undefined ? {} : workRowLine(row, { detail: true });
  const taskId = row?.task ?? undefined;
  const task = taskId === undefined ? null : (boardRows(board).get(taskId) ?? null);
  const workVerdict =
    row === undefined
      ? read.kind === "read"
        ? read.detail.change.work
        : undefined
      : { key: row.key, state: row.state, stands: row.stands };
  const published = changes?.find(
    ({ repo, number }) => repo === work.repository && number === work.number,
  );
  const status =
    read.kind === "read" ? null : read.kind === "reading" ? (
      <Loading label="Work details" shape="lines" />
    ) : (
      <Failure
        cause={read.kind === "gone" ? "This work is no longer available." : read.reason}
        action={
          read.kind === "unavailable" ? (
            <InlineButton onClick={readAgain}>Read again</InlineButton>
          ) : undefined
        }
        role="alert"
      />
    );
  const change = read.kind === "read" ? read.detail.change : published;
  const operation = useChangeReviewPress(read, readAgain, groupId, ({ press }) => {
    const conversationId = threadRef?.threadId ?? row?.conversationId;
    if (press !== "drop" || change === undefined || conversationId == null) return;
    receiveWork(
      { groupId, mateProjectId: change.mateProjectId, conversationId },
      { kind: "dropped", title: row?.title ?? changeReviewLook(change, undefined).title },
    );
  });
  if (change === undefined || read.kind === "gone") {
    return (
      <WorkDetailFrame
        line={<WorkRowLine {...line} />}
        number={work.number}
        onBack={onBack}
        title={row?.title ?? work.repository}
      >
        {status}
      </WorkDetailFrame>
    );
  }
  return (
    <AdmittedWorkDetail
      {...target}
      change={{ ...change, ...(workVerdict === undefined ? {} : { work: workVerdict }) }}
      detail={read.kind === "read" ? read.detail : undefined}
      fromBoard={fromBoard}
      line={line}
      look={look}
      mate={change.mateGone ? undefined : mateOf(change.mateProjectId)}
      onLook={onLook}
      operation={{
        ...operation,
        press: (action) => {
          // A task can move on to another change. Keep the one the reader dropped in view.
          if (action.press === "drop") onConfirmDrop?.();
          return operation.press(action);
        },
      }}
      row={row}
      status={status}
      task={task}
      workAddress={{ work: workKey(selection), workApp: groupId }}
    />
  );
}

function AdmittedWorkDetail({
  change,
  detail,
  status,
  mate,
  operation,
  answer,
  releaseAction,
  mayRelease,
  onOpenBase,
  task,
  line,
  row,
  groupId,
  onBack,
  onLook,
  look: panelLook,
  workAddress,
  fromBoard,
}: DetailTarget &
  DetailLook & {
    readonly change: HqChange;
    readonly detail: ChangeMetadataResponse | undefined;
    readonly status: ReactNode;
    readonly mate: Mate;
    readonly operation: Press;
    readonly task: BoardRow | null;
    readonly workAddress: WorkSearch;
    readonly fromBoard: boolean;
    readonly line: WorkRowLineModel;
    readonly row?: AppWorkRow | undefined;
  }) {
  const { mateProjectId } = change;
  const navigate = useNavigate();
  const mainView = useMainView();
  const boardInSwitch =
    mainView?.view === "chat" && mainView.appId === groupId && mainView.canSwitch;
  const [releaseStep, setReleaseStep] = useState<MergedWorkStep>();
  const look = changeReviewLook(change, undefined);
  const session = useZeropsSessionOptional();
  const nameOf = useHqPersonNames(session?.activeOrganization?.id);
  const hqAddress = useOfficialHq()?.address;
  const person = useHqProjectPerson(mateProjectId);
  const runSource = useRunVersionSource(mateProjectId);
  const conversation = useMateConversationOffers(runSource.environmentId ?? null, person?.entry);
  const askMate = useAskMate();
  const workThread = resolveThreadRouteRef({
    environmentId: row?.conversationEnvironmentId ?? runSource.environmentId,
    threadId: row?.conversationId,
  });
  const recover = useChangeWorkRecovery(change, row, runSource.environmentId);
  const openConversation = useWorkConversation(task?.route ?? null, workAddress, workThread);
  const application = useApplicationPlaces(groupId);
  const draftModes = useWorkDraftModes(groupId);
  const { addresses, read } = useApplicationAddresses(groupId, application);
  const placement = useChangePlacement(groupId, mateProjectId);
  const liveTag = change.work?.stands?.liveIn ?? undefined;
  const livePlace =
    liveTag === undefined
      ? undefined
      : application.places.find(
          (place) => place.kind === "production" && place.addressVersion?.release === liveTag,
        );
  const domain = useProductionDomain(
    change.work?.state === "live" && application.flow !== undefined
      ? productionProjectOf(application.flow.environments)
      : undefined,
  );
  const mateName = mate?.name ?? "the Mate";
  const mine = person?.mine === true;
  const canAskMate = mine && conversation.write && mate !== undefined && change.mateGone !== true;
  const previewSource = usePreviewWindowSource();
  const run = useWorkVersionRun(change, runSource, session?.user?.id, panelLook?.runRequest);
  const flow = application.flow;
  const stage = workStageStanding(flow, change, row, answer);
  const setup = putLiveOf(useAtomValue(applicationOperationAtom(groupId)));
  const setupTag = setup.kind === "going" ? answer?.release.tag : undefined;
  const rollout = flow?.environmentInputs.find(({ tier }) => tier === "production")?.release;
  const failure =
    row?.failed.includes("release") && flow !== undefined
      ? releaseFailureOf({
          releases: flow.releases,
          environmentInputs: flow.environmentInputs,
          stalled: flow.release.stalled,
        })
      : undefined;
  const tag = answer?.release.inFlight ?? setupTag ?? failure?.tag;
  const tagged = tag == null ? undefined : flow?.releases.find((release) => release.tag === tag);
  const actor =
    tag == null
      ? undefined
      : rollout?.tag === tag
        ? (rollout.requestedBy ?? tagged?.by)
        : tagged?.by;
  const target = flow?.release.releaseTarget?.target;
  const stepApp: WorkStepApp = {
    name: application.groupName,
    answer,
    releaseAction,
    mayRelease,
    gitProductionBranch: target?.kind === "git" ? target.branch : undefined,
    domain: domain?.evidence,
    ...(tag == null
      ? {}
      : {
          releaseRun: {
            tag,
            actor: actor === undefined ? undefined : nameOf(actor),
            mine: actor !== undefined && actor === session?.user?.id,
            failure: failure?.tag === tag ? (failure.error ?? "The release stopped.") : undefined,
            first: setupTag === tag || (answer?.live === null && target?.kind === "zerops"),
            step:
              setup.kind === "going" && tag === setupTag
                ? setup.releasing
                  ? 2
                  : 1
                : answer?.release.inFlight === tag && target?.kind === "zerops"
                  ? rollout?.tag === tag
                    ? 2
                    : 1
                  : undefined,
          },
        }),
  };
  const stageTarget =
    stage?.kind === "ahead"
      ? application.flow?.ladder.mainStages.find(({ id }) => id === stage.place)?.target
      : undefined;
  const deployedPlace =
    stageTarget?.kind === "zerops"
      ? application.places.find(({ projectId }) => projectId === stageTarget.projectId)
      : livePlace;
  const deployedAddress = deployedPlace === undefined ? undefined : placeLineAddress(deployedPlace);
  const location = previewWindowLocation(groupId, deployedAddress?.host, previewSource, {
    repository: change.repo,
    number: change.number,
  });

  if (releaseStep !== undefined) {
    const back = () => setReleaseStep(undefined);
    return (
      <MergedStep
        backLabel={`#${change.number}`}
        groupId={groupId}
        onBack={back}
        onClose={onBack}
        onLive={back}
        step={releaseStep}
        workKey={changeWorkKey(change.repo, change.number)}
      />
    );
  }
  return (
    <WorkDetailView
      addresses={addresses}
      change={change}
      onRecover={recover}
      openInChat={fromBoard && conversation.read ? openConversation : undefined}
      links={{
        ask: canAskMate
          ? (prompt) =>
              askMate(mateProjectId, prompt, {
                branch: change.branch,
                repositoryUrl:
                  hqAddress === undefined ? undefined : repoUrl(hqAddress, groupId, change.repo),
                send: false,
                about: {
                  kind: "change",
                  repo: change.repo,
                  number: change.number,
                  ...(look.head === null ? {} : { head: look.head }),
                },
                work: workAddress,
              })
          : undefined,
        conversation: fromBoard || mine || !conversation.read ? undefined : openConversation,
      }}
      deployedAddress={deployedAddress}
      domain={domain}
      draftModes={draftModes}
      productionSince={
        row?.liveAt ?? (livePlace === undefined ? undefined : application.productionSince)
      }
      stage={stage}
      mate={mate}
      onBack={onBack}
      operation={operation}
      line={line}
      app={stepApp}
      onOpenBase={onOpenBase}
      onBoard={boardInSwitch ? undefined : () => void navigate(projectBoardLocation(groupId))}
      onRelease={setReleaseStep}
      onPlaces={() =>
        void navigate({
          to: "/group/$groupId/flow",
          params: { groupId },
          search: { setup: "places" },
        })
      }
      row={row}
      placement={placement}
      preview={{
        location: {
          ...location,
          ...(run.request === undefined ? {} : { state: { previewRunRequest: run.request } }),
        },
        read,
        version: run.version,
        onBack: panelLook?.back,
        onOpen: (request = run.request) => onLook(request),
        onStart: run.start,
        onStop: run.stop,
        stopping: run.stopping,
      }}
      reader={{
        mateName,
        userId: session?.user?.id,
        person: nameOf,
      }}
      sections={
        detail === undefined ? (
          status
        ) : (
          <WorkReviewSections
            detail={{ ...detail, change }}
            hqAddress={hqAddress}
            mateName={mateName}
            nameOf={nameOf}
            onBack={onBack}
            task={task}
            viewerId={session?.user?.id}
          />
        )
      }
    />
  );
}

function WorkReviewSections({
  detail,
  hqAddress,
  mateName,
  nameOf,
  onBack,
  task,
  viewerId,
}: {
  readonly detail: ChangeMetadataResponse;
  readonly hqAddress: string | undefined;
  readonly mateName: string;
  readonly nameOf: StandingReader["person"];
  readonly onBack: () => void;
  readonly task: BoardRow | null;
  readonly viewerId: string | undefined;
}) {
  const { change } = detail;
  const look = changeReviewLook(change, undefined);
  const review = useChangeReviewSections(detail, look);
  const comments = useChangeDiscussion({
    appId: change.appId,
    repo: change.repo,
    number: change.number,
  });
  return (
    <ChangeReviewView
      {...review}
      brief={
        look.draft && change.standing.draft?.kind === "working"
          ? (task?.brief ?? undefined)
          : undefined
      }
      comments={comments}
      detail={detail}
      frame="panel"
      hqAddress={hqAddress}
      mateName={mateName}
      nameOf={nameOf}
      onClose={onBack}
      panelHeader={null}
      viewerId={viewerId}
    />
  );
}

interface WorkDetailViewProps {
  readonly change: HqChange;
  readonly sections: ReactNode;
  readonly stage?: StageStanding | undefined;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly reader: Omit<StandingReader, "clock">;
  readonly placement?: ChangeWorkBarInput["placement"];
  readonly deployedAddress?: AppAddress | undefined;
  readonly domain?: ProductionDomain | undefined;
  readonly productionSince?: string | undefined;
  readonly mate: Mate;
  readonly line: WorkRowLineModel;
  readonly app?: WorkStepApp | undefined;
  readonly onRelease?: ((step: MergedWorkStep) => void) | undefined;
  readonly onBoard?: (() => void) | undefined;
  readonly onPlaces?: (() => void) | undefined;
  readonly onOpenBase?: ((repo: string, number: number) => void) | undefined;
  readonly row?: AppWorkRow | undefined;
  readonly preview: {
    readonly location: PreviewLocation;
    readonly read: AppAddressesRead;
    readonly version: WorkVersionRun;
    readonly onBack?: (() => void) | undefined;
    readonly onOpen: (request?: PreviewRunRequest) => void;
    readonly onStart: () => PreviewRunRequest | undefined;
    readonly onStop?: ((runId: string) => void) | undefined;
    readonly stopping?: boolean | undefined;
  };
  readonly links: {
    readonly ask?: ((prompt: string) => void) | undefined;
    readonly conversation?: (() => void) | undefined;
  };
  readonly operation: Pick<Press, "blocked" | "press" | "reason" | "request" | "reread" | "retry">;
  readonly draftModes?: WorkDraftModes;
  readonly onBack: () => void;
  readonly openInChat?: (() => void) | undefined;
  readonly onRecover?: ReturnType<typeof useChangeWorkRecovery>;
}

export function WorkDetailView({
  change,
  deployedAddress,
  domain,
  draftModes,
  productionSince,
  sections,
  stage: stageStanding,
  addresses,
  reader,
  placement,
  mate,
  line,
  app,
  row,
  preview,
  onRelease,
  onPlaces,
  onBoard,
  onOpenBase,
  links,
  operation,
  onBack,
  onRecover,
  openInChat,
}: WorkDetailViewProps) {
  const look = changeReviewLook(change, undefined);
  const [drop, setDrop] = useState<ChangeWrite | null>(null);
  const [domainOpen, setDomainOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const narrow = useMediaQuery("max-sm");
  const now = useNowMs(look.row?.phraseKey === "dropped-in-mate");
  const deployed = change.work?.state === "merged" || change.work?.state === "live";
  const view: WorkPreviewWindow["view"] = deployed
    ? deployedAddress === undefined
      ? { kind: preview.read === "ready" ? "empty" : preview.read }
      : { kind: "running", target: deployedAddress }
    : workPreviewCopy(addresses, preview.read, change, look, preview.version);
  const { mateName } = reader;
  const title = row?.title ?? look.title;
  const live = (row?.state ?? change.work?.state) === "live";
  const step = workStep(
    {
      ...row,
      detail: change,
      stage: stageStanding,
      stageAddress: stageStanding?.kind === "ahead" ? deployedAddress : undefined,
      liveAddress: live ? deployedAddress : undefined,
      liveMoment: workMoment(productionSince),
      closedWhen: workDropMoment(change.closedAt, now),
      acceptedMoment: workMoment(row?.acceptedAt ?? change.acceptedVersion?.acceptedAt),
    },
    { ...app, ladder: placement?.ladder, draftModeHint: draftModes?.draftMode?.hint },
    { ...reader, canRecover: onRecover !== undefined, mayAskMate: links.ask !== undefined },
  );
  const { stage } = step;
  const place = stage === undefined || deployedAddress !== undefined ? workPlace(view) : null;
  const ask = links.ask;
  const showModes = step.hint === true && draftModes !== undefined;
  function press(intent: WorkBarIntent<ChangeWrite>) {
    if (intent.kind === "retry") {
      void operation.retry?.();
    } else {
      void operation.press(intent.action);
      if (intent.action.press === "merge" && showModes) draftModes.recordMerge();
    }
  }
  if (modeOpen && !showModes) setModeOpen(false);
  const modeStep =
    modeOpen && showModes ? (
      <WorkDraftModeStep
        mateName={mateName}
        modes={draftModes}
        onBack={() => setModeOpen(false)}
        page={narrow ? { label: `#${change.number}`, close: onBack } : undefined}
      />
    ) : undefined;
  if (narrow && modeStep !== undefined) return modeStep;
  if (drop !== null) {
    return (
      <WorkDropStep
        blocked={operation.blocked || !change.may.includes("drop")}
        number={change.number}
        onDrop={(action) => {
          setDrop(null);
          void operation.press(action);
        }}
        onKeep={() => setDrop(null)}
        work={{
          action: drop,
          change,
          title,
          mateName,
        }}
      />
    );
  }
  const liveTag = change.work?.stands?.liveIn ?? undefined;
  if (domainOpen && domain !== undefined) {
    return (
      <WorkDomainStep
        back={{ label: `#${change.number}`, press: () => setDomainOpen(false) }}
        domain={domain}
        onClose={onBack}
        release={liveTag === undefined ? undefined : { tag: liveTag, since: productionSince }}
      />
    );
  }
  const askToChange = look.open && ask !== undefined;
  const openMate = askToChange ? () => ask("") : links.conversation;
  const { reason, request, reread } = operation;
  const showNotice = reread !== undefined || (reason !== undefined && request === undefined);
  return (
    <WorkDetailFrame
      line={
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {mate?.tint === undefined ? null : (
            <MateFace shape={mate.shape} size={16} state="idle" tint={mate.tint} />
          )}
          <WorkRowLine {...line} activity={undefined} words={step.word || undefined} wordsWrap />
        </span>
      }
      link={
        openMate === undefined && openInChat === undefined ? null : (
          <Text className="flex flex-wrap justify-end gap-x-3" render={<p />} variant="description">
            {openInChat === undefined ? null : (
              <InlineButton onClick={openInChat}>Open in chat ›</InlineButton>
            )}
            {openMate === undefined ? null : (
              <InlineButton onClick={openMate}>
                {askToChange ? `Ask ${mateName} to change it` : "Open its conversation"}
              </InlineButton>
            )}
          </Text>
        )
      }
      number={change.number}
      onBack={onBack}
      page={
        preview.onBack === undefined ? undefined : (
          <PreviewFrame
            back={{ label: title, number: change.number, go: preview.onBack }}
            fullPage={deployed && deployedAddress === undefined ? undefined : preview.location}
            onStart={() => {
              const request = preview.onStart();
              if (request !== undefined) preview.onOpen(request);
            }}
            onStop={preview.onStop}
            size="panel"
            stopping={preview.stopping}
            title={title}
            view={view}
          />
        )
      }
      place={
        <>
          {stage?.link === "open" &&
          step.primary?.id !== "try-stage" &&
          deployedAddress !== undefined ? (
            <StageLinePress address={deployedAddress.url} groupId={undefined} stage={stage} />
          ) : null}
          <WorkPlace
            choice={place}
            fullPage={preview.location}
            onOpen={preview.onOpen}
            onStart={preview.onStart}
          />
        </>
      }
      title={title}
      bar={
        modeStep ?? (
          <>
            {showNotice ? (
              <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-2">
                {reason === undefined ? null : (
                  <Text className="min-w-0 wrap-anywhere" role="status" variant="error">
                    {reason}
                  </Text>
                )}
                {reread === undefined ? null : (
                  <InlineButton onClick={reread}>Read again</InlineButton>
                )}
              </div>
            ) : null}
            <ChangeWorkBar
              blocked={operation.blocked}
              change={change}
              detailLink={
                showModes || step.domain === "line" ? (
                  <>
                    {showModes ? (
                      <InlineButton onClick={() => setModeOpen(true)}>
                        {WORK_DRAFT_MODE_LINK}
                      </InlineButton>
                    ) : null}
                    {step.domain === "line" ? (
                      <ProductionDomainLink domain={domain} onOpen={() => setDomainOpen(true)} />
                    ) : null}
                  </>
                ) : undefined
              }
              onDrop={setDrop}
              onPress={press}
              onRecover={onRecover}
              onStep={(action) => {
                switch (action.kind) {
                  case "release":
                  case "put-live":
                    onRelease?.(action.kind);
                    break;
                  case "domain":
                    setDomainOpen(true);
                    break;
                  case "open":
                    window.open(action.url, "_blank", "noopener,noreferrer");
                    break;
                  case "open-base":
                    onOpenBase?.(action.repo, action.number);
                    break;
                  case "places":
                    onPlaces?.();
                    break;
                  case "board":
                    onBoard?.();
                    break;
                  case "keep-address":
                    onBack();
                    break;
                  case "prompt":
                    ask?.(action.prompt);
                    break;
                }
              }}
              placement={placement}
              reader={reader}
              step={
                onBoard === undefined
                  ? { ...step, menu: step.menu.filter(({ id }) => id !== "board") }
                  : step
              }
              row={row}
              request={request}
            />
          </>
        )
      }
    >
      {sections}
    </WorkDetailFrame>
  );
}
