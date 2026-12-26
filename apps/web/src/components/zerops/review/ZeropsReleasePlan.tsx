/**
 * What a release needs before its press: the values it reads that production's vault lacks, each a
 * row of the reader's own step (`ProcessLine`'s `needs`), at the steps' size, added in place before
 * anything deploys. Props only: the review hands every read in.
 */
import type { DeployLogTarget } from "@t3tools/client-runtime/zerops/hq";
import { CheckIcon, DicesIcon, LockIcon, LockOpenIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Toggle } from "~/components/ui/toggle";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { generateVaultValue, sensitiveWordIn } from "../vault/vault.logic";
import {
  RELEASE_VALUE_WORDS,
  valueRowWords,
  valueStands,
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
  /** Writes one into production's vault, hidden or not, an empty one as left so for good; none where it is not the person's to write now. */
  readonly onSave: ((id: string, value: string, hidden: boolean) => void) | undefined;
  /** The Stage that lacks them, by its name; production where absent. A Stage's start hidden. */
  readonly stage?: string | undefined;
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
          <ValueRow key={value.id} onSave={values.onSave} stage={values.stage} step={value} />
        ))}
      </ul>
    </div>
  );
}

/**
 * A value production lacks, added in place: a generated value or the person's own pasted, written
 * into production's vault with the person's own Zerops access — never through a Mate or HQ —
 * hidden as the vault's own Add decides by its name until the person says otherwise. Written
 * before the release, the deploy starts with it. Once there, the row says so and offers nothing.
 */
function ValueRow({
  step,
  stage,
  onSave,
}: {
  readonly step: ReleaseValueStep;
  readonly stage: string | undefined;
  readonly onSave: ReleasePlanValues["onSave"];
}) {
  const [draft, setDraft] = useState("");
  /** The person's own say on hiding it; until then its name decides. */
  const [chosen, setChosen] = useState<boolean | null>(null);
  const hidden = chosen ?? (stage !== undefined || sensitiveWordIn(step.key) !== null);
  const words = valueRowWords(step, stage);
  const saving = step.write.kind === "saving";
  const added = step.write.kind === "saved";
  // It holds a value, the person's or somebody else's: nothing is asked for it.
  const stands = valueStands(step.write);
  const save = () => {
    if (onSave === undefined || draft === "" || saving) return;
    onSave(step.id, draft, hidden);
    // Sent, the value is not kept in the page.
    setDraft("");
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
        <TooltipTrigger
          render={
            <span className="flex min-h-7 min-w-0 flex-wrap items-baseline content-center gap-x-2" />
          }
        >
          <Text className="max-w-full" truncate variant="code">
            {step.key}
          </Text>
          {/* Once it is there, its key is enough. */}
          {stands ? null : (
            <Text data-release-value-vault variant="meta">
              {words.vault}
            </Text>
          )}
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
      ) : onSave === undefined || stands ? null : (
        // Its field, whether it is hidden, Generate and Save on one row; on a phone the field and
        // its lock stand over the two presses.
        <div
          className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 @sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]"
          data-zerops-surface="release-value"
        >
          <Input
            aria-label={`${step.key}'s value`}
            autoComplete="off"
            className="@max-sm:col-span-2"
            disabled={saving}
            font="mono"
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") save();
            }}
            placeholder={RELEASE_VALUE_WORDS.field}
            size="sm"
            spellCheck={false}
            type={hidden ? "password" : "text"}
            value={draft}
          />
          <Tooltip>
            <TooltipTrigger
              render={
                <Toggle
                  aria-label="Hidden"
                  disabled={saving}
                  onPressedChange={setChosen}
                  pressed={hidden}
                  size="sm"
                  variant="ghost"
                />
              }
            >
              {hidden ? <LockIcon aria-hidden="true" /> : <LockOpenIcon aria-hidden="true" />}
            </TooltipTrigger>
            <TooltipPopup side="bottom">
              {hidden ? RELEASE_VALUE_WORDS.hidden : RELEASE_VALUE_WORDS.plain}
            </TooltipPopup>
          </Tooltip>
          <Button
            disabled={saving}
            onClick={() => setDraft(generateVaultValue())}
            size="sm"
            variant="ghost"
          >
            <DicesIcon aria-hidden="true" />
            {RELEASE_VALUE_WORDS.generate}
          </Button>
          {/* One place for its press: nothing typed, it is left empty; typed, it is saved. */}
          <Button
            className="min-w-24 @max-sm:col-span-2 @max-sm:justify-self-end"
            disabled={saving}
            onClick={draft === "" ? () => onSave(step.id, "", false) : save}
            size="sm"
            variant={draft === "" ? "ghost" : "secondary"}
          >
            {saving ? <Spinner size="xs" /> : null}
            {draft === "" && !saving ? RELEASE_VALUE_WORDS.leaveEmpty : words.save}
          </Button>
        </div>
      )}
      {!stands && onSave !== undefined && !hidden ? (
        <Text className="@md:col-start-2" render={<p />} variant="note">
          {RELEASE_VALUE_WORDS.open}
        </Text>
      ) : null}
      {words.failed === undefined ? null : (
        <Text className="@md:col-start-2" render={<p />} role="alert" variant="error">
          {words.failed}
        </Text>
      )}
    </li>
  );
}
