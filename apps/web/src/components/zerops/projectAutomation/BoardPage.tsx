/**
 * An application's Board on its own page, `/group/$groupId/board`: the project's pill standing on
 * the Board over it (`ProjectPagePill`), then the head, which, like the project page's, repeats neither
 * the way up nor the name the pill already gives: the team line (`TeamLine`), or the spend over
 * the task sources, and Task sources at its end. Task sources is a toggle in that place, a
 * segment that stands in the ink while pressed over its page (`?sub=sources`), where a second
 * press or Esc gives the lanes back (`sourcesToggle`). Then the whole Board (`ProjectAutomation`). The work picked in `?work=<Work key>` (HQ's: `t:<task>`, or
 * `c:<repo>:<n>` once it made a change in Mate) opens in its one sheet over the page (`WorkSheet`), which never moves for it:
 * the task's own before any change, the change's (the one the chat opens) after, so a link or reload
 * restores it. The page stands in the project page's column, centred at its width, so its head
 * stays where the project page's tabs were. Esc closes the sheet and gives the keyboard back to
 * its row.
 */
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import {
  boardRowsById,
  useBoardBlockers,
  useBoardHeadings,
  useBoardNeeds,
  useBoardTeam,
  useBoardWhose,
} from "~/zerops/useBoardRows";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { hqCreditUrl } from "~/zerops/hqCredit";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import type { Board, BoardChanges } from "@t3tools/client-runtime/data/projections/work";
import { UNREAD_REPOSITORIES, useMergedGate } from "~/zerops/projectDoor";
import { gateStepsView, mergedGateView } from "@t3tools/client-runtime/zerops/work/mergedGate";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";

import { liveVersions } from "@t3tools/client-runtime/zerops";
import { useNavigate } from "@tanstack/react-router";
import { changeWorkKey, taskWorkKey, workReference } from "@t3tools/shared/hqWork";

import { useProjectFlows } from "~/zerops/projectFlows";
import { useNowMs } from "~/zerops/useNowMs";
import { useOpenReview } from "~/zerops/review";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { ProjectPagePill } from "../ProjectPagePill";

import { Text } from "../../ui/text";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { ZeropsHostedFrame } from "../landing/ZeropsHostedFrame";
import { githubConnectLocation } from "../gitMirror.logic";
import { useReleaseOffer } from "../ZeropsReleaseVerb";
import type { BoardChangesView, BoardView } from "./boardView";
import { ProjectAutomation, useAppBoard, useSourcesChip } from "./ProjectAutomation";
import { SourceMark } from "./TaskSourcesPage";
import { Dot } from "../../ui/dot";
import { SpendMeterLine } from "./SpendMeterLine";
import { ShowingLine, TeamLine } from "../board/TeamLine";
import { BoardNeeds } from "../board/BoardNeeds";
import { AcceptAllDialog } from "../board/AcceptAllDialog";
import { useAcceptAll } from "~/zerops/useAcceptAll";
import { BoardBlockers } from "../board/BoardBlockers";
import { SOURCES_WORDS, type SourcesChip } from "./projectAutomation.logic";
import { sourcesToggle, type SourcesAt } from "./boardSearch";
import { useWorkSheetWide, WorkSheetCard, type ReviewWide } from "../review/WorkSheet";
import { ZeropsChangeReview } from "../review/ZeropsChangeReview";
import { TaskWorkSheet, type BoardChangeRef, type ChangeSheet } from "./TaskSheet";
import { taskSheetChange, unreadChangesWords } from "./taskBoard.logic";
import { useAppChanges } from "./useAppChanges";
import { useProjectName } from "~/zerops/projectDoor";
import { StatusPage } from "~/components/ui/status-page";

/** The one value of the head's Task sources segment. */
const SOURCES_VALUE = "sources";

/** The page's column: the project page's (`Page`'s `page` width less its gutters). */
const COLUMN = "max-w-[calc(var(--container-4xl)_-_3rem)]";

