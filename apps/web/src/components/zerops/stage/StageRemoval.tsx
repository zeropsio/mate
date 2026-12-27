/**
 * A Stage's removal on its own page, as a project's Delete stands on its page: one row that says
 * what goes, its red *Remove …* that opens the app's delete dialog (`ZeropsDeleteDialog`) with
 * what goes and what stays, its name typed, and HQ's refusal under
 * the dialog's press; while HQ removes it, the row says so. A Stage holding its own Mate has the
 * same row and dialog: the dialog says that Mate goes with it, and its press deletes that Mate,
 * since HQ removes such a Stage only with its Mate (`mate_inside`).
 */
import { mateGoing } from "@t3tools/client-runtime/data";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { useOwnMateDelete } from "~/components/zerops/mateActions/useMateActions";
import { ZeropsDeleteDialog } from "~/components/zerops/ZeropsDeleteDialog";
import { STAGE_REMOVAL_WORDS, stageRemovalSaid } from "~/zerops/stage.logic";
import { useDeletionWaitsOnName } from "~/zerops/useZeropsMateOwners";
import { useStageRemoval, type StageRemovalFacts } from "~/zerops/useStageRemoval";

export function StageRemoval({
  appId,
  name,
  projectId,
}: {
  readonly appId: string;
  /** The Stage as its page heads it, so the dialog names and asks the same name. */
  readonly name: string;
  readonly projectId: string;
}) {
  const removal = useStageRemoval(appId, projectId, name);
  const [asking, setAsking] = useState(false);
  // The Mate whose workspace this Stage's project is: HQ removes the Stage only with it, so the
  // same dialog names it and its press deletes that Mate.
  const ownMate = useOwnMateDelete(projectId);
  const waitsOnName = useDeletionWaitsOnName(
    ownMate?.deletion.kind === "waiting" ? ownMate.deletion.continueBy : undefined,
  );
  if (removal === undefined) return null;
  const facts: StageRemovalFacts =
    ownMate === undefined
      ? removal
      : {
          ...removal,
          stage: {
            ...removal.stage,
            mate: ownMate.name,
            mateDeletion: ownMate.deletion,
            mateWaitsOnName: waitsOnName,
          },
          going: removal.going || mateGoing(ownMate.deletion),
          sending: ownMate.pending,
          refused: ownMate.refused,
          remove: ownMate.remove ?? removal.remove,
        };
  return (
    <StageRemovalView
      {...facts}
      asking={asking}
      onAsk={() => {
        setAsking(true);
      }}
      onCancel={() => {
        setAsking(false);
      }}
    />
  );
}

/** The row and its dialog over their facts: pure, so the design flow draws each moment. */
export function StageRemovalView({
  stage,
  going,
  sending,
  refused,
  held,
  failed,
  remove,
  asking,
  onAsk,
  onCancel,
}: StageRemovalFacts & {
  /** The person opened the dialog; it shuts once HQ took the removal. */
  readonly asking: boolean;
  readonly onAsk: () => void;
  readonly onCancel: () => void;
}) {
  const said = stageRemovalSaid(stage);
  return (
    <Section data-stage-removal="" title={STAGE_REMOVAL_WORDS.section}>
      <Card size="rows">
        <List>
          <Row
            control={
              <Button disabled={going} onClick={onAsk} size="sm" variant="destructive-ghost">
                {said.open}
              </Button>
            }
            controlStays
            line={going ? said.going : said.line}
            lineWraps
            size="sm"
            title={STAGE_REMOVAL_WORDS.row}
          />
        </List>
      </Card>
      {failed === undefined ? null : (
        <Text render={<p />} role="alert" variant="error">
          {failed}
        </Text>
      )}
      <ZeropsDeleteDialog
        error={refused ?? null}
        held={held}
        name={said.name}
        onCancel={onCancel}
        onConfirm={remove}
        onOpenChange={(open) => {
          if (!open) onCancel();
        }}
        open={asking && !going}
        pending={sending}
        subject="Stage"
        words={said.words}
      />
    </Section>
  );
}
