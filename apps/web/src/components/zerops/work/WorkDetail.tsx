import { useAtomValue } from "@effect/atom-react";
import {
  buildWords,
  changeLiveRelease,
  changeStatus,
  displayChangeTitle,
  draftChatWorking,
  PHASE_WORDS,
  type AppAddress,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import { repoUrl, type ChangeMetadataResponse, type HqChange } from "@t3tools/shared/hqChanges";
import { useRouter } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { useEffect } from "react";

import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button, InlineButton } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PageHeader } from "~/components/ui/page-header";
import { Spinner } from "~/components/ui/spinner";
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
import { mateChatsWorkingAtom } from "~/zerops/mateActivityAtoms";
import { awaitMateConversation } from "~/zerops/mateOpening";
import {
  previewWindowLocation,
  usePreviewWindowSource,
  type PreviewRunRequest,
} from "~/zerops/previewWindowLocation";
import { useChangePlacement } from "~/zerops/projectFlows";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { useAskMate } from "~/zerops/useAskMate";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { useChangeDiscussion } from "~/zerops/useChangeDiscussion";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useChangeReleaseStanding } from "~/zerops/useReleaseStanding";
import { useRunVersionSource } from "~/zerops/useRunVersion";
import { useAppReleaseEnded } from "~/zerops/useZeropsChangeLandedEvents";
import { useHqPersonNames, useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { useTaskLife } from "../board/TaskLine";
import { whose } from "../board/taskLife.logic";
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
import type { BoardChangeItem, BoardRow } from "../projectAutomation/taskBoard.logic";
import { useChangeReviewRead, useChangeReviewSections } from "../review/reviewReads";
import { ChangeReviewView, type ChangeReviewViewProps } from "../review/ZeropsChangeReview";
import { placeLineAddress } from "../system/PlaceLine.logic";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { ChangeWorkBar } from "./WorkBar";
import { mergedWorkArrival, workTabAfterPress } from "./work.logic";
import type { ChangeWorkBarInput, ChangeWrite, WorkBarIntent } from "./workBar.logic";
import { formatWorkTime } from "./workTime";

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
  faceOf,
  onLook,
  look,
  ...target
}: DetailTarget &
  DetailLook & {
    readonly work: WorkReference;
    readonly row: BoardChangeItem | undefined;
    readonly mateOf: BoardChangeMateOf;
    readonly faceOf?: ((projectId: string) => BoardFace | undefined) | undefined;
  }) {
  const { groupId, tab, threadRef, onBack } = target;
  const { read, readAgain, changes, releaseChanges, releases } = useChangeReviewRead({
    appId: groupId,
    repo: work.repository,
    number: work.number,
  });
  const operation = useChangeReviewPress(read, readAgain);
  const release = useChangeReleaseStanding(groupId)(work);
  const task = row?.task ?? null;
  const taskId = task?.id;
  const published = changes?.find(
    ({ repo, number }) => repo === work.repository && number === work.number,
  );
  const standing =
    read.kind === "read"
      ? (published ?? read.detail.change)
      : read.kind === "reading"
        ? published
        : undefined;
  const next =
    standing === undefined ? undefined : workTabAfterPress(operation.acknowledged, standing, tab);
  const arrival = next === "stage" ? mergedWorkArrival(work, releaseChanges) : undefined;
  const merging = arrival === "waiting";
  useEffect(() => {
    if (standing === undefined || next === undefined || (next === "stage" && arrival !== "offered"))
      return;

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
          selected.repository !== standing.repo ||
          selected.number !== standing.number
    )
      return;

    store.openWork(threadRef, {
      groupId,
      tab: next,
      ...(next === "preview" && next !== tab ? { work } : {}),
      followed: true,
    });
  }, [arrival, groupId, next, standing, tab, taskId, threadRef, work]);

  if (read.kind === "reading" && published !== undefined) {
    return (
      <PendingWorkDetail
        {...target}
        change={published}
        merging={merging}
        mate={mateOf(published.mateProjectId)}
        liveReleases={releases}
        release={release}
        task={task}
      />
    );
  }

  if (read.kind !== "read") {
    return (
      <div className="h-full min-w-0 overflow-y-auto">
        <WorkHeading
          onBack={onBack}
          tab={tab}
          title={row === undefined ? work.repository : displayChangeTitle(row.change.pull)}
          number={work.number}
          owner={null}
          mate={undefined}
        />
        <div className="p-4">
          {read.kind === "reading" ? (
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
          )}
        </div>
      </div>
    );
  }

  return (
    <AdmittedWorkDetail
      {...target}
      detail={read.detail}
      mate={read.detail.change.mateGone ? undefined : mateOf(read.detail.change.mateProjectId)}
      merging={merging}
      operation={operation}
      liveReleases={releases}
      look={look}
      onLook={onLook}
      release={release}
      task={task}
      face={row?.task?.holder == null ? undefined : faceOf?.(row.task.holder.projectId)}
    />
  );
}

