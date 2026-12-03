import type { AppWorkRow } from "@t3tools/client-runtime/data";
import {
  WORK_PLACE_WORDS,
  type AppAddress,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import { repoUrl, type ChangeMetadataResponse, type HqChange } from "@t3tools/shared/hqChanges";
import { useRouter } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import {
  selectThreadRightPanelState,
  useRightPanelStore,
  type WorkReference,
  type WorkTab,
} from "~/rightPanelStore";
import { buildThreadRouteParams, resolveThreadRouteRef } from "~/threadRoutes";
import { useOfficialHq } from "~/zerops/accountHq";
import { useChangeReviewPress } from "~/zerops/changeActs";
import { awaitMateConversation } from "~/zerops/mateOpening";
import {
  previewWindowLocation,
  usePreviewWindowSource,
  type PreviewRunRequest,
} from "~/zerops/previewWindowLocation";
import { useChangePlacement } from "~/zerops/projectFlows";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { useAskMate } from "~/zerops/useAskMate";
import { useChangeDiscussion } from "~/zerops/useChangeDiscussion";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useRunVersionSource } from "~/zerops/useRunVersion";
import { useHqPersonNames, useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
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
import type { PlaceLine } from "../projects/projectCard.logic";
import { placeLineAddress } from "../system/PlaceLine.logic";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { ChangeWorkBar } from "./WorkBar";
import { WorkDetailFrame } from "./WorkDetailFrame";
import { workRowLine, type WorkRowLineModel } from "./work.logic";
import { WorkRowLine } from "./WorkRow";
import { WorkPlace } from "./WorkPlace";
import { workPlace } from "./workPlace.logic";
import { workTab } from "~/zerops/workPhase";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardRows } from "../projectAutomation/TaskPanel";
import type { ChangeWorkBarInput, ChangeWrite, WorkBarIntent } from "./workBar.logic";
import { useWorkRecovery } from "./useWorkRecovery";

type Mate = ReturnType<BoardChangeMateOf>;
type Press = ReturnType<typeof useChangeReviewPress>;

