import type { StageLacks } from "@t3tools/client-runtime/zerops/stageLacks";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";
import { ReleaseValueRows } from "~/components/zerops/review/ZeropsReleasePlan";
import { notRestartedWords, restartingWords } from "~/components/zerops/vault/readerRestarts";
import { valueStands } from "~/zerops/releaseSheet.logic";
import { useStageValues, type StageValueSteps } from "~/zerops/useStageValues";

import { PageRow } from "../pageRows";
import { RunMark } from "./PlaceRuns";

/**
 * The values a Stage misses, as the first row of its list: how many, and under it each one's field,
 * filled in here with the person's own Zerops access; HQ then restarts the services that read it.
 * Whoever may not change the Stage reads who can.
 */
export function StageValues({
  projectId,
  name,
  lacks,
}: {
  readonly projectId: string;
  readonly name: string;
  readonly lacks: StageLacks;
}) {
  return <StageValuesView lacks={lacks} name={name} values={useStageValues(projectId, lacks)} />;
}

/** `StageValues` over its answers: pure. */
export function StageValuesView({
  name,
  lacks,
  values,
}: {
  readonly name: string;
  readonly lacks: StageLacks;
  readonly values: StageValueSteps;
}) {
  const readers = [...new Set(lacks.missing.flatMap((gap) => gap.readers))];
  const taken = readers.length > 0 && values.steps.every(({ write }) => valueStands(write));
  // The last value was taken in; HQ says it restarts a moment later.
  const restarting = lacks.restarting || (taken && values.restarts);
  const note = values.readOnly
    ? `Only someone who can change ${name} can add ${oneOrMany(lacks.missing.length, "it", "them")}.`
    : restarting
      ? restartingWords(readers)
      : readers.length === 0 || taken
        ? undefined
        : `Saving restarts ${listWords(readers)}.`;
  const count = lacks.missing.length;
  return (
    <PageRow
      below={
        <div className="grid min-w-0 gap-2" data-zerops-surface="stage-values">
          <ReleaseValueRows values={{ steps: values.steps, stage: name, onSave: values.onSave }} />
          {values.unrestarted !== undefined ? (
            <Failure cause={notRestartedWords(values.unrestarted)} role="alert" size="line" />
          ) : note === undefined ? null : (
            <Text render={<p />} variant="meta">
              {note}
            </Text>
          )}
        </div>
      }
      lead={<RunMark tone={restarting ? undefined : "warning"} />}
      title={oneOrMany(count, "It misses a value", `It misses ${String(count)} values`)}
    />
  );
}
