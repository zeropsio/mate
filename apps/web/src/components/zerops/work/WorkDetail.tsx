import type { AppWorkRow } from "@t3tools/client-runtime/data";
import {
  buildWords,
  changeStatus,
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
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";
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
import { ChangeReviewView, type ChangeReviewViewProps } from "../review/ZeropsChangeReview";
import { placeLineAddress } from "../system/PlaceLine.logic";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { ChangeWorkBar } from "./WorkBar";
import { workRowLine, type WorkRowLineModel } from "./work.logic";
import { WorkRowLine } from "./WorkRow";
import { workTab } from "~/zerops/workPhase";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardRows } from "../projectAutomation/TaskPanel";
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
  const line = row === undefined ? {} : workRowLine(row);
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

  if (read.kind === "reading" && published !== undefined) {
    return (
      <PendingWorkDetail
        {...target}
        change={{ ...published, ...(workVerdict === undefined ? {} : { work: workVerdict }) }}
        mate={mateOf(published.mateProjectId)}
        line={line}
      />
    );
  }

  if (read.kind !== "read") {
    return (
      <div className="h-full min-w-0 overflow-y-auto">
        <WorkHeading
          onBack={onBack}
          tab={tab}
          title={row?.title ?? work.repository}
          number={work.number}
          line={line}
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
      detail={{
        ...read.detail,
        change: {
          ...read.detail.change,
          ...(workVerdict === undefined ? {} : { work: workVerdict }),
        },
      }}
      mate={read.detail.change.mateGone ? undefined : mateOf(read.detail.change.mateProjectId)}
      operation={operation}
      look={look}
      onLook={onLook}
      task={task}
      line={line}
    />
  );
}

/** The app's current, reader-scoped record already says the title, owner and standing. */
function PendingWorkDetail({
  change,
  mate,
  line,
  groupId,
  tab,
  onBack,
}: Omit<DetailTarget, "threadRef"> & {
  readonly change: HqChange;
  readonly mate: Mate;
  readonly line: WorkRowLineModel;
}) {
  const session = useZeropsSessionOptional();
  const nameOf = useHqPersonNames(session?.activeOrganization?.id);
  const placement = useChangePlacement(groupId, change.mateProjectId);
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <WorkHeading
          mate={mate}
          number={change.number}
          onBack={onBack}
          line={line}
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
        onPress={() => {}}
        placement={placement}
        reader={{
          mateName: mate?.name ?? "the Mate",
          userId: session?.user?.id,
          person: nameOf,
          clock: formatWorkTime,
        }}
      />
    </div>
  );
}

function AdmittedWorkDetail({
  detail,
  mate,
  operation,
  task,
  line,
  groupId,
  tab,
  onBack,
  onLook,
  look: panelLook,
}: Omit<DetailTarget, "threadRef"> &
  DetailLook & {
    readonly detail: ChangeMetadataResponse;
    readonly mate: Mate;
    readonly operation: Press;
    readonly task: BoardRow | null;
    readonly line: WorkRowLineModel;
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
  const workLines = useHqAppMateWork(groupId)[mateProjectId]?.work.lines;
  const conversationId = workLines?.find(
    (line) => line.repo === change.repo && line.change === change.number && line.kind !== "helper",
  )?.holder?.conversationId;
  const workThread = resolveThreadRouteRef({
    environmentId: runSource.environmentId ?? undefined,
    threadId: conversationId,
  });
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
      mate={mate}
      onBack={onBack}
      operation={operation}
      line={line}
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
      review={{ ...review, comments, hqAddress }}
      tab={tab}
      task={task}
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
  line,
  mate,
}: {
  readonly tab: WorkTab;
  readonly onBack: () => void;
  readonly title: string;
  readonly number: number;
  readonly line: WorkRowLineModel;
  readonly mate: Mate;
}) {
  return (
    <PageHeader
      count={`#${number}`}
      line={
        Object.values(line).every((part) => part === undefined) ? undefined : (
          <span className="inline-flex items-center gap-1.5">
            {mate?.tint === undefined ? null : (
              <MateFace shape={mate.shape} size={16} state="idle" tint={mate.tint} />
            )}
            <WorkRowLine {...line} />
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
  readonly liveAddress?: AppAddress | undefined;
  readonly mate: Mate;
  readonly line: WorkRowLineModel;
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
  review,
  addresses,
  reader,
  placement,
  mate,
  line,
  preview,
  task,
  links,
  operation,
  onBack,
}: WorkDetailViewProps) {
  const { change } = detail;
  const look = changeReviewLook(change, undefined);
  const view: WorkPreviewWindow["view"] =
    change.work?.state === "live"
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
          line={line}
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
      {links.ask !== undefined || links.conversation !== undefined ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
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
        onPress={press}
        placement={placement}
        reader={standingReader}
        request={operation.request}
      />
    </div>
  );
}