interface DetailTarget {
  readonly groupId: string;
  readonly threadRef: ScopedThreadRef;
  readonly tab: WorkTab;
  readonly onBack: () => void;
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
  mateOf,
  onLook,
  look,
  ...target
}: DetailTarget &
  DetailLook & {
    readonly work: WorkReference;
    readonly row: AppWorkRow | undefined;
    readonly mateOf: BoardChangeMateOf;
  }) {
  const { groupId, tab, threadRef, onBack } = target;
  const { read, readAgain, changes } = useChangeReviewRead({
    appId: groupId,
    repo: work.repository,
    number: work.number,
  });
  const operation = useChangeReviewPress(read, readAgain, groupId);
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
  const destination = workTab(workVerdict?.state);
  const pressed = operation.acknowledged !== undefined;
  const next =
    pressed && (destination !== tab || workVerdict?.state === "ended")
      ? (destination ?? (workVerdict?.state === "ended" ? tab : undefined))
      : undefined;
  useEffect(() => {
    if (next === undefined) return;

    const store = useRightPanelStore.getState();
    const panel = selectThreadRightPanelState(store.byThreadKey, threadRef);
    const active = panel.surfaces.find(({ id }) => id === panel.activeSurfaceId);
    if (
      !panel.isOpen ||
      active?.kind !== "work" ||
      active.groupId !== groupId ||
      active.work === undefined
    )
      return;
    const selected = active.work;
    if (
      "taskId" in selected
        ? selected.taskId !== taskId
        : active.tab !== tab ||
          selected.repository !== work.repository ||
          selected.number !== work.number
    )
      return;

    store.openWork(threadRef, {
      groupId,
      tab: next,
      ...(next === "preview" && next !== tab ? { work } : {}),
      followed: true,
    });
  }, [groupId, next, tab, taskId, threadRef, work]);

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
  if (change === undefined || read.kind === "gone") {
    return (
      <WorkDetailFrame
        line={<WorkRowLine {...line} />}
        number={work.number}
        onBack={onBack}
        tab={tab}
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
      line={line}
      look={look}
      mate={change.mateGone ? undefined : mateOf(change.mateProjectId)}
      onLook={onLook}
      operation={operation}
      row={row}
      status={status}
      task={task}
    />
  );
}

function AdmittedWorkDetail({
  change,
  detail,
  status,
  mate,
  operation,
  task,
  line,
  row,
  groupId,
  tab,
  onBack,
  onLook,
  look: panelLook,
}: Omit<DetailTarget, "threadRef"> &
  DetailLook & {
    readonly change: HqChange;
    readonly detail: ChangeMetadataResponse | undefined;
    readonly status: ReactNode;
    readonly mate: Mate;
    readonly operation: Press;
    readonly task: BoardRow | null;
    readonly line: WorkRowLineModel;
    readonly row?: AppWorkRow | undefined;
  }) {
  const { mateProjectId } = change;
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
  const recover = useWorkRecovery(
    change.mateGone
      ? undefined
      : {
          projectId: mateProjectId,
          title: look.title,
          threadId: row?.conversationId,
          environmentId: row?.conversationEnvironmentId ?? runSource.environmentId,
          change,
        },
  );
  const openConversation = useWorkConversation(change, tab, task?.route ?? null, workThread);
  const application = useApplicationPlaces(groupId);
  const { addresses, read } = useApplicationAddresses(groupId, application);
  const placement = useChangePlacement(groupId, mateProjectId);
  const liveTag = change.work?.stands?.liveIn ?? undefined;
  const livePlace =
    liveTag === undefined
      ? undefined
      : application.places.find(
          (place) => place.kind === "production" && place.addressVersion?.release === liveTag,
        );
  const mateName = mate?.name ?? "the Mate";
  const mine = person?.mine === true;
  const canAskMate = mine && conversation.write && mate !== undefined && look.open;
  const previewSource = usePreviewWindowSource();
  const run = useWorkVersionRun(change, runSource, session?.user?.id, panelLook?.runRequest);
  const stage =
    change.work?.state === "merged"
      ? application.places.find((place) => place.kind === "stage")
      : undefined;
  const deployedPlace =
    change.work?.stands?.stage === true && change.work.state === "merged" ? stage : livePlace;
  const deployedAddress = deployedPlace === undefined ? undefined : placeLineAddress(deployedPlace);
  const location = previewWindowLocation(groupId, deployedAddress?.host, previewSource, {
    repository: change.repo,
    number: change.number,
  });

  return (
    <WorkDetailView
      addresses={addresses}
      change={change}
      onRecover={recover}
      links={{
        ask: canAskMate
          ? () =>
              askMate(mateProjectId, "", {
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
                onOpenThread: (ref) => {
                  useRightPanelStore.getState().openWork(ref, {
                    groupId,
                    tab,
                    work: { repository: change.repo, number: change.number },
                  });
                },
              })
          : undefined,
        conversation: mine || !conversation.read ? undefined : openConversation,
      }}
      deployedAddress={deployedAddress}
      stage={stage}
      mate={mate}
      onBack={onBack}
      operation={operation}
      line={line}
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
      tab={tab}
    />
  );
}

function useWorkConversation(
  change: HqChange,
  tab: WorkTab,
  route: string | null,
  workThread: ScopedThreadRef | null,
) {
  const router = useRouter();
  const open = (thread: ScopedThreadRef) => {
    useRightPanelStore.getState().openWork(thread, {
      groupId: change.appId,
      tab,
      work: { repository: change.repo, number: change.number },
    });
  };
  if (route === null) {
    if (workThread === null) return undefined;
    return () => {
      open(workThread);
      void router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(workThread),
      });
    };
  }
  const { pathname, search } = new URL(route, DEFAULT_HOSTED_APP_URL);
  const [, door, id, rest] = pathname.split("/");
  if (!door || !id || rest !== undefined) return undefined;
  return () => {
    if (door === "mate") {
      const projectId = decodeURIComponent(id);
      awaitMateConversation(projectId, open);
      const task = new URLSearchParams(search).get("task");
      void router.navigate({
        to: "/mate/$projectId",
        params: { projectId },
        search: task === null ? {} : { task },
      });
    } else {
      const ref = resolveThreadRouteRef({
        environmentId: decodeURIComponent(door),
        threadId: decodeURIComponent(id),
      });
      if (ref === null) return;
      open(ref);
      void router.navigate({ href: route });
    }
  };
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
  readonly tab: WorkTab;
  readonly change: HqChange;
  readonly sections: ReactNode;
  readonly stage?: PlaceLine | undefined;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly reader: Omit<StandingReader, "clock">;
  readonly placement?: ChangeWorkBarInput["placement"];
  readonly deployedAddress?: AppAddress | undefined;
  readonly mate: Mate;
  readonly line: WorkRowLineModel;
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
    readonly ask?: (() => void) | undefined;
    readonly conversation?: (() => void) | undefined;
  };
  readonly operation: Pick<Press, "blocked" | "press" | "reason" | "request" | "reread" | "retry">;
  readonly onBack: () => void;
  readonly onRecover?: ReturnType<typeof useWorkRecovery>;
}