function workByline(
  change: HqChange,
  mate: Mate,
  task: BoardRow | null,
  person: ReturnType<typeof useHqProjectPerson>,
): string | null {
  if (mate === undefined || change.mateGone) return null;
  const owner = person?.owner?.called;
  const mateLine =
    (person?.mine ?? mate.mine) === true
      ? `your ${mate.name}`
      : owner === undefined
        ? mate.name
        : `${owner}’s ${mate.name}`;
  return (
    (task?.holder?.projectId === change.mateProjectId ? whose(task, mate.name) : null) ?? mateLine
  );
}

/** The app's current, reader-scoped record already says the title, owner and standing. */
function PendingWorkDetail({
  change,
  merging,
  liveReleases,
  mate,
  release,
  task,
  groupId,
  tab,
  onBack,
}: Omit<DetailTarget, "threadRef"> & {
  readonly change: HqChange;
  readonly merging: boolean;
  readonly liveReleases: Parameters<typeof changeLiveRelease>[1];
  readonly mate: Mate;
  readonly release: ChangeWorkBarInput["release"];
  readonly task: BoardRow | null;
}) {
  const session = useZeropsSessionOptional();
  const person = useHqProjectPerson(change.mateProjectId);
  const nameOf = useHqPersonNames(session?.activeOrganization?.id);
  const placement = useChangePlacement(groupId, change.mateProjectId);
  const ended = useAppReleaseEnded(groupId);
  const liveTag = changeLiveRelease(
    change,
    liveReleases,
    placement.environments,
    ended,
    release,
  )?.tag;
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <WorkHeading
          mate={mate}
          number={change.number}
          onBack={onBack}
          owner={workByline(change, mate, task, person)}
          tab={tab}
          title={changeReviewLook(change, undefined).title}
        />
        <div className="px-4 py-3">
          <Loading label="Work details" shape="lines" />
        </div>
      </div>
      <ChangeWorkBar
        blocked
        change={change}
        liveTag={liveTag}
        merging={merging}
        onPress={() => {}}
        placement={placement}
        reader={{
          mateName: mate?.name ?? "the Mate",
          userId: session?.user?.id,
          person: nameOf,
          clock: formatWorkTime,
        }}
        release={release}
      />
    </div>
  );
}

