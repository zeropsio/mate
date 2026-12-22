/**
 * The Mate's work in this conversation that no Draft holds yet (`draftlessWorkCards`), under the
 * latest turn. While the Mate's turn runs, the change card (`ChangeCard`) per work line HQ reports,
 * At Draft and known by what exists before a Draft (`draftlessName`): under a taken task's
 * heading the task's title, else the latest request as the person's own words and its pictures
 * (`QuotedRequest`). Its head opens its side panel, the card expanded: a Board task's own sheet
 * where HQ names the task, else the sheet of the conversation's work (`DraftlessWorkSheet`), which
 * this row hands what it draws. Once the Mate stops, one quiet line says what its copy holds, with
 * Open a Draft sending the Mate that request (d_36d94324), and an open sheet says the same.
 * Dropping the work is asked of the Mate in words.
 */
import { useNowMs } from "~/zerops/useNowMs";
import { PROCESS_STEP_WORDS, WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type {
  ProcessMate,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { draftlessWorkCards } from "@t3tools/client-runtime/zerops/work/workCard";
import { draftlessName, type DraftlessName } from "@t3tools/client-runtime/zerops/work/workTitle";
import { FileDiffIcon } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { useOpenReview, useReviewShows, type ReviewTarget } from "../../zerops/review";

import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useAskMate } from "../../zerops/useAskMate";
import { useHqPersonNames } from "../../zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { ChangeCard } from "../zerops/process/ChangeCard";
import type { QuotedRequestPictures } from "../zerops/process/QuotedRequest";
import { NoticeLine } from "./ConversationRows";
import { openCodeChanges, useDraftlessPanelFeed, type DraftlessPanelRead } from "./draftlessPanel";
import { draftlessSheetTarget } from "./draftlessSheet.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { useChatDraftlessWork, useRunMate } from "./runResultFacts";
import { TEXT_EDGE_OUT } from "./runTray";
import { cn } from "~/lib/utils";

export function DraftlessWorkRow({
  row: draftless,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "draftless-work" }>;
}) {
  const { row, environmentId, projectId, groupId } = useRunMate();
  const threadId = row?.threadRef?.threadId;
  const lines = useChatDraftlessWork(projectId, threadId);
  const session = useZeropsSessionOptional();
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const askMate = useAskMate();
  const now = useNowMs(false);
  const speaker = row?.speaker;
  // A taken task's work is called by the task, never by the first line of its brief.
  const ofTask = draftless.ofTask;
  const name = useMemo(
    () => draftlessName(draftless.request.words, ofTask?.title, draftless.request.pictures),
    [ofTask?.title, draftless.request],
  );
  // Its pictures, read from its Mate's own store.
  const pictures = useMemo(
    (): QuotedRequestPictures | undefined =>
      name.pictures === undefined || environmentId === null
        ? undefined
        : { ...name.pictures, environmentId },
    [environmentId, name.pictures],
  );
  const title = name.words;
  const timestampFormat = row?.timestampFormat ?? "locale";
  const userId = session?.user?.id;
  const you = useMemo(
    () => ({
      id: userId ?? "",
      name: (userId === undefined ? undefined : person(userId)) ?? "You",
    }),
    [person, userId],
  );
  const mate = useMemo<ProcessMate>(
    () => ({
      id: projectId ?? speaker?.name ?? "",
      name: speaker?.name ?? "",
      tint: speaker?.tint ?? "slate",
      shape: speaker?.shape,
    }),
    [projectId, speaker],
  );
  const work = useMemo(
    () =>
      threadId === undefined
        ? null
        : draftlessWorkCards({
            mate,
            owner: you,
            lines,
            conversationId: threadId,
            title,
            running: draftless.running,
          }),
    [draftless.running, lines, mate, threadId, title, you],
  );
  const reader = useMemo<ProcessReader>(
    () => ({ person: you, now, clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat) }),
    [now, timestampFormat, you],
  );
  const conversation = row?.threadRef ?? null;
  // The sheet each copy's card opens (`draftlessSheetTarget`).
  const targets = useMemo(
    () =>
      lines.map((line) =>
        draftlessSheetTarget({
          taskId: ofTask?.taskId ?? null,
          groupId,
          conversation: row?.routeThreadKey ?? "",
          copy: line,
        }),
      ),
    [groupId, lines, ofTask?.taskId, row?.routeThreadKey],
  );
  const openDraft = useCallback(
    () => askMate(projectId, WORK_CARD_WORDS.openDraftAsk(title), { threadId }),
    [askMate, projectId, threadId, title],
  );
  // What each copy's side panel draws, while the Mate works on it and once it stopped: the row
  // hands it over, so the panel never says more than the conversation does.
  const reads = useMemo(
    () =>
      lines.flatMap((line, index): ReadonlyArray<readonly [string, DraftlessPanelRead]> => {
        const target = targets[index];
        if (target?.kind !== "making") return [];
        const { repo, host, branch } = line;
        const made =
          work?.kind !== "working"
            ? undefined
            : work.cards.find((card) => card.line === line)?.card.process;
        return [
          [
            target.key,
            {
              name,
              pictures,
              mate,
              process: made ?? null,
              reader,
              app: repo,
              held: { files: line.unsaved, commits: line.unpushed },
              copy: { repo, host, branch },
              mateProjectId: projectId,
              groupId,
              onOpenCode: conversation === null ? undefined : () => openCodeChanges(conversation),
              onOpenDraft: openDraft,
            },
          ],
        ];
      }),
    [
      conversation,
      groupId,
      lines,
      mate,
      name,
      openDraft,
      pictures,
      projectId,
      reader,
      targets,
      work,
    ],
  );
  useDraftlessPanelFeed(reads);
  if (work === null) return null;
  if (work.kind === "left")
    return (
      <DraftlessLeftLine
        commits={work.commits}
        files={work.files}
        id={draftless.id}
        mate={mate.name}
        onOpenDraft={openDraft}
      />
    );
  return (
    <div className={cn(TEXT_EDGE_OUT, "grid gap-3")}>
      {work.cards.map(({ line, card }) => {
        const target = targets[lines.indexOf(line)];
        return target === undefined ? null : (
          <DraftlessCard
            key={`${line.repo}:${line.host}:${line.branch}`}
            knownBy={name.kind}
            pictures={pictures}
            process={card.process}
            reader={reader}
            repo={line.repo}
            target={target}
            title={title}
          />
        );
      })}
    </div>
  );
}