export function WorkDetailView({
  tab,
  change,
  deployedAddress,
  sections,
  stage,
  addresses,
  reader,
  placement,
  mate,
  line,
  row,
  preview,
  links,
  operation,
  onBack,
  onRecover,
}: WorkDetailViewProps) {
  const look = changeReviewLook(change, undefined);
  const deployed = change.work?.state === "merged" || change.work?.state === "live";
  const view: WorkPreviewWindow["view"] = deployed
    ? deployedAddress === undefined
      ? { kind: preview.read === "ready" ? "empty" : preview.read }
      : { kind: "running", target: deployedAddress }
    : workPreviewCopy(addresses, preview.read, change, look, preview.version);
  const { mateName } = reader;
  function press(intent: WorkBarIntent<ChangeWrite>) {
    if (intent.kind === "retry") {
      void operation.retry?.();
    } else {
      void operation.press(intent.action);
    }
  }

  const place =
    stage === undefined
      ? workPlace({ kind: "work", view })
      : workPlace({
          kind: "stage",
          stage: undefined,
          address: placeLineAddress(stage),
          carries: 0,
          liveTag: null,
        });
  const title = row?.title ?? look.title;
  const openMate = links.ask ?? links.conversation;
  const { reason, request, reread } = operation;
  const showNotice = reread !== undefined || (reason !== undefined && request === undefined);
  return (
    <WorkDetailFrame
      line={
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {mate?.tint === undefined ? null : (
            <MateFace shape={mate.shape} size={16} state="idle" tint={mate.tint} />
          )}
          <WorkRowLine {...line} />
        </span>
      }
      link={
        openMate === undefined ? null : (
          <Text className="justify-self-end" render={<p />} variant="description">
            <InlineButton onClick={openMate}>
              {links.ask === undefined ? "Open its conversation" : `Ask ${mateName} to change it`}
            </InlineButton>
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
        <WorkPlace
          choice={place}
          fullPage={preview.location}
          line={stage === undefined ? undefined : { place: stage, title: WORK_PLACE_WORDS.stage }}
          onOpen={preview.onOpen}
          onStart={preview.onStart}
        />
      }
      tab={tab}
      title={title}
      bar={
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
            onPress={press}
            onRecover={onRecover}
            placement={placement}
            reader={reader}
            row={row}
            request={request}
          />
        </>
      }
    >
      {sections}
    </WorkDetailFrame>
  );
}
