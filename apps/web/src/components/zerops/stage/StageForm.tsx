/**
 * A Stage's form, the same in *Add a Stage* and in a Stage's settings: in the settings, cards of
 * the settings form; inside *Add a Stage*'s *More options* (`StageFormBare`), the same parts
 * without their cards, parted by space alone, since a card in a dialog's panel is a box in a box.
 * Each its heading and the line under it, then its choices as the kit's rows (`RadioRow`), their
 * marks on the heading's left edge, and a choice's field after them (`PlaceField`). What it says is
 * `stage.logic.ts`'s.
 */
import { createContext, useContext, type ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Text } from "~/components/ui/text";

import { PlaceField } from "../place/PlaceField";
import {
  branchProblem,
  draftSource,
  sourceNameOf,
  stageRuleChoices,
  stageRuleChoiceWords,
  STAGE_OWN_MATE_WORDS,
  type StageDraft,
  type StageRule,
} from "~/zerops/stage.logic";

const Bare = createContext(false);

/** Under an empty Branch field what it asks, never a name in it that reads as a value. */
const BRANCH_HINT = "The Git branch this Stage shows, as your repository names it.";

/** Which field a draft's problem (`stageDraftProblem`) is about: its branch, or else its name. */
export function stageProblemAt(
  draft: StageDraft,
  problem: string | undefined,
): "name" | "branch" | undefined {
  if (problem === undefined) return undefined;
  return draft.source === "branch" && problem === branchProblem(draft.branch) ? "branch" : "name";
}

/** The form's parts without their cards, inside a dialog that is their frame. */
export function StageFormBare({ children }: { readonly children: ReactNode }) {
  return <Bare.Provider value>{children}</Bare.Provider>;
}

/** A part of the form: its heading, the line under it where it has one, then its fields. */
export function StageFormCard({
  title,
  line,
  children,
}: {
  readonly title: string;
  readonly line?: ReactNode;
  readonly children: ReactNode;
}) {
  const bare = useContext(Bare);
  const head = (
    <div className="flex flex-col gap-0.5">
      <Text render={<h3 />} variant="heading">
        {title}
      </Text>
      {line === undefined ? null : (
        <Text render={<p />} variant="note">
          {line}
        </Text>
      )}
    </div>
  );
  if (bare)
    return (
      <section className="flex flex-col gap-3" data-stage-form-card="">
        {head}
        {children}
      </section>
    );
  return (
    <Card data-stage-form-card="" size="md">
      {head}
      {children}
    </Card>
  );
}

/** One choice of a part: the kit's row, its name and the line under it, wrapping. */
function StageChoice({
  value,
  title,
  line,
}: {
  readonly value: string;
  readonly title: string;
  readonly line: string;
}) {
  return <RadioRow line={line} lineWraps size="sm" title={title} value={value} />;
}

/** A part's choices: rows touching, their marks on the heading's left edge. */
function StageChoices(props: Parameters<typeof RadioGroup>[0]) {
  return <RadioGroup {...props} className="-mx-3" layout="list" />;
}

/** *Source*: main, or a branch people push to, its name under its words. */
export function StageSourceCard({
  source,
  branch,
  onSource,
  onBranch,
  problem,
  from,
  disabled,
}: {
  readonly source: "main" | "branch";
  readonly branch: string;
  readonly onSource: (source: "main" | "branch") => void;
  readonly onBranch: (branch: string) => void;
  readonly problem?: string | undefined;
  /** Where its value comes from, after the question; none where the form is the add itself. */
  readonly from?: string | undefined;
  readonly disabled?: boolean | undefined;
}) {
  return (
    <StageFormCard
      line={
        from === undefined ? "What does this Stage build?" : `What does this Stage build? ${from}`
      }
      title="Source"
    >
      <StageChoices
        aria-label="Source"
        disabled={disabled}
        onValueChange={(value) => onSource(value === "branch" ? "branch" : "main")}
        value={source}
      >
        <StageChoice
          line="The integrated work: every change after it merges in Mate. Built-in."
          title="main"
          value="main"
        />
        <StageChoice
          line="A branch people push to outside Mate's changes, such as release. Its changes have no review in Mate."
          title="A branch"
          value="branch"
        />
      </StageChoices>
      {source === "branch" ? (
        <PlaceField error={problem} hint={BRANCH_HINT} id="stage-branch" label="Branch">
          <Input
            aria-describedby="stage-branch-line"
            aria-invalid={problem === undefined ? undefined : true}
            autoComplete="off"
            disabled={disabled}
            id="stage-branch"
            onChange={(event) => onBranch(event.currentTarget.value)}
            spellCheck={false}
            value={branch}
          />
        </PlaceField>
      ) : null}
    </StageFormCard>
  );
}

