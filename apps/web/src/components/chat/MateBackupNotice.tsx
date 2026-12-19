/**
 * What a Mate's conversation says about its daily backup after its disk was lost: while the backup
 * cannot be read yet, a gate where the composer stands (the Mate takes no message, so nothing is
 * written over what comes back); once it came back, one notice under the last conversation.
 *
 * @module chat/MateBackupNotice
 */
import { HistoryIcon, TriangleAlertIcon } from "lucide-react";

import type { HourClock } from "@t3tools/shared/dateWords";

import {
  restoredWords,
  waitWords,
  type MateBackupWait,
} from "~/components/settingsNext/mates/mateBackup.logic";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";

export type MateBackupNoticeValue =
  | { readonly kind: "waiting"; readonly mate: string; readonly why: MateBackupWait }
  | {
      readonly kind: "restored";
      readonly copyAt: string;
      readonly clock: HourClock;
      readonly timeZone?: string;
    };

export function MateBackupNotice({
  notice,
  onStartWithout,
  onTryAgain,
}: {
  readonly notice: MateBackupNoticeValue;
  readonly onStartWithout?: () => void;
  readonly onTryAgain?: () => void;
}) {
  if (notice.kind === "restored")
    return (
      <Alert
        data-mate-backup-notice="restored"
        icon={<HistoryIcon />}
        surface="tint"
        variant="info"
      >
        <AlertDescription>
          {restoredWords(notice.copyAt, notice.clock, notice.timeZone)}
        </AlertDescription>
      </Alert>
    );
  return (
    <Alert
      controlAlignment="first-line"
      data-mate-backup-notice="waiting"
      icon={<TriangleAlertIcon />}
      surface="block"
      variant="warning"
    >
      <AlertTitle>{notice.mate}'s conversations are not back yet</AlertTitle>
      <AlertDescription>
        Its disk was lost and {waitWords(notice.why)}. {notice.mate} takes no message until they are
        back, so nothing is written over them. Starting without them leaves them in the backup.
      </AlertDescription>
      {/* Its presses stand under its words, so a phone keeps the words a column's width. */}
      <div className="mt-3 flex flex-wrap gap-2">
        {notice.why === "unreachable" ? (
          <Button size="sm" variant="outline" onClick={onTryAgain}>
            Try again
          </Button>
        ) : null}
        <Button size="sm" variant="outline" onClick={onStartWithout}>
          Start without them
        </Button>
      </div>
    </Alert>
  );
}