function AdmittedWorkDetail({
  detail,
  liveReleases,
  mate,
  merging,
  operation,
  release,
  task,
  face,
  groupId,
  tab,
  onBack,
  onLook,
  look: panelLook,
}: Omit<DetailTarget, "threadRef"> &
  DetailLook & {
    readonly detail: ChangeMetadataResponse;
    readonly liveReleases: Parameters<typeof changeLiveRelease>[1];
    readonly mate: Mate;
    readonly merging: boolean;
    readonly operation: Press;
    readonly release: ChangeWorkBarInput["release"];
    readonly task: BoardRow | null;
    readonly face: BoardFace | undefined;
  }) {
  const { change } = detail;
  const { mateProjectId } = change;
  const look = changeReviewLook(change, undefined);
  const review = useChangeReviewSections(detail, look);
  const comments = useChangeDiscussion({
    appId: groupId,
    repo: change.repo,
    number: change.number,
  });
  const session = useZeropsSessionOptional();
  const nameOf = useHqPersonNames(session?.activeOrganization?.id);
  const hqAddress = useOfficialHq()?.address;
  const person = useHqProjectPerson(mateProjectId);
  const runSource = useRunVersionSource(mateProjectId);
  const conversation = useMateConversationOffers(runSource.environmentId ?? null, person?.entry);
  const askMate = useAskMate();
  const { life } = useTaskLife(task, face, null);
  const workLines = useHqAppMateWork(groupId)[mateProjectId]?.work.lines;
  const conversationId = workLines?.find(
    (line) => line.repo === change.repo && line.change === change.number && line.kind !== "helper",
  )?.holder?.conversationId;
  const workThread = resolveThreadRouteRef({
    environmentId: runSource.environmentId ?? undefined,
    threadId: conversationId,
  });
  const openConversation = useWorkConversation(change, tab, task?.route ?? null, workThread);
  const chatsWorking = useAtomValue(mateChatsWorkingAtom(mateProjectId));
  const chatWorking = draftChatWorking(workLines, change.repo, change.number, (id) =>
    chatsWorking.has(id),
  );
  const application = useApplicationPlaces(groupId);
  const { addresses, read } = useApplicationAddresses(groupId, application);
  const placement = useChangePlacement(groupId, mateProjectId);
  const ended = useAppReleaseEnded(groupId);
  const liveTag = changeLiveRelease(
    change,
    liveReleases,
    placement.environments,
    ended,
    release,
  )?.tag;
  const livePlace =
    liveTag === undefined
      ? undefined
      : application.places.find(
          (place) => place.kind === "production" && place.addressVersion?.release === liveTag,
        );
  const mateName = mate?.name ?? "the Mate";
  const mine = person?.mine === true;
  const canAskMate = mine && conversation.write && mate !== undefined && look.open;
  const owner = workByline(change, mate, task, person);
  const previewSource = usePreviewWindowSource();
  const run = useWorkVersionRun(change, runSource, session?.user?.id, panelLook?.runRequest);
  const liveAddress = livePlace === undefined ? undefined : placeLineAddress(livePlace);
  const location = previewWindowLocation(groupId, liveAddress?.host, previewSource, {
    repository: change.repo,
    number: change.number,
  });

  return (
    <WorkDetailView
      addresses={addresses}
      detail={detail}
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
      liveAddress={liveAddress}
      liveTag={liveTag}
      mate={mate}
      merging={merging}
      onBack={onBack}
      operation={operation}
      owner={owner}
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
      release={release}
      review={{ ...review, comments, hqAddress }}
      tab={tab}
      task={task}
      working={tab === "draft" && (task === null ? chatWorking === true : life.pulse)}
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

function WorkHeading({
  tab,
  onBack,
  title,
  number,
  owner,
  mate,
}: {
  readonly tab: WorkTab;
  readonly onBack: () => void;
  readonly title: string;
  readonly number: number;
  readonly owner: string | null;
  readonly mate: Mate;
}) {
  return (
    <PageHeader
      count={`#${number}`}
      line={
        owner === null ? undefined : (
          <span className="inline-flex items-center gap-1.5">
            {mate?.tint === undefined ? null : (
              <MateFace shape={mate.shape} size={16} state="idle" tint={mate.tint} />
            )}
            {owner}
          </span>
        )
      }
      size="panel"
      title={title}
      trail={
        <Button className="-ms-1.5 self-start" onClick={onBack} size="sm" variant="ghost-muted">
          <ChevronLeft aria-hidden="true" />
          {PHASE_WORDS[tab]}
        </Button>
      }
    />
  );
}

interface WorkDetailViewProps {
  readonly tab: WorkTab;
  readonly detail: ChangeMetadataResponse;
  readonly review: Pick<
    ChangeReviewViewProps,
    | "code"
    | "comments"
    | "commits"
    | "commitsFold"
    | "diffs"
    | "files"
    | "hqAddress"
    | "onRetryCommits"
    | "pictures"
  >;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly reader: Omit<StandingReader, "clock">;
  readonly placement?: ChangeWorkBarInput["placement"];
  readonly release?: ChangeWorkBarInput["release"];
  readonly liveTag?: ChangeWorkBarInput["liveTag"];
  readonly liveAddress?: AppAddress | undefined;
  readonly mate: Mate;
  readonly merging?: boolean | undefined;
  readonly owner: string | null;
  readonly working: boolean;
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
  readonly task: Pick<BoardRow, "age" | "brief" | "worked"> | null;
  readonly links: {
    readonly ask?: (() => void) | undefined;
    readonly conversation?: (() => void) | undefined;
  };
  readonly operation: Pick<Press, "blocked" | "press" | "reason" | "request" | "reread" | "retry">;
  readonly onBack: () => void;
}

export function WorkDetailView({
  tab,
  detail,
  liveAddress,
  liveTag,
  review,
  addresses,
  reader,
  placement,
  release,
  mate,
  merging,
  owner,
  working,
  preview,
  task,
  links,
  operation,
  onBack,
}: WorkDetailViewProps) {
  const { change } = detail;
  const look = changeReviewLook(change, undefined);
  const view: WorkPreviewWindow["view"] =
    liveTag !== undefined || release === "live"
      ? liveAddress === undefined
        ? { kind: "empty" }
        : { kind: "running", target: liveAddress }
      : workPreviewCopy(addresses, preview.read, change, look, preview.version);
  const { mateName } = reader;
  const standingReader = { ...reader, clock: formatWorkTime };
  const status = changeStatus(change, standingReader, placement);
  const failure =
    status.build?.kind === "failed" && status.place === "preview"
      ? {
          title: status.failureLabel ?? "Did not pass",
          reason: buildWords({
            place: "preview",
            origin: change.previewBuild?.origin === "rebuild" ? "rebuild" : "accept",
            title: look.title,
            state: status.build,
          }).detail,
        }
      : undefined;
  const age = task?.worked ?? task?.age;
  function press(intent: WorkBarIntent<ChangeWrite>) {
    if (intent.kind === "retry") {
      void operation.retry?.();
    } else {
      void operation.press(intent.action);
    }
  }

  const header = (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div className="-mx-4 -mt-3">
        <WorkHeading
          mate={mate}
          number={change.number}
          onBack={onBack}
          owner={owner}
          tab={tab}
          title={look.title}
        />
      </div>
      {failure === undefined ? null : (
        <Alert role="status" surface="tint" variant="error">
          <AlertTitle>{failure.title}</AlertTitle>
          {failure.reason === "" ? null : <AlertDescription>{failure.reason}</AlertDescription>}
        </Alert>
      )}
      <PreviewFrame
        fullPage={preview.location}
        onOpen={preview.onOpen}
        onStart={preview.onStart}
        size="picture"
        work={view}
      />
      {working || links.ask !== undefined || links.conversation !== undefined ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {working ? (
            <Text className="inline-flex items-center gap-1.5" role="status" variant="meta">
              <Spinner aria-hidden="true" size="xs" tone="busy" />
              {mateName} works on it now{age ? ` · ${age}` : ""}
            </Text>
          ) : null}
          {links.ask !== undefined ? (
            <Text className="ms-auto" variant="label">
              <InlineButton onClick={links.ask}>Ask {mateName} to change it</InlineButton>
            </Text>
          ) : links.conversation === undefined ? null : (
            <InlineButton className="ms-auto" onClick={links.conversation}>
              Open its conversation
            </InlineButton>
          )}
        </div>
      ) : null}
    </div>
  );
  return (
    <div className="flex h-full min-h-0 flex-col">
      {preview.onBack === undefined ? (
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-3">
          <ChangeReviewView
            {...review}
            brief={
              look.draft && change.standing.draft?.kind === "working"
                ? (task?.brief ?? undefined)
                : undefined
            }
            detail={detail}
            frame="panel"
            mateName={mateName}
            nameOf={reader.person}
            onClose={onBack}
            panelHeader={header}
            viewerId={reader.userId}
          />
        </div>
      ) : (
        <PreviewFrame
          back={{ label: look.title, number: change.number, go: preview.onBack }}
          fullPage={preview.location}
          onStart={() => {
            const request = preview.onStart();
            if (request !== undefined) preview.onOpen(request);
          }}
          onStop={preview.onStop}
          size="panel"
          stopping={preview.stopping}
          title={look.title}
          view={view}
        />
      )}
      {operation.reread === undefined &&
      (operation.reason === undefined || operation.request !== undefined) ? null : (
        <div className="px-4 pb-2">
          {operation.reason === undefined ? null : (
            <Text role="status" variant="error">
              {operation.reason}
            </Text>
          )}
          {operation.reread === undefined ? null : (
            <InlineButton onClick={operation.reread}>Read again</InlineButton>
          )}
        </div>
      )}
      <ChangeWorkBar
        blocked={operation.blocked}
        change={change}
        liveTag={liveTag}
        merging={merging}
        onPress={press}
        placement={placement}
        reader={standingReader}
        release={release}
        request={operation.request}
      />
    </div>
  );
}
