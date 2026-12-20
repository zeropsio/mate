/**
 * A Stage's form, the same in *Add a Stage* and in a Stage's settings: in the settings, cards of
 * the settings form; inside *Add a Stage*'s dialog (`StageFormBare`), the same parts without their
 * cards, parted by space alone, since a card in a dialog's panel is a box in a box. Each its
 * heading, the line under it where the heading needs one, and its fields on one left edge; inputs
 * as wide as their part; a choice's extra field under its words. What it says is
 * `stage.logic.ts`'s.
 */
import { createContext, useContext, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";

import { Card } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Radio, RadioGroup } from "~/components/ui/radio-group";
import { Text } from "~/components/ui/text";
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

/** A text field: its label over its input, the input as wide as its card, what is wrong under it. */
export function StageTextField({
  id,
  label,
  labelShown = true,
  value,
  onChange,
  placeholder,
  problem,
  disabled,
}: {
  readonly id: string;
  readonly label: string;
  /** False where the card's heading already names its one field. */
  readonly labelShown?: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly problem?: string | undefined;
  readonly disabled?: boolean | undefined;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {labelShown ? <Label htmlFor={id}>{label}</Label> : null}
      <Input
        aria-describedby={problem === undefined ? undefined : `${id}-problem`}
        aria-invalid={problem === undefined ? undefined : true}
        aria-label={labelShown ? undefined : label}
        autoComplete="off"
        disabled={disabled}
        id={id}
        onChange={(event) => onChange(event.currentTarget.value)}
        placeholder={placeholder}
        spellCheck={false}
        value={value}
      />
      {problem === undefined ? null : (
        <Text id={`${id}-problem`} render={<p />} variant="note">
          {problem}
        </Text>
      )}
    </div>
  );
}

/** One choice: its radio, its name and the line under it; what it asks more sits under its words. */
export function StageChoice({
  value,
  title,
  line,
  children,
}: {
  readonly value: string;
  readonly title: string;
  readonly line: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex cursor-pointer items-start gap-2 text-body">
        <Radio className="mt-px" value={value} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium">{title}</span>
          <Text render={<span />} variant="note">
            {line}
          </Text>
        </span>
      </label>
      {/* Under the choice's words: the radio's width and the label's gap. */}
      {children === undefined ? null : <div className="ps-6.5 sm:ps-6">{children}</div>}
    </div>
  );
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
      <RadioGroup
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
        >
          {source === "branch" ? (
            <StageTextField
              disabled={disabled}
              id="stage-branch"
              label="Branch"
              onChange={onBranch}
              placeholder="release"
              problem={problem}
              value={branch}
            />
          ) : null}
        </StageChoice>
      </RadioGroup>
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
      <RadioGroup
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
      </RadioGroup>
    </StageFormCard>
  );
}

/**
 * *Who can open it*: shut, everyone on the app at the level they have there, and *Change…*, which
 * opens the app's access list (`access`) in place, what is changed there kept by the sheet.
 */
export function StageAccessCard({
  app,
  access,
  opened = false,
  disabled,
}: {
  readonly app: string;
  /** The access list, drawn once opened. */
  readonly access: ReactNode;
  /** Drawn open, as a design state shows it. */
  readonly opened?: boolean;
  readonly disabled?: boolean | undefined;
}) {
  const [open, setOpen] = useState(opened);
  return (
    <StageFormCard line="People you leave out won't see this Stage." title="Who can open it">
      {open ? (
        access
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="min-w-0 text-body">{`Everyone on ${app}, at the level they have there.`}</p>
          <Button disabled={disabled} onClick={() => setOpen(true)} size="sm" variant="outline">
            Change…
          </Button>
        </div>
      )}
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

/** *Add a Stage*'s form: its name, then its source and rule, each saved with the Stage. */
export function StageDraftForm({
  draft,
  onDraft,
  problem,
  disabled,
  named = true,
}: {
  readonly draft: StageDraft;
  readonly onDraft: (draft: StageDraft) => void;
  /** What keeps it from being sent (`stageDraftProblem`), once Add was pressed. */
  readonly problem: string | undefined;
  readonly disabled?: boolean | undefined;
  /** False where the name stands among the facts (`NameFact`, *Add a Stage*'s dialog). */
  readonly named?: boolean | undefined;
}) {
  const branch = stageProblemAt(draft, problem) === "branch" ? problem : undefined;
  const name = branch === undefined ? problem : undefined;
  return (
    <div className="flex flex-col gap-6" data-stage-draft="">
      {named ? (
        <StageFormCard title="Name">
          <StageTextField
            disabled={disabled}
            id="stage-name"
            label="Name"
            labelShown={false}
            onChange={(value) => onDraft({ ...draft, name: value })}
            problem={name}
            value={draft.name}
          />
        </StageFormCard>
      ) : null}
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
