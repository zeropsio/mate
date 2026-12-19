/**
 * A Mate's conversation after its disk was lost: the gate where the composer stands while the
 * backup cannot be read yet, and the notice once it came back.
 */
import type { ComponentProps } from "react";

import { MateBackupNotice, type MateBackupNoticeValue } from "~/components/chat/MateBackupNotice";
import { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import { emptyAfterLostDisk, restoredFromBackup } from "./mate-notice.fixtures";
import states from "./mate-backup-conversation.states";
import { defineFlow, withRunCards } from "./mount";

const Timeline = withRunCards(MessagesTimeline, (props) => props);
type TimelineProps = ComponentProps<typeof Timeline>;

function BackupConversation({
  notice,
  ...timeline
}: TimelineProps & { readonly notice: MateBackupNoticeValue }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        <Timeline {...(timeline as TimelineProps)} />
      </div>
      <div className="mx-auto w-full max-w-3xl px-3 pb-4 sm:px-5">
        <MateBackupNotice notice={notice} />
      </div>
    </div>
  );
}

const withNotice = <Fixture extends { readonly props: TimelineProps }>(
  fixture: Fixture,
  notice: MateBackupNoticeValue,
) => ({ ...fixture, props: { ...fixture.props, notice } });

export default defineFlow(states, {
  view: BackupConversation,
  frame: "page",
  states: {
    "B-waiting-unreachable": withNotice(emptyAfterLostDisk(), {
      kind: "waiting",
      mate: "Wren",
      why: "unreachable",
    }),
    "B-waiting-newer": withNotice(emptyAfterLostDisk(), {
      kind: "waiting",
      mate: "Wren",
      why: "newer",
    }),
    "B-restored": withNotice(restoredFromBackup(), {
      kind: "restored",
      copyAt: "2026-12-19T03:12:00Z",
      clock: "24-hour",
      timeZone: "Europe/Prague",
    }),
  },
});