export function BoardPage({
  groupId,
  work,
  onWork,
  who,
  onWho,
  sources,
  onSources,
}: {
  readonly groupId: string;
  /** The work picked, by HQ's Work key, from the address; `null`: none. */
  readonly work: string | null;
  /** Picks a work, by its Work key, or none, in the address. */
  readonly onWork: (work: string | null) => void;
  /** The person whose rows the Board shows, by Zerops user id, from the address; `null`: everyone's. */
  readonly who: string | null;
  /** Shows one person's rows, or everyone's again (`null`), in the address. */
  readonly onWho: (who: string | null) => void;
  /** The Task sources page from the address, its form open for one kind; `null`: the Board. */
  readonly sources: SourcesAt;
  /** Opens the Task sources page, one kind's form on it, or the Board again (`null`). */
  readonly onSources: (next: SourcesAt) => void;
}) {
  const toggle = sourcesToggle(sources);
  const name = useProjectName(groupId);
  const appIds = useMemo(() => [groupId], [groupId]);
  const { flows, groupsRead } = useProjectFlows(appIds);
  const flow = flows.get(groupId);
  const orgId = useAccountOrgId();
  const { onGithub } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  const { board, onOpenMate } = useAppBoard(groupId);
  const team = useBoardTeam(groupId);
  const whose = useBoardWhose(groupId, who);
  const needs = useBoardNeeds(groupId);
  // The head's sources chip: one source by name, several by count and how many are down.
  const chip = useSourcesChip(groupId);
  // What the reader may do about the organization: its billing and its task sources.
  const session = useZeropsSession();
  const blockers = useBoardBlockers(
    groupId,
    mayReadBilling(session.activeOrganization?.roleCode),
    viewerOffers(session).automation,
  );
  // Each phase's heading; the Backlog's offers to add an automated Mate where the reader may, and
  // a phase's Accept all N… asks before it accepts the Drafts waiting on the reader.
  const acceptAll = useAcceptAll();
  const headings = useBoardHeadings(groupId, acceptAll.onPress);
  // One person's rows, while the address names one and their rows are in hand.
  const only = whose === null || whose === "reading" ? null : new Set(whose.keys);
  // The Merged gate's state, and the release's review and Put it live its presses open.
  const nowMs = useNowMs(false);
  const gate = mergedGateView(useMergedGate(groupId), nowMs);
  const release = useReleaseOffer(groupId, flow?.productionRelease);
  // Live's heading picks among the versions production ran, from the release history.
  const releases = flow?.releases;
  const versions = useMemo(
    () => (releases === undefined ? undefined : liveVersions(releases, nowMs)),
    [releases, nowMs],
  );
  const detail = useHqAppDetail(groupId);
  const openReview = useOpenReview();
  const navigate = useNavigate();
  const { sections, stages, mateOf } = useAppChanges(groupId, detail, board.faceOf);
  const picked = work === null ? null : workReference(work);
  // The picked work's sheet, over the page: each work opens at the right edge.
  const wide = useWorkSheetWide(work);
  const rows = boardRowsById(board.read.state === "known" ? board.read.board : null);
  // A change's key names the task that made it, where one did.
  const task =
    picked?.task ??
    (picked?.change == null
      ? null
      : ([...rows.values()].find(
          (row) =>
            taskSheetChange(row)?.repo === picked.change?.repo &&
            taskSheetChange(row)?.number === picked.change?.number,
        )?.id ?? null));
  const view: BoardView = {
    ...board,
    selected: task,
    // A task's key until it made a change in Mate; that change's from then on (HQ's Work key).
    onPick: (id) => {
      const row = rows.get(id);
      const made = row === undefined ? undefined : taskSheetChange(row);
      onWork(made === undefined ? taskWorkKey(id) : changeWorkKey(made.repo, made.number));
    },
    headings,
    ...(gate === null
      ? {}
      : {
          gate: {
            view: gate,
            ask: release.ask,
            acts: {
              release: release.onReview,
              log: release.onReview,
              ...(release.onAsk === undefined ? {} : { ask: release.onAsk }),
              ...(release.onPutLive === undefined ? {} : { setUp: release.onPutLive }),
            },
            steps: gateStepsView(flow?.productionRelease?.steps),
          },
        }),
    // Until HQ's navigation says the application, its releases and where its work ends are read.
    ...(flow === undefined && !groupsRead
      ? { versions: "reading" as const }
      : versions === undefined || versions.length === 0
        ? {}
        : { versions }),
  };
  const changes: BoardChangesView = {
    sections,
    stages,
    failure:
      flow?.changesFailure ?? detail.failure?.message ?? unreadChangesWords(detail.unreadChanges),
    mateOf,
    onOpenChange: ({ repository, number }, from) =>
      openReview({ kind: "change", groupId, repository, number }, { from }),
  };
  const pill = <ProjectPagePill groupId={groupId} page="board" projectName={name} />;
  // HQ refuses this project to the reader: the page says so, and draws no Board under it.
  if (detail.failure?.kind === "denied")
    return (
      <ZeropsHostedFrame pill={pill} width="full">
        <StatusPage data-board="denied" title="You can't open this Board">
          {detail.failure.message}
        </StatusPage>
      </ZeropsHostedFrame>
    );
  return (
    <ZeropsHostedFrame pill={pill} width="full">
      <BoardPageView
        board={view}
        wide={wide}
        line={
          // Over its task sources the head says the organization's spend; over the lanes, the team.
          sources !== null ? (
            view.spend === null ? undefined : (
              <SpendMeterLine spend={view.spend} />
            )
          ) : (
            <span className="flex min-w-0 flex-col gap-1">
              <TeamLine
                faceOf={view.faceOf}
                onOpenMate={onOpenMate}
                onWho={onWho}
                team={team}
                who={who}
              />
              {whose === null || whose === "reading" ? null : (
                <ShowingLine onShowAll={() => onWho(null)} whose={whose} />
              )}
            </span>
          )
        }
        list={
          <ProjectAutomation
            board={only === null ? view : { ...view, read: onlyRows(view.read, only) }}
            changes={
              only === null
                ? changes
                : { ...changes, sections: onlyChanges(changes.sections, only) }
            }
            groupId={groupId}
            name={name}
            onGithub={onGithub}
            sourcesPage={
              sources === null
                ? undefined
                : {
                    kind: sources.kind,
                    onKind: (kind) => onSources({ kind }),
                    onBoard: () => onSources(null),
                  }
            }
          />
        }
        blockers={
          sources === null ? (
            <BoardBlockers
              blockers={blockers}
              onAct={(act, target) => {
                if (act === "billing" && orgId !== null)
                  window.open(hqCreditUrl(orgId), "_blank", "noopener");
                else if (act === "sources") onSources({ kind: "discord" });
                else if (act === "github" && target.repo !== undefined)
                  void navigate(githubConnectLocation(groupId, target.repo));
                else if (act === "signin" && target.projectId !== undefined)
                  onOpenMate(target.projectId);
              }}
            />
          ) : undefined
        }
        needs={
          sources === null ? (
            <>
              <BoardNeeds needs={needs} onOpen={onWork} />
              <AcceptAllDialog
                onClose={acceptAll.onClose}
                onConfirm={acceptAll.onConfirm}
                state={acceptAll.state}
              />
            </>
          ) : undefined
        }
        actions={
          <span className="flex items-center gap-2">
            {/* A lone segment on its track; pressed, it stands in the ink,
                so the open sources page reads as the chosen one at a glance. */}
            <ToggleGroup
              onValueChange={() => onSources(toggle.next)}
              size="segmented-body"
              value={toggle.pressed ? [SOURCES_VALUE] : []}
              variant="inked"
            >
              <Toggle data-zerops-press="sources" value={SOURCES_VALUE}>
                <SourcesChipWords chip={chip} />
              </Toggle>
            </ToggleGroup>
          </span>
        }
        change={task === null && picked?.change != null ? picked.change : undefined}
        changeSheet={(change, close) => (
          <ZeropsChangeReview
            onClose={close}
            target={{
              kind: "change",
              groupId,
              repository: change.repo,
              number: change.number,
              builtMs: change.builtMs,
            }}
            titleId={undefined}
          />
        )}
        onClose={() => {
          onWork(null);
        }}
      />
    </ZeropsHostedFrame>
  );
}