/** *When it builds*: the rules HQ offers (`stageRuleChoices`), each with what it does. */
export function StageRuleCard({
  rule,
  rules,
  onRule,
  source,
  name,
  from,
  disabled,
}: {
  readonly rule: StageRule;
  readonly rules: ReadonlyArray<StageRule>;
  readonly onRule: (rule: StageRule) => void;
  /** The branch it builds from, by name. */
  readonly source: string;
  /** The Stage's name, its Update's. */
  readonly name: string;
  /** Where its value comes from, after the question; none where the form is the add itself. */
  readonly from?: ReactNode;
  readonly disabled?: boolean | undefined;
}) {
  return (
    <StageFormCard
      line={
        <>
          {`When ${source} moves, when does this Stage get it?`}
          {from === undefined || from === null ? null : <> {from}</>}
        </>
      }
      title="When it builds"
    >
      <StageChoices
        aria-label="When it builds"
        disabled={disabled}
        onValueChange={(value) => {
          const next = rules.find((each) => each === value);
          if (next !== undefined) onRule(next);
        }}
        value={rule}
      >
        {rules.map((each) => {
          const words = stageRuleChoiceWords(each, source, name);
          return <StageChoice key={each} line={words.line} title={words.title} value={each} />;
        })}
      </StageChoices>
    </StageFormCard>
  );
}

/**
 * *Give it its own Mate*, under *Who can open it*: off, HQ deploys the Stage; on, the Stage is born
 * with its own Mate, which someone builds in directly, from the same source and rule.
 */
export function StageOwnMateField({
  checked,
  onChange,
  disabled,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean | undefined;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-body" data-stage-own-mate="">
      <Checkbox
        checked={checked}
        className="mt-px"
        disabled={disabled}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{STAGE_OWN_MATE_WORDS.label}</span>
        <Text render={<span />} variant="note">
          {STAGE_OWN_MATE_WORDS.line}
        </Text>
      </span>
    </label>
  );
}

/** *Add a Stage*'s source and rule under *More options*, each saved with the Stage. */
export function StageDraftForm({
  draft,
  onDraft,
  problem,
  disabled,
}: {
  readonly draft: StageDraft;
  readonly onDraft: (draft: StageDraft) => void;
  /** What keeps it from being sent (`stageDraftProblem`): said under the branch where it is its. */
  readonly problem: string | undefined;
  readonly disabled?: boolean | undefined;
}) {
  const branch = stageProblemAt(draft, problem) === "branch" ? problem : undefined;
  return (
    <div className="flex flex-col gap-6" data-stage-draft="">
      <StageSourceCard
        branch={draft.branch}
        disabled={disabled}
        onBranch={(value) => onDraft({ ...draft, branch: value })}
        onSource={(value) => onDraft({ ...draft, source: value })}
        problem={branch}
        source={draft.source}
      />
      <StageRuleCard
        disabled={disabled}
        name={draft.name.trim() === "" ? "on its row" : draft.name.trim()}
        onRule={(value) => onDraft({ ...draft, rule: value })}
        rule={draft.rule}
        rules={stageRuleChoices(undefined)}
        source={
          draft.source === "branch" && draft.branch.trim() === ""
            ? "the branch"
            : sourceNameOf(draftSource(draft))
        }
      />
    </div>
  );
}
