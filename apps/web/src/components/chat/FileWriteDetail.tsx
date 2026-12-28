/**
 * What a write or an edit wrote, under its row once opened (D9): a write's
 * content, an edit's new text — only what the agent itself wrote in the call,
 * from the thread's record, never read from disk. Each file's text stands in
 * the card's own item box, as every item's: whole in the log, nothing
 * scrolling inside; it grows only under the row, so nothing above it moves.
 * Each file says where it is and opens in the Files tab: inside the workspace
 * as any file there, outside it as the thread's newest write of it left it
 * (`threads.writtenFile`).
 */
import type { FileWrite } from "@t3tools/contracts";
import { Fragment, type ReactNode, use } from "react";

import { InlineButton } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { accountMemory } from "~/zerops/accountMemory";
import { useRightPanelStore } from "../../rightPanelStore";
import { threadFileWritesCommands } from "../../state/threadFileWritesCommands";
import { useAtomCommand } from "../../state/use-atom-command";
import { filesTarget, removedWords } from "./fileWrites.logic";
import { usePanelDraws } from "./conversationWatch";
import { TimelineRowCtx } from "./timelineContext";
import { useCallRecords, type CallRecordMemory } from "./useCallRecords";

const META = "text-line";

/** What each call wrote, by thread and call. */
const WRITTEN_KEPT = 200;
const written: CallRecordMemory<ReadonlyArray<FileWrite>> = accountMemory(WRITTEN_KEPT);

/** The writes of these calls, asked once their row opens. */
function useFileWrites(callIds: ReadonlyArray<string>) {
  const ask = useAtomCommand(threadFileWritesCommands.fileWrites, {
    label: "thread file writes",
    reportFailure: false,
  });
  return useCallRecords({
    memory: written,
    callIds,
    wanted: true,
    ask: async (ref, toolCallIds) => {
      const result = await ask({
        environmentId: ref.environmentId,
        input: { threadId: ref.threadId, toolCallIds: [...toolCallIds] },
      });
      return result._tag === "Success"
        ? new Map(result.value.calls.map((call) => [call.toolCallId, call.writes]))
        : null;
    },
  });
}

/**
 * What one call wrote in one file, as the agent wrote it: a write's content,
 * an edit's new text change by change — a change that only removed lines is
 * their count. Never the old text, nor the lines around a change.
 */
export function WrittenChanges({ write }: { readonly write: FileWrite }) {
  return (
    <div data-file-write={write.kind}>
      <pre className={cn("min-w-0 px-3 py-2 font-mono select-text", META)}>
        {write.changes.map((change, index) => (
          // Changes are drawn once, in the order the call made them.
          // eslint-disable-next-line react/no-array-index-key
          <Fragment key={index}>
            {index > 0 ? (
              <span aria-hidden="true" className="block select-none text-muted-foreground">
                ⋯
              </span>
            ) : null}
            {change.text.length > 0 ? (
              <span
                className={cn(
                  "block whitespace-pre-wrap break-words text-foreground/80",
                  write.kind === "edit" && "-mx-3 bg-success/8 px-3",
                )}
                data-change="wrote"
              >
                {change.text}
              </span>
            ) : (
              <span className="block font-sans text-muted-foreground" data-change="removed">
                {removedWords(change.removedLines)}
              </span>
            )}
          </Fragment>
        ))}
      </pre>
    </div>
  );
}

/** What the calls of one row wrote, a file each, once the row is opened. */
export function FileWriteDetail({
  callIds,
  box,
}: {
  readonly callIds: ReadonlyArray<string>;
  /**
   * The card's item box (`CappedBox`), as every item's text stands in: in the
   * log all of it, nothing scrolling inside; in the working row its height,
   * scrolling. `part` tells each file's box apart.
   */
  readonly box: (part: string, children: ReactNode) => ReactNode;
}) {
  const asked = useFileWrites(callIds);
  if (asked.state === "reading") return null;
  if (asked.state === "failed") {
    return <p className={cn(META, "text-muted-foreground")}>What it wrote could not be read.</p>;
  }
  const writes = callIds.flatMap((callId) => asked.byCall.get(callId) ?? []);
  return (
    <div className="grid min-w-0 gap-2" data-file-writes>
      {writes.map((write, index) => (
        // A call may write one file twice (a patch's two parts): by place, too.
        // eslint-disable-next-line react/no-array-index-key
        <section
          key={`${write.path}:${index}`}
          aria-label={write.path}
          className="grid min-w-0 gap-1"
        >
          <FileLine path={write.path} wrote />
          {box(`write:${index}`, <WrittenChanges write={write} />)}
          {write.truncated ? (
            <p className={cn(META, "text-muted-foreground")}>Cut here: it wrote more.</p>
          ) : null}
        </section>
      ))}
    </div>
  );
}

/**
 * Where a file is, and the press that opens it in the Files tab. Outside the workspace the tab
 * holds only what the thread itself wrote (`wrote`): any other file there is its path alone.
 */
export function FileLine({
  path,
  wrote = false,
}: {
  readonly path: string;
  readonly wrote?: boolean;
}) {
  const { threadRef, workspaceRoot, markdownCwd } = use(TimelineRowCtx);
  const opensInFiles = usePanelDraws({ kind: "file" });
  const target = filesTarget(path, workspaceRoot ?? markdownCwd ?? null);
  return (
    <div className={cn("flex min-w-0 items-baseline gap-3", META)}>
      <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">
        {target?.kind === "workspace" ? target.path : path}
      </span>
      {opensInFiles &&
      target !== null &&
      threadRef !== null &&
      (wrote || target.kind === "workspace") ? (
        <InlineButton
          data-open-in-files={target.kind}
          onClick={() => useRightPanelStore.getState().openFile(threadRef, target.path)}
          tone="muted"
        >
          Open in Files
        </InlineButton>
      ) : null}
    </div>
  );
}
