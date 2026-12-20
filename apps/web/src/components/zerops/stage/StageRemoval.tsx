/**
 * A Stage's removal on its own page, as a project's Delete stands on its page: one row that says
 * what goes, its red *Remove …* that opens the app's delete dialog (`ZeropsDeleteDialog`) with
 * what goes and what stays, the name typed where its project and data go, and HQ's refusal under
 * the dialog's press; while HQ removes it, the row says so.
 */
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { useOwnMateDelete } from "~/components/zerops/mateActions/useMateActions";
import { ZeropsDeleteDialog } from "~/components/zerops/ZeropsDeleteDialog";
import { deleteMateVerb } from "~/components/zerops/ZeropsDeleteMateDialog.logic";
import { STAGE_REMOVAL_WORDS, stageOwnMateSaid, stageRemovalSaid } from "~/zerops/stage.logic";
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
  // The Mate whose workspace this Stage's project is: HQ removes the Stage only with it.
  const ownMate = useOwnMateDelete(projectId);
  if (removal === undefined) return null;
  if (ownMate !== undefined) return <StageRemovalThroughMate ownMate={ownMate} removal={removal} />;
  return (
    <StageRemovalView
      {...removal}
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

/** A Stage holding its own Mate: its row names that Mate and presses its Delete. */
function StageRemovalThroughMate({
  ownMate,
  removal,
}: {
  readonly ownMate: NonNullable<ReturnType<typeof useOwnMateDelete>>;
  readonly removal: StageRemovalFacts;
}) {
  return (
    <>
      <StageRemovalView
        {...removal}
        asking={false}
        onAsk={noop}
        onCancel={noop}
        ownMate={{ name: ownMate.name, onDelete: ownMate.onDelete }}
      />
      {ownMate.dialogs}
    </>
  );
}

const noop = () => {};

/** The row and its dialog over their facts: pure, so the design flow draws each moment. */
export function StageRemovalView({
  stage,
  going,
  sending,
  refused,
  failed,
  remove,
  asking,
  onAsk,
  onCancel,
  ownMate,
}: StageRemovalFacts & {
  /** The Mate this Stage is the own Stage of, and its Delete; `undefined` where it holds none. */
  readonly ownMate?: { readonly name: string; readonly onDelete: (() => void) | undefined };
  /** The person opened the dialog; it shuts once HQ took the removal. */
  readonly asking: boolean;
  readonly onAsk: () => void;
  readonly onCancel: () => void;
}) {
  const said = stageRemovalSaid(stage);
  if (ownMate !== undefined)
    return (
      <Section data-stage-removal="own-mate" title={STAGE_REMOVAL_WORDS.section}>
        <Card size="rows">
          <List>
            <Row
              control={
                <Button
                  disabled={ownMate.onDelete === undefined}
                  onClick={ownMate.onDelete}
                  size="sm"
                  variant="destructive-ghost"
                >
                  {deleteMateVerb(ownMate.name)}
                </Button>
              }
              controlStays
              line={stageOwnMateSaid(stage.name, ownMate.name)}
              lineWraps
              size="sm"
              title={STAGE_REMOVAL_WORDS.row}
            />
          </List>
        </Card>
      </Section>
    );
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
        asksName={said.asksName}
        error={refused ?? null}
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
