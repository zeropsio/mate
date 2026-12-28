/**
 * *How it builds* on a Stage's page: its source and its rule (`StageSourceCard`, `StageRuleCard`),
 * the Add a Stage sheet's cards, each as HQ holds it. A rule saves as it is picked; a source is
 * saved by its own press, a branch's name being typed first. Who may not write them reads them.
 */
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import {
  branchProblem,
  stageRuleChoices,
  stageTroubleSaid,
  sourceNameOf,
  type StageRecord,
  type StageRule,
} from "~/zerops/stage.logic";
import { useStageSettings } from "~/zerops/useStageSettings";

import { StageRuleCard, StageSourceCard } from "./StageForm";

export function StageBuildSettings({
  appId,
  stage,
  name,
}: {
  readonly appId: string;
  readonly stage: StageRecord;
  /** The Stage's name, its Update's. */
  readonly name: string;
}) {
  const writes = useStageSettings(appId, stage.environment);
  // Typed anew from what HQ holds whenever HQ's source changes.
  const held = stage.source.kind === "branch" ? stage.source.branch : null;
  const trouble = stageTroubleSaid(writes.trouble, stage);
  return (
    <Section
      data-stage-settings=""
      line="Each Stage builds its own source by its own rule; the project's other places keep theirs."
      title="How it builds"
    >
      <StageSourceSetting held={held} key={held ?? "main"} stage={stage} writes={writes} />
      <StageRuleCard
        disabled={!stage.follow.may.includes("set") || writes.saving !== null}
        from={null}
        name={name}
        onRule={(rule: StageRule) => {
          if (rule !== stage.follow.afterMerge) writes.saveRule(rule);
        }}
        rule={stage.follow.afterMerge === "manual" ? "manual" : "every-push"}
        rules={stageRuleChoices(undefined)}
        source={sourceNameOf(stage.source)}
      />
      {trouble === null ? null : (
        <Text render={<p />} role="alert" variant="note">
          {trouble}
        </Text>
      )}
    </Section>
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
    <div className="grid min-w-0 gap-3">
      <StageSourceCard
        branch={branch}
        disabled={!may || writes.saving !== null}
        from={held === null ? "Built-in." : "Set on this Stage."}
        onBranch={setBranch}
        onSource={setSource}
        problem={tried ? problem : undefined}
        source={source}
      />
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
              : `Build from ${asked === null ? "main" : asked === "" ? "the branch" : asked}`}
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
    </div>
  );
}
