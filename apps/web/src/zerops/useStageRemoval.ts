/**
 * A Zerops Stage's removal from its own page (`start-stage-removal`, mate-hq S17c): the Stage as HQ
 * holds it (its name, its HQ row and whether HQ created its project), its project's name from the
 * reader's list, and the one start this page makes, sent again with the same id until HQ shows it
 * failed. HQ runs it as `stage_removal` on the application and shows it on the Stage's environment,
 * so its page holds Remove from HQ's standing on every device and after a reload
 * (`stageRemovalStands`); navigation then drops the Stage.
 */
import {
  appEnvironments,
  hqOperationOf,
  listedProject,
  operationFailureWords,
  type AppEnvironmentsRead,
} from "@t3tools/client-runtime/data";
import { failureWords } from "@t3tools/shared/failureWords";
import { changeHeld } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { useRef, useState } from "react";

import { randomUUID } from "~/lib/utils";

import { useAccountOrgId, useProjection } from "./accountData";
import { useAccountOperations } from "./accountOperations";
import {
  isRemovableStage,
  STAGE_BEING_REMOVED,
  stageRemovalSaid,
  stageRemovalStands,
  stageSaid,
} from "./stage.logic";
import { useEnvironmentOffers } from "./useAddEnvironment";
import { forgetRemoval, removalKey } from "~/zerops/pressAttempt";
import { writeTrouble } from "./zeropsWrite";

const NO_PROJECT = Atom.make(null);
const NOT_HELD = Atom.make<string | null>(null);
const UNTOLD = Atom.make<AppEnvironmentsRead>({
  environments: undefined,
  unread: [],
  jobsWhole: false,
});

export interface StageRemovalFacts {
  readonly stage: Parameters<typeof stageRemovalSaid>[0];
  /** HQ is removing it: HQ shows it running, or this page's accepted start until HQ shows it failed. */
  readonly going: boolean;
  readonly sending: boolean;
  /** Why HQ refused the last press, said in the dialog under its press. */
  readonly refused: string | undefined;
  /** Another change holds the application: which one, said before anything is typed. */
  readonly held?: string | undefined;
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
  // Another change HQ holds the application for: said before anything is typed (`changeHeld`).
  const held = useProjection(
    changeHeld,
    orgId === null || input === undefined
      ? null
      : { orgId, appId, press: { act: "remove-stage", environmentId: input.id } },
    NOT_HELD,
  );
  if (orgId === null || input === undefined || !isRemovableStage(input)) return undefined;
  const environmentId = input.environmentId;
  // Who may add a Stage may remove one (S17c); a Stage HQ names no row of is not removed from here.
  const may = offers?.stage === true;
  if (environmentId === undefined || !may) return undefined;
  const name = input.name;
  const movedAway = input.elsewhereSince !== undefined;
  const deleteProject = !movedAway && input.deleteProjectOnRemoval === true;
  // HQ shows a Stage's removal on its own environment (mate-hq b66), on every device.
  const stands = stageRemovalStands(hqOperationOf(input.operation, "stage_removal"), started);
  const failed =
    stands.failed === undefined
      ? undefined
      : operationFailureWords(stands.failed.failure, "stage_removal");
  const attempt = removalKey(environmentId, deleteProject);
  const remove = () => {
    if (sending || stands.going) return;
    const held = ids.current.get(attempt);
    const id = held && held !== stands.failed?.id ? held : randomUUID();
    ids.current.set(attempt, id);
    setSending(true);
    setRefused(undefined);
    void operations
      .submit({ kind: "start-stage-removal", orgId, appId, name, id, deleteProject, environmentId })
      .then(({ progress, evidence }) => {
        forgetRemoval(ids.current, environmentId, deleteProject, id, progress);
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
    stage: { name: title, project: project?.name, deleteProject, movedAway },
    going: stands.going,
    sending,
    refused,
    held: held ?? undefined,
    failed:
      failed === undefined ? undefined : `${stageSaid(title).title} was not removed · ${failed}`,
    remove,
  };
}

export { STAGE_BEING_REMOVED };
