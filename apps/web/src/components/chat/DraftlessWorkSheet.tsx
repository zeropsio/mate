/**
 * The side panel of work no Draft holds yet: its card in the chat in its expanded mode
 * (`WorkCardSheet`), the anatomy a Draft's sheet has. Its head is the card's at the sheet's scale
 * (the seat's mark where `#N` will stand, what the work is known by, ×), the card's path under it,
 * and its line grown into its steps: its Mate's Work under way, then Open a Draft, which is what
 * comes next. Its folds are what exists so far: Request, the person's words whole where the head
 * cuts them, and Files, what the Mate's copy holds with the way to its lines (`CopyFilesFold`).
 * Once its Mate stopped with no Draft it says so where its steps stood, over Open a Draft, the ask
 * the conversation's own line sends.
 *
 * `DraftlessWorkReview` draws it from what the conversation hands it (`useDraftlessPanel`), and
 * once its Mate opens the Draft it goes on as that Draft's sheet, in place.
 */
import { PROCESS_STEP_WORDS, WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  changeSitesNow,
  type ChangeCardFacts,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import { useEffect, useMemo } from "react";

import { useOpenReview } from "~/zerops/review";

import { Button } from "../ui/button";
import { Loading } from "../ui/loading";
import { Text } from "../ui/text";
import { ChangeHeadMeta } from "../zerops/addresses/ChangeSiteTiles";
import { ChangeCardExpanded, HeadSeat, WorkPath } from "../zerops/process/ChangeCard";
import { ProcessLine } from "../zerops/process/ProcessLine";
import { CopyFilesFold } from "../zerops/review/CopyFilesFold";
import { WorkCardSheet } from "../zerops/review/WorkSheet";
import { ReviewSection, useReviewFold } from "../zerops/review/ZeropsReviewSurface";
import { TaskBrief } from "../zerops/TaskBrief";
import { useDraftlessPanel, useDraftOfPanel, type DraftlessPanelRead } from "./draftlessPanel";

const NO_PRESS = () => {};

export function DraftlessWorkSheet({
  read,
  onClose,
}: {
  readonly read: DraftlessPanelRead;
  readonly onClose: () => void;
}) {
  const { name, mate, process, reader, app, held } = read;
  const requestFold = useReviewFold(true);
  const filesFold = useReviewFold(true);
  const facts = useMemo(
    (): ChangeCardFacts => ({ number: undefined, app, production: undefined }),
    [app],
  );
  return (
    <WorkCardSheet
      card={
        process === null ? (
          // Its Mate stopped with no Draft: where it stands, what happened, and the way on.
          <>
            <WorkPath
              app={app}
              at={0}
              failed={false}
              mate={mate}
              pulse={false}
              reader={reader}
              waits={false}
            />
            <div className="grid min-w-0 justify-items-start gap-3 pt-2">
              <Text render={<p />} variant="description">
                {WORK_CARD_WORDS.leftStopped(mate.name)}
              </Text>
              <Button onClick={read.onOpenDraft} size="md" variant="secondary">
                {PROCESS_STEP_WORDS.openDraft}
              </Button>
            </div>
          </>
        ) : (
          <ChangeCardExpanded
            facts={facts}
            number={undefined}
            onPress={NO_PRESS}
            process={process}
            reader={reader}
            steps={(run, yours) => (
              <ProcessLine process={process} reader={reader} run={run} yours={yours} />
            )}
            waits={false}
          />
        )
      }
      meta={
        process === null ? undefined : <ChangeHeadMeta sites={changeSitesNow(process, facts)} />
      }
      number={<HeadSeat knownBy={name.kind} number={undefined} size="sheet" />}
      onClose={onClose}
      title={name.words}
      // The person's own words are no title: they stand muted, at the line's weight.
      titleWords={
        name.kind === "request" ? (
          <span className="font-normal text-muted-foreground">{name.words}</span>
        ) : undefined
      }
    >
      {name.more === undefined ? null : (
        <ReviewSection fold={requestFold} title="Request">
          <TaskBrief surface={false} text={name.more} />
        </ReviewSection>
      )}
      <CopyFilesFold
        fold={filesFold}
        held={held}
        mate={mate.name}
        // The sheet covers the Code page it opens: it closes as the page shows.
        onOpenCode={
          read.onOpenCode === undefined
            ? undefined
            : () => {
                onClose();
                read.onOpenCode?.();
              }
        }
      />
    </WorkCardSheet>
  );
}

export function DraftlessWorkReview({
  target,
  onClose,
}: {
  readonly target: { readonly key: string };
  readonly onClose: () => void;
}) {
  const read = useDraftlessPanel(target.key);
  const openReview = useOpenReview();
  const draft = useDraftOfPanel(read);
  const groupId = read?.groupId;
  // Its Mate opened its Draft: the panel goes on as that Draft's, where it stands.
  useEffect(() => {
    if (draft === undefined || groupId === undefined) return;
    openReview({ kind: "change", groupId, number: draft });
  }, [draft, groupId, openReview]);
  if (read === null) return <Loading label="The work" shape="room" />;
  return <DraftlessWorkSheet onClose={onClose} read={read} />;
}
