import { useState, type ReactNode } from "react";
import type { KeptGitQuestionView } from "@t3tools/client-runtime/data";
import { CHANGED_SINCE_SEEN } from "@t3tools/client-runtime/zerops/hq";
import { useAccountOrgId } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { captureAccountLifetime } from "~/zerops/accountLifetime";
import { submitHqAppWrite } from "~/zerops/hqAppWrite";
import { Button } from "../ui/button";
import { Failure } from "../ui/failure";
import { Text } from "../ui/text";
import { keptCodeConfirm } from "./KeptGitQuestions.logic";

/** Submit under the request identity and retry decision owned by the projection. */
export function useKeptCodeAnswer() {
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  return orgId === null || operations === null
    ? undefined
    : (view: KeptGitQuestionView, answer: "keep" | "delete") =>
        submitHqAppWrite(
          operations,
          {
            kind: "answer-kept-git",
            orgId,
            appId: view.question.appId,
            answer,
            seen: view.question.askedAt,
          },
          view.requestId,
        );
}

export function KeptCodeQuestion({
  view,
  answer,
  children,
}: {
  readonly view: KeptGitQuestionView;
  readonly answer?: ((answer: "keep" | "delete") => Promise<void>) | undefined;
  readonly children: (slots: {
    readonly presses: ReactNode;
    readonly lines: ReactNode;
  }) => ReactNode;
}) {
  // The question its confirm was opened for: one asked anew since is confirmed anew.
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const confirmDelete = confirmed === view.question.askedAt;
  const changed = confirmed !== null && !confirmDelete;
  const trouble = view.message ?? (changed ? CHANGED_SINCE_SEEN : null);
  const busy = view.pending;
  const send = async (choice: "keep" | "delete") => {
    if (busy || answer === undefined) return;
    const current = captureAccountLifetime();
    try {
      await answer(choice);
      if (current()) setConfirmed(null);
    } catch {
      // The question projection carries the operation's outcome.
    }
  };
  const presses = confirmDelete ? null : (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={busy || answer === undefined} onClick={() => void send("keep")}>
        Keep code
      </Button>
      <Button
        size="sm"
        variant="secondary"
        disabled={busy || answer === undefined}
        onClick={() => setConfirmed(view.question.askedAt)}
      >
        Delete code…
      </Button>
    </div>
  );
  const confirmation = confirmDelete ? keptCodeConfirm(view.question) : null;
  const lines = (
    <div
      className="flex min-w-0 flex-col gap-2 wrap-anywhere"
      data-zerops-surface="kept-code-question"
    >
      <Text variant="heading">{view.question.appName} has no places left. Keep its code?</Text>
      <Text variant="description">Kept code stays billed as storage until you delete it.</Text>
      {confirmation ? (
        <>
          <Text variant="description">{confirmation.prompt}</Text>
          {confirmation.items.length > 0 ? (
            <>
              <ul className="list-disc space-y-1 pl-5">
                {confirmation.items.map((item, index) => (
                  <Text key={index} variant="description" render={<li />}>
                    {item}
                  </Text>
                ))}
              </ul>
              <Text variant="description">{confirmation.closing}</Text>
            </>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirmed(null)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={busy || answer === undefined}
              onClick={() => void send("delete")}
            >
              Delete code
            </Button>
          </div>
        </>
      ) : null}
      {trouble ? <Failure size="line" cause={trouble} /> : null}
    </div>
  );
  return children({ presses, lines });
}
