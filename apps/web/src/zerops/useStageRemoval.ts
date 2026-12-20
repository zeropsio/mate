/**
 * A Zerops Stage's removal from its own page (`start-stage-removal`, mate-hq S17c): the Stage as HQ
 * holds it (its name, its HQ row and whether HQ created its project), its project's name from the
 * reader's list, and the one start this page makes, sent again with the same id until HQ shows it
 * failed. HQ runs it as `stage_removal` on the application; navigation then drops the Stage.
 */
import {
  appEnvironments,
  hqOperationOf,
  listedProject,
  operationFailureWords,
  type AppEnvironmentsRead,
} from "@t3tools/client-runtime/data";
import { failureWords } from "@t3tools/shared/failureWords";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useRef, useState } from "react";

import { randomUUID } from "~/lib/utils";

import { useAccountOrgId, useProjection } from "./accountData";
import { useAccountOperations } from "./accountOperations";
import { stageRemovalSaid, stageSaid } from "./stage.logic";
import { useEnvironmentOffers } from "./useAddEnvironment";
import { applicationOperationAtom } from "./useEnvironmentOperation";
import { writeTrouble } from "./zeropsWrite";

const NO_PROJECT = Atom.make(null);
const UNTOLD = Atom.make<AppEnvironmentsRead>({
  environments: undefined,
  unread: [],
  jobsWhole: false,
});

export interface StageRemovalFacts {
  readonly stage: Parameters<typeof stageRemovalSaid>[0];
  /** HQ is removing it, from this page's accepted start on until HQ shows that start failed. */
  readonly going: boolean;
  readonly sending: boolean;
  /** Why HQ refused the last press, said in the dialog under its press. */
  readonly refused: string | undefined;
  /** Why the removal HQ ran failed, said on the row. */
  readonly failed: string | undefined;
  readonly remove: () => void;
}

/**
 * The Stage in `projectId` of the application `appId`, removable here; none for another place.
 * `title` is the Stage as its page heads it: the dialog says and asks that name, while HQ is sent
 * its own environment name.
 */
export function useStageRemoval(
  appId: string,
  projectId: string | undefined,
  title: string,
): StageRemovalFacts | undefined {
  const orgId = useAccountOrgId();
  const read = useProjection(appEnvironments, orgId === null ? null : { orgId, appId }, UNTOLD);
  const operations = useAccountOperations();
  const operation = useAtomValue(applicationOperationAtom(appId));
  const offers = useEnvironmentOffers()(appId);
  const project = useProjection(
    listedProject,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NO_PROJECT,
  );
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const [started, setStarted] = useState<string | undefined>(undefined);
  // One id per start, sent again with the same body until HQ shows that start failed.
  const ids = useRef(new Map<string, string>());
  const input =
    projectId === undefined
      ? undefined
      : read.environments?.find(
          (entry) => entry.target.kind === "zerops" && entry.target.projectId === projectId,
        );
  if (orgId === null || input === undefined || input.tier !== "stage" || input.stage === undefined)
    return undefined;
  const environmentId = input.environmentId;
  // Who may add a Stage may remove one (S17c); a Stage HQ names no row of is not removed from here.
  const may = offers?.stage === true;
  if (environmentId === undefined || !may) return undefined;
  const name = input.name;
  const deleteProject = input.deleteProjectOnRemoval === true;
  const standing = hqOperationOf(operation, "stage_removal");
  const ours = started !== undefined && "id" in standing && standing.id === started;
  const failed =
    ours && operation?.failure !== undefined
      ? operationFailureWords(operation.failure, "stage_removal")
      : undefined;
  const attempt = `${environmentId}:${String(deleteProject)}`;
  const remove = () => {
    if (sending) return;
    const id = (failed === undefined ? ids.current.get(attempt) : undefined) ?? randomUUID();
    ids.current.set(attempt, id);
    setSending(true);
    setRefused(undefined);
    void operations
      .submit({ kind: "start-stage-removal", orgId, appId, name, id, deleteProject, environmentId })
      .then(({ progress, evidence }) => {
        const trouble = writeTrouble(progress, evidence);
        if (trouble === null) setStarted(id);
        else setRefused(trouble);
      })
      .catch((cause: unknown) => {
        setRefused(failureWords(cause, String(cause)));
      })
      .finally(() => {
        setSending(false);
      });
  };
  return {
    stage: { name: title, project: project?.name, deleteProject },
    going: started !== undefined && failed === undefined,
    sending,
    refused,
    failed:
      failed === undefined ? undefined : `${stageSaid(title).title} was not removed · ${failed}`,
    remove,
  };
}