/** Work the Mate stopped on with no Draft: what its copy holds, one quiet line with Open a Draft. */
export function DraftlessLeftLine({
  id,
  files,
  commits,
  mate,
  onOpenDraft,
}: {
  readonly id: string;
  readonly files: number;
  readonly commits: number;
  readonly mate: string;
  readonly onOpenDraft: () => void;
}) {
  return (
    <NoticeLine
      notice={{
        id,
        icon: <FileDiffIcon />,
        words: (
          <>
            <strong>{WORK_CARD_WORDS.leftHeld(files, commits)}</strong>
            {WORK_CARD_WORDS.leftWhere(mate)}
          </>
        ),
        action: { label: PROCESS_STEP_WORDS.openDraft, onAction: onOpenDraft },
      }}
    />
  );
}

const nothing = () => {};

/**
 * Work with no Draft yet as its change card: no number, no press of its own; it folds by hand, and
 * its head opens its side panel.
 */
function DraftlessCard({
  process,
  reader,
  repo,
  title,
  knownBy,
  pictures,
  target,
}: {
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  /** Its repository, which its path's tips name as its application. */
  readonly repo: string;
  readonly title: string;
  readonly knownBy: DraftlessName["kind"];
  readonly pictures: QuotedRequestPictures | undefined;
  readonly target: ReviewTarget;
}) {
  const [minimised, setMinimised] = useState(false);
  const openReview = useOpenReview();
  const picked = useReviewShows(target);
  const facts = useMemo(() => ({ app: repo }), [repo]);
  return (
    <ChangeCard
      facts={facts}
      knownBy={knownBy}
      minimised={minimised}
      pictures={pictures}
      number={undefined}
      onMinimised={setMinimised}
      onOpen={() => openReview(target)}
      onPress={nothing}
      picked={picked}
      process={process}
      reader={reader}
      title={title}
    />
  );
}
