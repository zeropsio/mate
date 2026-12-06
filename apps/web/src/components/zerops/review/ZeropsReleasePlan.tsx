/**
 * What happens in production before the release's steps: the values the release reads that
 * production's vault lacks, each a step the person takes in place before anything deploys. The
 * steps themselves are the process block's (`ProcessBlock`). Props only: the review hands every
 * read in.
 */
import type { DeployLogTarget } from "@t3tools/client-runtime/zerops/hq";
import { DicesIcon } from "lucide-react";
import { Fragment, useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { StepNumber, type StepNumberState } from "~/components/ui/step-number";

import { generateVaultValue } from "../vault/vault.logic";
import {
  valueStepWords,
  type ReleaseStepMark,
  type ReleaseStepTone,
  type ReleaseValueStep,
  type Words,
} from "./releaseSheet.logic";
import { Text } from "~/components/ui/text";
import { List } from "~/components/ui/list";

/** Words drawn, the names in them in code type. */
export function WordsOf({ words }: { readonly words: Words }) {
  return (
    <>
      {keyedWords(words).map(({ key, word }) =>
        typeof word === "string" ? (
          <Fragment key={key}>{word}</Fragment>
        ) : (
          <Text variant="code" key={key}>
            {word.code}
          </Text>
        ),
      )}
    </>
  );
}

/**
 * One card set into the sheet (the kit's inset), a step per value — a mark, a title and one line
 * each, joined down their marks; the hairline between two steps starts at their words.
 */
const PLAN = "py-1.5";
const STEP =
  "relative grid min-h-16 grid-cols-[24px_minmax(0,1fr)_auto] content-start items-start gap-x-3.75 pt-3.25 ps-4.25 pe-4 pb-3.75 not-last:after:absolute not-last:after:top-11.5 not-last:after:-bottom-4.5 not-last:after:left-7 not-last:after:w-0.5 not-last:after:rounded-full not-last:after:bg-foreground/12";
/** A step's mark, beside both its lines. */
const MARK = "col-start-1 row-span-2 row-start-1 mt-2";
const TITLE = "col-start-2 row-start-1 truncate text-body font-medium";
/** Its one line, the line's first words in the step's tone; beside a clock it leaves the clock its column. */
const LINE =
  "col-span-2 col-start-2 row-start-2 flex flex-wrap gap-x-1.5 text-caption text-muted-foreground wrap-anywhere";
const LINE_TONE: Record<ReleaseStepTone, string> = {
  quiet: "",
  busy: "*:first:text-status-busy-text",
  failed: "*:first:text-status-failed-text",
  attention: "*:first:text-status-attention-text",
};
/** What a step opens under its line: a value's field. */
const MORE =
  "col-span-2 col-start-2 row-start-3 mt-2.5 grid min-w-0 gap-2 *:[p]:text-caption *:[p]:text-muted-foreground";

/** Each part keyed by where it starts in the sentence: the same name said twice is two parts. */
function keyedWords(words: Words) {
  const keyed: Array<{ readonly key: string; readonly word: Words[number] }> = [];
  let at = 0;
  for (const word of words) {
    const text = typeof word === "string" ? word : word.code;
    keyed.push({ key: `${String(at)}:${text}`, word });
    at += text.length;
  }
  return keyed;
}

/** A deploy's log, where Zerops holds it: the project it ran in and the job to read. */
export interface ReleaseStepLog {
  readonly projectId: string;
  readonly target: DeployLogTarget;
}

/** The values the release reads that production's vault lacks, each a step before the deploys. */
export interface ReleasePlanValues {
  readonly steps: ReadonlyArray<ReleaseValueStep>;
  /** Writes one, hidden, into production's vault; none where it is not the person's to write now. */
  readonly onSave: ((id: string, value: string) => void) | undefined;
  /** The id the release button's hold is read by: the first lacking value's title. */
  readonly heldBy?: string | undefined;
  /**
   * Production's vault is still read and the release names something only it can say: a value
   * step's place is held, so one that comes moves nothing painted under it.
   */
  readonly room?: boolean | undefined;
}

/** The values production lacks, in the order the release reads them. */
export function ReleaseValues({ values }: { readonly values: ReleasePlanValues }) {
  const firstLacking = values.steps.find((value) => value.write.kind !== "saved")?.id;
  return (
    <Card variant="inset">
      <div className={PLAN}>
        <List className="grid" data-zerops-surface="release-values" render={<ol />} rule="inset">
          {values.steps.map((value, index) => (
            <ValueStep
              index={index}
              key={value.id}
              onSave={values.onSave}
              step={value}
              titleId={value.id === firstLacking ? values.heldBy : undefined}
            />
          ))}
          {values.room === true && values.steps.length === 0 ? <ValueStepRoom /> : null}
        </List>
      </div>
    </Card>
  );
}

/** A value step's place while production's vault is read: its title, line and field, unsaid. */
function ValueStepRoom() {
  return (
    <li aria-hidden="true" className={STEP} data-release-step="value-room">
      <MarkRoom />
      <span className={TITLE}>
        <Skeleton className="my-1.25 h-2.5 w-36" shape="pill" surface="card" />
      </span>
      <span className={LINE}>
        <Skeleton className="my-1 h-2 w-56" shape="pill" surface="card" />
      </span>
      <span className={MORE}>
        <Skeleton className="h-7" surface="card" />
      </span>
    </li>
  );
}

/** A step's mark, still being read: its round, in the mark's place and size. */
function MarkRoom() {
  return (
    <span aria-hidden="true" className={`${MARK} flex size-6`}>
      <Skeleton className="size-full" shape="pill" surface="card" />
    </span>
  );
}

/** A step's mark: its number to do, or how it stands. */
function StepMark({ mark, index }: { readonly mark: ReleaseStepMark; readonly index: number }) {
  const said = MARK_WORDS[mark];
  return (
    <>
      <StepNumber className={MARK} n={index + 1} state={MARK_STATE[mark]} />
      {said === undefined ? null : <span className="sr-only">{said}</span>}
    </>
  );
}

const MARK_STATE: Record<ReleaseStepMark, StepNumberState> = {
  pending: "todo",
  busy: "busy",
  done: "done",
  failed: "failed",
  attention: "attention",
};
const MARK_WORDS: Record<ReleaseStepMark, string | undefined> = {
  pending: undefined,
  busy: "Under way",
  done: "Done",
  failed: "Failed",
  attention: undefined,
};

/**
 * A value production lacks, added in place: a field nobody reads back, a generated value or the
 * person's own pasted, written hidden into production's vault with the person's own Zerops access
 * — never through a Mate or HQ. Written before the release, the deploy starts with it.
 */
function ValueStep({
  step,
  index,
  onSave,
  titleId,
}: {
  readonly step: ReleaseValueStep;
  readonly index: number;
  readonly onSave: ReleasePlanValues["onSave"];
  readonly titleId: string | undefined;
}) {
  const [draft, setDraft] = useState("");
  const words = valueStepWords(step);
  const saving = step.write.kind === "saving";
  const save = () => {
    if (onSave === undefined || draft === "" || saving) return;
    onSave(step.id, draft);
  };
  return (
    <li className={STEP} data-release-step="value" data-step-mark={words.mark}>
      <StepMark index={index} mark={words.mark} />
      <p className={TITLE} id={titleId}>
        <WordsOf words={words.title} />
      </p>
      <p className={`${LINE} ${LINE_TONE[words.tone]}`}>
        <span>{words.line}</span>
      </p>
      {step.write.kind === "saved" || onSave === undefined ? null : (
        // A value production lacks, added in place: its field, Generate and Save on one row.
        <div
          className={`${MORE} grid-cols-[minmax(0,1fr)_auto_auto] items-center`}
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
            placeholder="Paste a value"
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
            Generate
          </Button>
          <Button disabled={draft === "" || saving} onClick={save} size="sm" variant="secondary">
            {saving ? <Spinner size="xs" /> : null}
            {step.write.kind === "failed" ? "Try again" : "Save"}
          </Button>
        </div>
      )}
    </li>
  );
}

/**
 * The plan before the project itself is read, when not even what the release lists is known: the
 * least it holds, a service and production answering. Once the project is read its steps stand by
 * name (`ReleasePlan`'s `unread`).
 */
export function ReleasePlanSkeleton({ steps }: { readonly steps: number }) {
  return (
    <Card variant="inset">
      <div className={PLAN}>
        <List
          aria-busy="true"
          className="grid"
          data-zerops-surface="release-plan"
          render={<ol />}
          rule="inset"
        >
          {Array.from({ length: Math.max(2, steps) }, (_, index) => index % 3).map((index, at) => (
            // oxlint-disable-next-line react/no-array-index-key -- Places, alike and never reordered.
            <li className={STEP} key={at}>
              <MarkRoom />
              <span aria-hidden="true" className={TITLE}>
                <Skeleton
                  className={
                    index === 0
                      ? "my-1.25 h-2.5 w-36"
                      : index === 1
                        ? "my-1.25 h-2.5 w-44"
                        : "my-1.25 h-2.5 w-52"
                  }
                  shape="pill"
                  surface="card"
                />
              </span>
              <span aria-hidden="true" className={LINE}>
                <Skeleton
                  className={
                    index === 0 ? "my-1 h-2 w-60" : index === 1 ? "my-1 h-2 w-56" : "my-1 h-2 w-48"
                  }
                  shape="pill"
                  surface="card"
                />
              </span>
            </li>
          ))}
        </List>
      </div>
    </Card>
  );
}
