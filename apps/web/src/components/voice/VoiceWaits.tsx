/** Voice in Needs you, for the organization's Owners and Admins: who asks for it, and a key that broke. */
import { KeyRoundIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { WaitRow } from "~/components/zerops/projects/WaitRow";
import { voiceMend, type VoiceTrouble } from "~/zerops/voice/voice.logic";
import { voiceAskWords, voiceKeyWords } from "~/zerops/voice/voiceStanding";

/** Everybody who asks, in one row: one key answers them all. */
export function VoiceAskWait({
  names,
  face,
  onNotNow,
  organizationPage,
  waitKey,
}: {
  readonly names: ReadonlyArray<string>;
  readonly face: ReactNode;
  readonly onNotNow: () => void;
  readonly organizationPage: ReactElement;
  readonly waitKey: string;
}) {
  return (
    <WaitRow
      face={face}
      stacked
      text={voiceAskWords(names)}
      verb={
        <span className="flex gap-1.5">
          <Button render={organizationPage} size="xs" variant="primary">
            Turn on voice
          </Button>
          <Button onClick={onNotNow} size="xs" variant="ghost">
            Not now
          </Button>
        </span>
      }
      waitKey={waitKey}
    />
  );
}

export function VoiceKeyWait({
  organization,
  trouble,
  organizationPage,
  waitKey,
}: {
  readonly organization: string;
  readonly trouble: VoiceTrouble;
  readonly organizationPage: ReactElement;
  readonly waitKey: string;
}) {
  const mend = voiceMend(trouble);
  return (
    <WaitRow
      face={<KeyRoundIcon className="size-4" />}
      stacked
      text={voiceKeyWords(organization, trouble)}
      verb={
        mend === null ? (
          <Button render={organizationPage} size="xs" variant="primary">
            Replace it
          </Button>
        ) : (
          <Button
            render={<a href={mend.href} rel="noreferrer" target="_blank" />}
            size="xs"
            variant="primary"
          >
            {mend.does} at OpenAI ↗
          </Button>
        )
      }
      waitKey={waitKey}
    />
  );
}
