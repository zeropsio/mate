/**
 * Voice and pictures in Needs you, for the organization's Owners and Admins: who asks for one, and
 * a key that broke.
 */
import { KeyRoundIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { WaitRow } from "~/components/zerops/projects/WaitRow";
import { picturesAskWords, picturesKeyWords, PROVIDER_PAGES } from "~/zerops/made/madeStanding";
import { voiceMend, type VoiceTrouble } from "~/zerops/voice/voice.logic";
import { voiceAskWords, voiceKeyWords } from "~/zerops/voice/voiceStanding";

const ASKS = {
  voice: { words: voiceAskWords, press: "Turn on voice" },
  pictures: { words: picturesAskWords, press: "Turn on pictures" },
};

/** Everybody who asks for it, in one row: one key answers them all. */
export function MediaAskWait({
  asksFor,
  names,
  face,
  notNow,
  onNotNow,
  organizationPage,
  waitKey,
}: {
  readonly asksFor: "voice" | "pictures";
  readonly names: ReadonlyArray<string>;
  readonly face: ReactNode;
  /** What the press that turns them down says (`mediaNotNowWord`). */
  readonly notNow: string;
  readonly onNotNow: () => void;
  readonly organizationPage: ReactElement;
  readonly waitKey: string;
}) {
  const { words, press } = ASKS[asksFor];
  return (
    <WaitRow
      face={face}
      stacked
      text={words(names)}
      verb={
        <span className="flex flex-wrap gap-1.5">
          <Button render={organizationPage} size="xs" variant="primary">
            {press}
          </Button>
          <Button onClick={onNotNow} size="xs" variant="ghost">
            {notNow}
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
    <KeyWait
      mend={mend === null ? null : { label: `${mend.does} at OpenAI ↗`, href: mend.href }}
      organizationPage={organizationPage}
      text={voiceKeyWords(organization, trouble)}
      waitKey={waitKey}
    />
  );
}

/** The organization's OpenRouter key, refused or out of credit. */
export function PicturesKeyWait({
  organization,
  reason,
  organizationPage,
  waitKey,
}: {
  readonly organization: string;
  readonly reason: "key-refused" | "no-credit";
  readonly organizationPage: ReactElement;
  readonly waitKey: string;
}) {
  return (
    <KeyWait
      mend={
        reason === "no-credit"
          ? { label: "Add credit at OpenRouter ↗", href: PROVIDER_PAGES.openrouter.credit }
          : null
      }
      organizationPage={organizationPage}
      text={picturesKeyWords(`${organization}’s key`, reason)}
      waitKey={waitKey}
    />
  );
}

/** A broken key: mended at its provider, or replaced where only another key helps. */
function KeyWait({
  text,
  mend,
  organizationPage,
  waitKey,
}: {
  readonly text: string;
  readonly mend: { readonly label: string; readonly href: string } | null;
  readonly organizationPage: ReactElement;
  readonly waitKey: string;
}) {
  return (
    <WaitRow
      face={<KeyRoundIcon className="size-4" />}
      stacked
      text={text}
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
            {mend.label}
          </Button>
        )
      }
      waitKey={waitKey}
    />
  );
}