/** The page drawn: its head, the list, and the picked work's sheet over it. */
export function BoardPageView({
  actions,
  line,
  blockers,
  needs,
  list,
  board,
  change,
  changeSheet,
  wide,
  onClose,
}: {
  /** The head's action: Task sources. New tasks are put from a Mate's chat. */
  readonly actions: ReactNode;
  /** The head's line: the team (`TeamLine`), or the spend over the task sources. */
  readonly line?: ReactNode;
  /** What stops the project's work (`BoardBlockers`), between the head and Needs you. */
  readonly blockers?: ReactNode;
  /** What waits on the reader here (`BoardNeeds`), between the blockers and the lanes. */
  readonly needs?: ReactNode;
  /** The Board's list with its task sources. */
  readonly list: ReactNode;
  readonly board: BoardView;
  /** A change picked that no task on the Board made. */
  readonly change?: BoardChangeRef | undefined;
  /**
   * A change in Mate as its sheet, the one the chat opens; absent where the page cannot read
   * changes (a harness), so a task's own sheet stands for it.
   */
  readonly changeSheet?: ChangeSheet | undefined;
  /** The sheet's width, its page's. */
  readonly wide: ReviewWide;
  readonly onClose: () => void;
}) {
  const rows = boardRowsById(board.read.state === "known" ? board.read.board : null);
  const row = board.selected == null ? undefined : rows.get(board.selected);
  const body = useRef<HTMLDivElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  // The row the sheet was opened from gets the keyboard back as it closes.
  const close = () => {
    const id = board.selected;
    onClose();
    if (id == null) return;
    requestAnimationFrame(() => {
      body.current
        ?.querySelector<HTMLElement>(`[data-zerops-task="${CSS.escape(id)}"] [role=option]`)
        ?.focus();
    });
  };
  useRevealPicked(body, row?.id);
  // The task's sheet is the one it opens as (`TaskWorkSheet`); a change no task made, its own.
  const made = row === undefined ? change : taskSheetChange(row);
  const sheetKey = made === undefined ? row?.id : `c:${made.repo}:${String(made.number)}`;
  const sheet =
    row !== undefined ? (
      <WorkSheetCard key={sheetKey} label={row.title} wide={wide}>
        <TaskWorkSheet
          board={board}
          changeSheet={changeSheet}
          headingRef={heading}
          onClose={close}
          row={row}
          rows={rows}
        />
      </WorkSheetCard>
    ) : change !== undefined && changeSheet !== undefined ? (
      <WorkSheetCard key={sheetKey} label="Change" wide={wide}>
        {changeSheet(change, close)}
      </WorkSheetCard>
    ) : null;
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [row?.id]);
  return (
    <div
      className="min-w-0"
      data-zerops-surface="board-page"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || sheet === null || event.defaultPrevented) return;
        // Escape in a field or a menu is theirs.
        if (
          event.target instanceof HTMLElement &&
          event.target.closest("input, textarea, [role=menu]")
        )
          return;
        event.preventDefault();
        close();
      }}
    >
      <div className={`mx-auto flex w-full min-w-0 flex-col gap-6 ${COLUMN}`}>
        <BoardPageHead actions={actions} line={line} />
        {blockers}
        {needs}
        <div className="flex min-w-0 flex-col" ref={body}>
          {list}
        </div>
      </div>
      {sheet}
    </div>
  );
}

