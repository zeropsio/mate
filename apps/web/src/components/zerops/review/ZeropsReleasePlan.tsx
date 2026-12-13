/**
 * What a release needs before its press: the values it reads that production's vault lacks, each a
 * row of the reader's own step (`ProcessLine`'s `needs`), at the steps' size, added in place before
 * anything deploys. Props only: the review hands every read in.
 */
import type { DeployLogTarget } from "@t3tools/client-runtime/zerops/hq";
import { CheckIcon, DicesIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { generateVaultValue } from "../vault/vault.logic";
import {
  RELEASE_VALUE_WORDS,
  valueRowWords,
  type ReleaseValueStep,
} from "~/zerops/releaseSheet.logic";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

/** A deploy's log, where Zerops holds it: the project it ran in and the job to read. */
export interface ReleaseStepLog {
  readonly projectId: string;
  readonly target: DeployLogTarget;
}

/** The values the release reads that production's vault lacks, each added before the press. */
export interface ReleasePlanValues {
  readonly steps: ReadonlyArray<ReleaseValueStep>;
  /** Writes one, hidden, into production's vault; none where it is not the person's to write now. */
  readonly onSave: ((id: string, value: string) => void) | undefined;
}

/**
 * The values production lacks, in the order the release reads them: a row each, its key on the
 * rows' one edge and its field beside it, under it where the sheet is narrow.
 */
export function ReleaseValueRows({ values }: { readonly values: ReleasePlanValues }) {
  return (
    <div className="@container min-w-0">
      <ul
        className="m-0 grid min-w-0 list-none gap-x-3 gap-y-2 p-0 @md:grid-cols-[minmax(0,auto)_minmax(0,1fr)]"
        data-zerops-surface="release-values"
      >
        {values.steps.map((value) => (
          <ValueRow key={value.id} onSave={values.onSave} step={value} />
        ))}
      </ul>
    </div>
  );
}

/**
 * A value production lacks, added in place: a field nobody reads back, a generated value or the
 * person's own pasted, written hidden into production's vault with the person's own Zerops access
 * — never through a Mate or HQ. Written before the release, the deploy starts with it. Once
 * there, the row says so and offers nothing.
 */
function ValueRow({
  step,
  onSave,
}: {
  readonly step: ReleaseValueStep;
  readonly onSave: ReleasePlanValues["onSave"];
}) {
  const [draft, setDraft] = useState("");
  const words = valueRowWords(step);
  const saving = step.write.kind === "saving";
  const added = step.write.kind === "saved";
  const save = () => {
    if (onSave === undefined || draft === "" || saving) return;
    onSave(step.id, draft);
  };
  return (
    <li
      className={cn(
        "col-span-full grid min-w-0 items-center gap-x-3 gap-y-1.5 @md:grid-cols-subgrid",
        // Narrow, a value that is there keeps one line: its key, and that it was added.
        added && "grid-cols-[minmax(0,1fr)_auto]",
      )}
      data-release-value={step.write.kind}
    >
      <Tooltip>
        <TooltipTrigger render={<span className="flex min-h-7 min-w-0 items-center" />}>
          <Text truncate variant="code">
            {step.key}
          </Text>
        </TooltipTrigger>
        <TooltipPopup align="start" side="bottom">
          {words.tip}
        </TooltipPopup>
      </Tooltip>
      {words.said !== undefined ? (
        <Text className="flex min-h-7 items-center gap-1.5" render={<span />} variant="remark">
          <CheckIcon aria-hidden="true" className="size-3.5 text-status-ok-text" />
          {words.said}
        </Text>
      ) : onSave === undefined ? null : (
        // Its field, Generate and Save on one row.
        <div
          className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5"
          data-zerops-surface="release-value"
        >
          <Input
            aria-label={`${step.key}'s value`}
            autoComplete="off"
            disabled={saving}
            font="mono"
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") save();
            }}
            placeholder={RELEASE_VALUE_WORDS.field}
            size="sm"
            spellCheck={false}
            type="password"
            value={draft}
          />
          <Button
            disabled={saving}
            onClick={() => setDraft(generateVaultValue())}
            size="sm"
            variant="ghost"
          >
            <DicesIcon aria-hidden="true" />
            {RELEASE_VALUE_WORDS.generate}
          </Button>
          <Button disabled={draft === "" || saving} onClick={save} size="sm" variant="secondary">
            {saving ? <Spinner size="xs" /> : null}
            {words.save}
          </Button>
        </div>
      )}
      {words.failed === undefined ? null : (
        <Text className="@md:col-start-2" render={<p />} role="alert" variant="error">
          {words.failed}
        </Text>
      )}
    </li>
  );
}
