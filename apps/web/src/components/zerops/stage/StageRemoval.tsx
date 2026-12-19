/**
 * *Remove this Stage* on a Stage's own page: one *Remove…*, then a confirmation that names what goes
 * (its Zerops project with its services and data, where HQ created it) and what stays (main, every
 * change, Production), and while HQ removes it, the line that says so.
 */
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { STAGE_REMOVAL_WORDS, stageRemovalSaid } from "~/zerops/stage.logic";
import { useStageRemoval, type StageRemovalFacts } from "~/zerops/useStageRemoval";

export function StageRemoval({
  appId,
  projectId,
}: {
  readonly appId: string;
  readonly projectId: string;
}) {
  const removal = useStageRemoval(appId, projectId);
  const [confirming, setConfirming] = useState(false);
  if (removal === undefined) return null;
  return (
    <StageRemovalView
      {...removal}
      confirming={confirming && !removal.going}
      onCancel={() => {
        setConfirming(false);
      }}
      onOpen={() => {
        setConfirming(true);
      }}
    />
  );
}

/** The section over its facts: pure, so the design flow draws each moment. */
export function StageRemovalView({
  stage,
  going,
  sending,
  trouble,
  remove,
  confirming,
  onOpen,
  onCancel,
}: StageRemovalFacts & {
  readonly confirming: boolean;
  readonly onOpen: () => void;
  readonly onCancel: () => void;
}) {
  const said = stageRemovalSaid(stage);
  return (
    <Section data-stage-removal="" title={STAGE_REMOVAL_WORDS.title}>
      <Card>
        <div className="grid min-w-0 gap-3 px-4 py-3 max-sm:px-3" aria-busy={sending || going}>
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <Text className="min-w-0 flex-1" render={<p />} variant="description">
              {going ? said.going : said.line}
            </Text>
            {going || confirming ? null : (
              <Button onClick={onOpen} size="sm" variant="secondary">
                {STAGE_REMOVAL_WORDS.open}
              </Button>
            )}
          </div>
          {confirming ? (
            <div className="grid min-w-0 gap-2" role="group" aria-label={said.press}>
              <Text render={<p />} variant="description">
                {said.goes}
              </Text>
              <Text render={<p />} variant="description">
                {STAGE_REMOVAL_WORDS.stays}
              </Text>
              <div className="flex flex-wrap items-center gap-2">
                <Button disabled={sending} onClick={remove} size="sm" variant="destructive">
                  {sending ? STAGE_REMOVAL_WORDS.sending : said.press}
                </Button>
                <Button disabled={sending} onClick={onCancel} size="sm" variant="ghost">
                  {STAGE_REMOVAL_WORDS.cancel}
                </Button>
              </div>
            </div>
          ) : null}
          {trouble === undefined ? null : (
            <Text render={<p />} role="alert" variant="error">
              {trouble}
            </Text>
          )}
        </div>
      </Card>
    </Section>
  );
}
