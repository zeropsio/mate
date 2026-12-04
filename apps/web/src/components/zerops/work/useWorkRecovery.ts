import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { workOperationText } from "@t3tools/client-runtime/zerops/work/workStep";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { EnvironmentId } from "@t3tools/contracts";
import { repoUrl, type HqChange } from "@t3tools/shared/hqChanges";

import { useOfficialHq } from "~/zerops/accountHq";
import { fixRequestPrompt } from "~/zerops/fixRequest";
import { useAskMate } from "~/zerops/useAskMate";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";

import type { BoardRow } from "../projectAutomation/taskBoard.logic";
import { workRecoveryPress, type WorkRecovery } from "./workBar.logic";

interface RecoveryTarget {
  readonly projectId: string;
  readonly title: string;
  readonly threadId?: string | undefined;
  readonly environmentId?: EnvironmentId | undefined;
  readonly error?: string | undefined;
  readonly change?: Pick<HqChange, "appId" | "repo" | "number" | "branch"> | undefined;
}

/** Prepare a request in the affected Mate's conversation, using its existing write grant. */
export function useWorkRecovery(target: RecoveryTarget | undefined) {
  const person = useHqProjectPerson(target?.projectId ?? "");
  const { write } = useMateConversationOffers(target?.environmentId ?? null, person?.entry);
  const hqAddress = useOfficialHq()?.address;
  const askMate = useAskMate();
  if (!write || target === undefined) return undefined;
  return ({ failure }: WorkRecovery) => {
    const { change, error, projectId, threadId, title } = target;
    const prompt = fixRequestPrompt({
      what: `${workOperationText(failure, { failed: true })?.word ?? "Work stopped"} for “${title}”${change ? ` (${change.repo} #${change.number})` : ""}`,
      error,
      ask: failure === "task" ? "Try this task again." : "Find out why and fix the build.",
    });
    askMate(projectId, prompt, {
      send: false,
      threadId,
      branch: change?.branch,
      repositoryUrl:
        hqAddress === undefined || change === undefined
          ? undefined
          : repoUrl(hqAddress, change.appId, change.repo),
    });
  };
}

export function useChangeWorkRecovery(
  change: HqChange | undefined,
  row: AppWorkRow | undefined,
  environmentId: EnvironmentId | undefined,
) {
  return useWorkRecovery(
    change === undefined || change.mateGone
      ? undefined
      : {
          projectId: change.mateProjectId,
          title: changeReviewLook(change, undefined).title,
          threadId: row?.conversationId,
          environmentId: row?.conversationEnvironmentId ?? environmentId,
          change,
        },
  );
}

export function useTaskWorkRecovery(
  row: BoardRow | undefined,
  work: AppWorkRow | undefined,
  mateName: string | null,
) {
  const failure = work?.ask?.kind === "retry" ? "task" : (work?.failed[0] ?? row?.failure);
  const projectId = work?.mate ?? row?.holder?.projectId;
  const recover = useWorkRecovery(
    failure === undefined || projectId === undefined || row === undefined
      ? undefined
      : {
          projectId,
          title: work?.title ?? row.title,
          threadId: work?.conversationId,
          environmentId: work?.conversationEnvironmentId,
          error: row.why ?? undefined,
        },
  );
  const press = workRecoveryPress(work?.ask, failure, work?.holderName ?? mateName ?? "the Mate");
  if (press === undefined || recover === undefined) return { failure, press: undefined };
  const { action, ...button } = press;
  return { failure, press: { ...button, action: () => recover(action) } };
}
