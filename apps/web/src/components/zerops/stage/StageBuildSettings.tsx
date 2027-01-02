/**
 * A Stage's *What it runs* and *After Merge* on its settings page, each a choice of cards, as HQ
 * holds them. A rule saves as it is picked; what it runs is saved by its own press, a branch's
 * name being typed first. Who may not write them reads them, the cards held.
 */
import { AfterMergeHelp, SourceHelp } from "../project/projectHelp";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { RadioCard, RadioGroup } from "~/components/ui/radio-group";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { RadioMark } from "~/components/settings/settingsParts";
import { Track, type TrackStop } from "~/components/zerops/FollowSettings";
import {
  branchProblem,
  stageRuleChoices,
  type StageRecord,
  type StageRule,
} from "~/zerops/stage.logic";
import { useStageSettings } from "~/zerops/useStageSettings";

import { PlaceField } from "../place/PlaceField";

/** What a Stage runs: the merged code, or a branch people push to. */
const SOURCES = [
  { value: "main", label: "The merged code", effect: "Every change after it merges in Mate." },
  { value: "branch", label: "A branch", effect: "Pushed to outside Mate, with no review here." },
] as const;

/** When a Stage gets what merged, each as what happens on the rule's line of stops. */
const RULES: Readonly<
  Record<
    StageRule,
    { readonly label: string; readonly effect: string; readonly track: ReadonlyArray<TrackStop> }
  >
> = {
  "every-push": {
    label: "Every merge",
    effect: "Also a push on GitHub.",
    track: [["theirs", "a merge"], null, null, null, ["done", "updated"]],
  },
  manual: {
    label: "Only by hand",
    effect: "It says Out of date till then.",
    track: [["theirs", "a merge"], null, ["yours", "Update"], null, ["done", "updated"]],
  },
};

/** HQ's own rule for a Stage, which every one follows until somebody picks another. */
const DEFAULT_RULE: StageRule = "every-push";

export function StageBuildSettings({
  appId,
  stage,
}: {
  readonly appId: string;
  readonly stage: StageRecord;
}) {
  const writes = useStageSettings(appId, stage);
  // Typed anew from what HQ holds whenever HQ's source changes.
  const held = stage.source.kind === "branch" ? stage.source.branch : null;
  const may = stage.follow.may.includes("set");
  const rule: StageRule = stage.follow.afterMerge === "manual" ? "manual" : "every-push";
  const rules = stageRuleChoices(undefined);
  return (
    <>
      <StageSourceSetting held={held} key={held ?? "main"} stage={stage} writes={writes} />
      <Section
        action={
          rule === DEFAULT_RULE ? (
            <Text render={<span />} variant="description">
              Using the default
            </Text>
          ) : undefined
        }
        data-stage-settings=""
        help={<AfterMergeHelp />}
        title="After Merge"
      >
        <RadioGroup
          aria-label="After Merge"
          disabled={!may || writes.saving !== null}
          layout="columns"
          onValueChange={(value) => {
            const next = rules.find((each) => each === value);
            if (next !== undefined && next !== stage.follow.afterMerge) writes.saveRule(next);
          }}
          value={rule}
        >
          {rules.map((each) => (
            <RadioCard
              key={each}
              title={
                <>
                  <RadioMark on={each === rule} />
                  <span className="min-w-0 truncate">{RULES[each].label}</span>
                </>
              }
              value={each}
            >
              <span className="ps-5.5">{RULES[each].effect}</span>
              <Track stops={RULES[each].track} />
            </RadioCard>
          ))}
        </RadioGroup>
        {writes.trouble === null ? null : (
          <Text render={<p />} role="alert" variant="error">
            {writes.trouble}
          </Text>
        )}
      </Section>
    </>
  );
}

function StageSourceSetting({
  held,
  stage,
  writes,
}: {
  readonly held: string | null;
  readonly stage: StageRecord;
  readonly writes: ReturnType<typeof useStageSettings>;
}) {
  const [source, setSource] = useState<"main" | "branch">(stage.source.kind);
  const [branch, setBranch] = useState(held ?? "");
  const [tried, setTried] = useState(false);
  const asked = source === "main" ? null : branch.trim();
  const changed = asked !== held;
  const problem = source === "branch" ? branchProblem(branch) : undefined;
  const may = stage.follow.may.includes("set");
  return (
    <Section help={<SourceHelp />} title="What it runs">
      <RadioGroup
        aria-label="What it runs"
        disabled={!may || writes.saving !== null}
        layout="columns"
        onValueChange={(value) => setSource(value === "branch" ? "branch" : "main")}
        value={source}
      >
        {SOURCES.map((each) => (
          <RadioCard
            key={each.value}
            title={
              <>
                <RadioMark on={each.value === source} />
                <span className="min-w-0 truncate">{each.label}</span>
              </>
            }
            value={each.value}
          >
            <span className="ps-5.5">{each.effect}</span>
          </RadioCard>
        ))}
      </RadioGroup>
      {source === "branch" ? (
        <PlaceField
          error={tried ? problem : undefined}
          hint="The Git branch this Stage shows, as your repository names it."
          id="stage-branch"
          label="Branch"
        >
          <Input
            aria-describedby="stage-branch-line"
            aria-invalid={tried && problem !== undefined ? true : undefined}
            autoComplete="off"
            disabled={!may || writes.saving !== null}
            id="stage-branch"
            onChange={(event) => setBranch(event.currentTarget.value)}
            spellCheck={false}
            value={branch}
          />
        </PlaceField>
      ) : null}
      {changed && may ? (
        <div className="flex flex-wrap items-center gap-2" data-stage-source-save="">
          <Button
            disabled={writes.saving !== null}
            onClick={() => {
              setTried(true);
              if (problem === undefined) void writes.saveSource(asked);
            }}
            size="sm"
          >
            {writes.saving === "source"
              ? "Saving…"
              : asked === null
                ? "Run the merged code"
                : `Run ${asked === "" ? "the branch" : asked}`}
          </Button>
          <Button
            onClick={() => {
              setSource(stage.source.kind);
              setBranch(held ?? "");
              setTried(false);
            }}
            size="sm"
            variant="ghost"
          >
            Cancel
          </Button>
        </div>
      ) : null}
    </Section>
  );
}
