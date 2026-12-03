import { operationProgress, type OperationProgress } from "@t3tools/client-runtime/data";
import { ConversationId } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { Atom } from "effect/reactivity";
import { useRef, useState } from "react";

import { toastManager } from "~/lib/toasts";
import { randomUUID } from "~/lib/utils";
import { useProjection } from "~/zerops/accountData";
import type { PreviewRunRequest } from "~/zerops/previewWindowLocation";
import { useRunVersionCommands, type useRunVersionSource } from "~/zerops/useRunVersion";
import { workVersionRun } from "./previewWindow.logic";

const UNKNOWN = Atom.make<OperationProgress>({ stage: "unknown" });

/** The copy feed owns the run. The initiating press carries only its operation identity. */
export function useWorkVersionRun(
  change: HqChange,
  { environmentId, runs, supported }: ReturnType<typeof useRunVersionSource>,
  viewerId: string | undefined,
  initialRequest?: PreviewRunRequest,
) {
  const commands = useRunVersionCommands();
  const [request, setRequest] = useState(initialRequest);
  const [stopping, setStopping] = useState(false);
  const sending = useRef(false);
  const progress = useProjection(operationProgress, request?.id ?? null, UNKNOWN);
  const version = workVersionRun(
    change,
    runs,
    supported,
    commands === undefined ? undefined : viewerId,
    request === undefined ? undefined : { ...request, progress },
  );
  const { target } = version;

  function start() {
    if (
      version.offer?.kind !== "start" ||
      version.launch?.kind === "waiting" ||
      sending.current ||
      commands === undefined ||
      viewerId === undefined ||
      environmentId === undefined ||
      target === undefined
    )
      return undefined;
    const request = { id: randomUUID(), version: target.version, builtTree: target.builtTree };
    sending.current = true;
    setRequest(request);
    // A run from the work bar is independent of the conversation used to reach it.
    void commands
      .start(environmentId, viewerId, {
        ...target,
        request: request.id,
        conversationId: ConversationId.make(request.id),
      })
      .then((answer) => {
        if (answer.kind === "unavailable") {
          toastManager.add({
            title: "Could not start the version",
            description: answer.reason,
            type: "error",
          });
        }
      })
      .finally(() => {
        sending.current = false;
      });
    return request;
  }

  function stop(runId: string) {
    if (commands === undefined || environmentId === undefined || stopping) return;
    setStopping(true);
    void commands
      .stop(environmentId, runId)
      .then((answer) => {
        const reason =
          answer.kind !== "answer"
            ? answer.reason
            : answer.value === null
              ? "This Mate could not find that version."
              : "refused" in answer.value
                ? answer.value.refused.message
                : undefined;
        if (reason !== undefined)
          toastManager.add({
            title: "Could not stop the version",
            description: reason,
            type: "error",
          });
      })
      .finally(() => setStopping(false));
  }

  return { request, version, start, stop, stopping };
}