/**
 * The Board's head under its pill: the team line, then the Board's actions at the line's end. No trail
 * and no title: the pill names the project and the Board, and its project part is the way up.
 */
/** The sources segment's words: the chip (`sourcesChip`), or *Task sources* while there is none. */
export function SourcesChipWords({ chip }: { readonly chip: SourcesChip | null }) {
  if (chip === null) return SOURCES_WORDS.name;
  return (
    <>
      {chip.kind === null ? null : <SourceMark kind={chip.kind} />}
      <span className="max-w-40 truncate">{chip.words}</span>
      <Dot tone={chip.down ? "danger" : "success"} />
    </>
  );
}

export function BoardPageHead({
  line,
  actions,
}: {
  /** The team line (`TeamLine`), or the spend over the task sources. */
  readonly line?: ReactNode;
  /** Task sources. */
  readonly actions: ReactNode;
}) {
  return (
    <div className="flex min-h-8 min-w-0 items-start gap-3">
      <Text className="min-w-0 flex-1" render={<div />} variant="description">
        {line}
      </Text>
      <div className="flex min-h-8 shrink-0 items-center gap-2">{actions}</div>
    </div>
  );
}

/** The picked task's row, brought into view once as the page opens at it (a link, a reload). */
function useRevealPicked(element: React.RefObject<HTMLElement | null>, id: string | undefined) {
  const revealed = useRef(false);
  useEffect(() => {
    if (revealed.current || id === undefined) return;
    revealed.current = true;
    element.current
      ?.querySelector<HTMLElement>(`[data-zerops-task="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [element, id]);
}

/** The Board's task rows `keys` names by their Work key: one person's (`boardWhose`). */
function onlyRows(read: BoardView["read"], keys: ReadonlySet<string>): BoardView["read"] {
  if (read.state !== "known") return read;
  const lanes = { ...read.board.lanes } as Record<keyof Board["lanes"], Board["lanes"]["queued"]>;
  for (const lane of Object.keys(lanes) as Array<keyof Board["lanes"]>)
    lanes[lane] = lanes[lane].filter((row) => keys.has(taskWorkKey(row.id)));
  return { state: "known", board: { ...read.board, lanes } };
}

/** The Board's change rows `keys` names by their Work key: one person's (`boardWhose`). */
function onlyChanges(
  sections: BoardChanges | "reading",
  keys: ReadonlySet<string>,
): BoardChanges | "reading" {
  if (sections === "reading") return sections;
  const theirs = (row: {
    readonly pull: { readonly repository: string; readonly number: number };
  }) => keys.has(changeWorkKey(row.pull.repository, row.pull.number));
  return {
    inProgress: sections.inProgress.filter(theirs),
    inReview: sections.inReview.filter(theirs),
    merged: sections.merged.filter(theirs),
  };
}
