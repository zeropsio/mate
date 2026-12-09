/**
 * The Mate's work in this conversation that no Draft holds yet (`draftlessWorkCards`), under the
 * latest turn. While the Mate's turn runs, the change card (`ChangeCard`) per work line HQ reports,
 * In progress with a dashed `#–` until its Mate saves it, titled by the latest request; under a
 * taken task's heading it is called by the task. Once the Mate stops, one quiet line says what its
 * copy holds, with Open a Draft sending the Mate that request (d_36d94324). Dropping the work is
 * asked of the Mate in words.
 */
import { PROCESS_STEP_WORDS, WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ProcessReader, WorkProcess } from "@t3tools/client-runtime/zerops/work/processSteps";
import { draftlessWorkCards } from "@t3tools/client-runtime/zerops/work/workCard";
import { FileDiffIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useAskMate } from "../../zerops/useAskMate";
import { useHqPersonNames } from "../../zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { ChangeCard } from "../zerops/process/ChangeCard";
import { NoticeLine } from "./ConversationRows";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { useChatDraftlessWork, useRunMate } from "./runResultFacts";
import { TEXT_EDGE_OUT } from "./runTray";
import { cn } from "~/lib/utils";

export function DraftlessWorkRow({
  row: draftless,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "draftless-work" }>;
}) {
  const { row, projectId } = useRunMate();
  const threadId = row?.threadRef?.threadId;
  const lines = useChatDraftlessWork(projectId, threadId);
  const session = useZeropsSessionOptional();
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const askMate = useAskMate();
  const [now] = useState(() => Date.now());
  const speaker = row?.speaker;
  // A taken task's work is called by the task, never by the first line of its brief.
  const title = draftless.chapterTitle ?? draftless.title;
  const timestampFormat = row?.timestampFormat ?? "locale";
  const userId = session?.user?.id;
  const you = useMemo(
    () => ({
      id: userId ?? "",
      name: (userId === undefined ? undefined : person(userId)) ?? "You",
    }),
    [person, userId],
  );
  const work = useMemo(
    () =>
      threadId === undefined
        ? null
        : draftlessWorkCards({
            mate: {
              id: projectId ?? speaker?.name ?? "",
              name: speaker?.name ?? "",
              tint: speaker?.tint ?? "slate",
              shape: speaker?.shape,
            },
            owner: you,
            lines,
            conversationId: threadId,
            place: draftless.chapterTitle === undefined ? "chat" : "chapter",
            title,
            running: draftless.running,
          }),
    [draftless.chapterTitle, draftless.running, lines, projectId, speaker, threadId, title, you],
  );
  const reader = useMemo<ProcessReader>(
    () => ({ person: you, now, clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat) }),
    [now, timestampFormat, you],
  );
  if (work === null) return null;
  if (work.kind === "left")
    return (
      <DraftlessLeftLine
        commits={work.commits}
        files={work.files}
        id={draftless.id}
        mate={speaker?.name ?? ""}
        onOpenDraft={() => askMate(projectId, WORK_CARD_WORDS.openDraftAsk(title), { threadId })}
      />
    );
  return (
    <div className={cn(TEXT_EDGE_OUT, "grid gap-3")}>
      {work.cards.map(({ line, card }) => (
        <DraftlessCard
          key={`${line.repo}:${line.host}:${line.branch}`}
          process={card.process}
          reader={reader}
          repo={line.repo}
          title={card.title}
        />
      ))}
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

/** Work with no Draft yet as its change card: no number, no press; it folds by hand. */
function DraftlessCard({
  process,
  reader,
  repo,
  title,
}: {
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly repo: string;
  readonly title: string;
}) {
  const [minimised, setMinimised] = useState(false);
  const facts = useMemo(() => ({ number: undefined, app: repo, production: undefined }), [repo]);
  return (
    <ChangeCard
      facts={facts}
      minimised={minimised}
      number={undefined}
      onMinimised={setMinimised}
      onOpen={nothing}
      onPress={nothing}
      process={process}
      reader={reader}
      title={title}
    />
  );
}
