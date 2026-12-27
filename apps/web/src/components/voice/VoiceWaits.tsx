/** Voice in Needs you, for the organization's Owners and Admins: who asks for it, and a key that broke. */
import { KeyRoundIcon } from "lucide-react";
import type { ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { PersonAvatar } from "~/components/zerops/primitives";
import { WaitRow } from "~/components/zerops/projects/NeedsYouWait";
import { WaitsCard } from "~/components/zerops/projects/ProjectCards";
import { OPENAI_LIMITS_URL } from "~/zerops/voice/voice.logic";

import { voiceAskWords, type VoiceStanding } from "./voiceStanding";

export function VoiceWaitsCard({
  standing,
  asking,
  onNotNow,
  organizationPage,
}: {
  readonly standing: VoiceStanding;
  /** Who waits for voice, by name. */
  readonly asking: ReadonlyArray<string>;
  readonly onNotNow: () => void;
  readonly organizationPage: ReactElement;
}) {
  const { organization, shared } = standing;
  const [first] = asking;
  const waits = [
    ...(shared !== null || first === undefined
      ? []
      : [
          {
            key: "voice-ask",
            row: (
              <WaitRow
                face={<PersonAvatar name={first} picture={null} size={24} />}
                stacked
                text={voiceAskWords(asking)}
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
                waitKey="voice-ask"
              />
            ),
          },
        ]),
    ...(shared?.trouble === undefined
      ? []
      : [
          {
            key: "voice-key",
            row: (
              <WaitRow
                face={<KeyRoundIcon className="size-4" />}
                stacked
                text={
                  shared.trouble === "refused"
                    ? `OpenAI refused ${organization}’s voice key. Nobody can call on it.`
                    : `${organization}’s voice key reached its monthly limit. Nobody can call on it.`
                }
                verb={
                  shared.trouble === "refused" ? (
                    <Button render={organizationPage} size="xs" variant="primary">
                      Replace it
                    </Button>
                  ) : (
                    <Button
                      render={<a href={OPENAI_LIMITS_URL} rel="noreferrer" target="_blank" />}
                      size="xs"
                      variant="primary"
                    >
                      Raise it at OpenAI ↗
                    </Button>
                  )
                }
                waitKey="voice-key"
              />
            ),
          },
        ]),
  ];
  return <WaitsCard name={organization} waits={waits} />;
}
