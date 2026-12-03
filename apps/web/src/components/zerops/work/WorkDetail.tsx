import { useAtomValue } from "@effect/atom-react";
import {
  buildWords,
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
import { Link, useRouter } from "@tanstack/react-router";
import { ArrowUpRight, ChevronLeft } from "lucide-react";
import { useEffect, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button, InlineButton } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PageHeader } from "~/components/ui/page-header";
import { PictureFrame } from "~/components/ui/picture-frame";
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
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import { previewWindowLocation } from "~/zerops/previewWindowLocation";
import { useChangePlacement } from "~/zerops/projectFlows";
import { useAskMate } from "~/zerops/useAskMate";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { useChangeDiscussion } from "~/zerops/useChangeDiscussion";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useRunVersionSource } from "~/zerops/useRunVersion";
import { useHqPersonNames, useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { useTaskLife } from "../board/TaskLine";
import { whose } from "../board/taskLife.logic";
import { MateFace } from "../primitives";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { BoardChangeItem, BoardRow } from "../projectAutomation/taskBoard.logic";
import { useChangeReviewRead, useChangeReviewSections } from "../review/reviewReads";
import { ChangeReviewView, type ChangeReviewViewProps } from "../review/ZeropsChangeReview";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { ChangeWorkBar } from "./WorkBar";
import { workOpenOffer, workTabAfterPress } from "./work.logic";
import type { ChangeWorkBarInput, ChangeWrite, WorkBarIntent } from "./workBar.logic";

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

type Mate = ReturnType<BoardChangeMateOf>;
type Press = ReturnType<typeof useChangeReviewPress>;

interface DetailTarget {
  readonly groupId: string;
  readonly threadRef: ScopedThreadRef;
  readonly tab: WorkTab;
  readonly onBack: () => void;
}

export function WorkDetail({
  work,
  row,
  mateOf,
  faceOf,
  ...target
}: DetailTarget & {
  readonly work: WorkReference;
  readonly row: BoardChangeItem | undefined;
  readonly mateOf: BoardChangeMateOf;
  readonly faceOf?: ((projectId: string) => BoardFace | undefined) | undefined;
}) {
  const { groupId, tab, threadRef, onBack } = target;
  const { read, readAgain } = useChangeReviewRead({
    appId: groupId,
    repo: work.repository,
    number: work.number,
  });
  const operation = useChangeReviewPress(read, readAgain);
  const taskId = row?.task?.id;
  useEffect(() => {
    if (read.kind !== "read" || read.unavailable) return;
    const change = read.detail.change;
    const next = workTabAfterPress(operation.acknowledged, change, tab);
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
          selected.repository !== change.repo ||
          selected.number !== change.number
    )
      return;

    store.openWork(threadRef, {
      groupId,
      tab: next,
      ...(next === "preview" && next !== tab ? { work } : {}),
      followed: true,
    });
  }, [groupId, operation.acknowledged, read, tab, taskId, threadRef, work]);

  if (read.kind !== "read") {
    return (
      <div className="h-full overflow-y-auto">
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
            <Loading label="Work" shape="lines" />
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
      mate={mateOf(read.detail.change.mateProjectId)}
      operation={operation}
      task={row?.task ?? null}
      face={row?.task?.holder == null ? undefined : faceOf?.(row.task.holder.projectId)}
    />
  );
}

function AdmittedWorkDetail({
  detail,
  mate,
  operation,
  task,
  face,
  groupId,
  tab,
  onBack,
}: Omit<DetailTarget, "threadRef"> & {
  readonly detail: ChangeMetadataResponse;
  readonly mate: Mate;
  readonly operation: Press;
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
  const { addresses } = useApplicationAddresses(groupId, application);
  const placement = useChangePlacement(groupId, mateProjectId);
  const mateName = mate?.name ?? "Its Mate";
  const mine = person?.mine === true;
  const canAskMate = mine && conversation.write && change.mateGone !== true && look.open;
  const ownerName = person?.owner?.called;
  const owner =
    (task === null ? null : whose(task, mate?.name ?? null)) ??
    (mine ? `your ${mateName}` : ownerName === undefined ? mateName : `${ownerName}’s ${mateName}`);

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
      mate={mate}
      onBack={onBack}
      operation={operation}
      owner={owner}
      placement={placement}
      reader={{
        mateName,
        userId: session?.user?.id,
        person: nameOf,
        clock: (at) => CLOCK.format(new Date(at)),
      }}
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
  readonly reader: StandingReader;
  readonly placement?: ChangeWorkBarInput["placement"];
  readonly mate: Mate;
  readonly owner: string;
  readonly working: boolean;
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
  review,
  addresses,
  reader,
  placement,
  mate,
  owner,
  working,
  task,
  links,
  operation,
  onBack,
}: WorkDetailViewProps) {
  const { change } = detail;
  const look = changeReviewLook(change, undefined);
  const open = workOpenOffer(addresses, change, look);
  const { mateName } = reader;
  const status = changeStatus(change, reader, placement);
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
  const [confirmDrop, setConfirmDrop] = useState<ChangeWrite | null>(null);
  function press(intent: WorkBarIntent<ChangeWrite>) {
    if (intent.kind === "retry") {
      void operation.retry?.();
    } else if (intent.action.press === "drop") {
      setConfirmDrop(intent.action);
    } else {
      void operation.press(intent.action);
    }
  }

  const header = (
    <div className="grid gap-3">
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
      <WorkPicture
        address={open.kind === "open" ? open.address : undefined}
        groupId={change.appId}
        title={look.title}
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
            <InlineButton className="ms-auto" onClick={links.ask}>
              Ask {mateName} to change it…
            </InlineButton>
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
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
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
        reader={reader}
        request={operation.request}
      />
      <AlertDialog
        open={confirmDrop !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDrop(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Drop “{look.title}”?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>Its code is kept.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            <Button
              disabled={operation.blocked}
              variant="destructive"
              onClick={() => {
                if (confirmDrop === null) return;
                void operation.press(confirmDrop);
                setConfirmDrop(null);
              }}
            >
              Drop it
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}

function WorkPicture({
  address,
  groupId,
  title,
}: {
  readonly address: AppAddress | undefined;
  readonly groupId: string;
  readonly title: string;
}) {
  if (address === undefined) {
    return (
      <PictureFrame className="grid aspect-video place-items-center">
        <Text variant="meta">No picture yet</Text>
      </PictureFrame>
    );
  }
  const frame = previewFrameNavigation(address, 0);
  return (
    <PictureFrame className="aspect-video">
      <iframe
        className="pointer-events-none size-full"
        key={frame.key}
        referrerPolicy="no-referrer"
        sandbox={previewFrameSandbox(address.url)}
        src={frame.src}
        tabIndex={-1}
        title={title}
      />
      <Button
        className="absolute end-2 bottom-2"
        render={
          <Link
            {...previewWindowLocation(groupId, address.host)}
            rel="noreferrer"
            target="_blank"
          />
        }
        size="sm"
        variant="secondary"
      >
        Open
        <ArrowUpRight aria-hidden="true" />
      </Button>
    </PictureFrame>
  );
}
