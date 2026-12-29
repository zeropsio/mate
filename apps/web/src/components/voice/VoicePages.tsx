/** You › Voice, Organization › Voice, and Usage › Voice as HQ says them. */
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { SettingsPageContainer, SettingsRow } from "~/components/settings/settingsLayout";
import { InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { MateFace, PersonAvatar } from "~/components/zerops/primitives";
import {
  useMateSound,
  useOrganizationVoice,
  useVoiceOrganization,
  type useVoiceUsage,
  useYourVoice,
} from "~/zerops/voice/useVoicePages";
import { VOICE_SOUNDS } from "~/zerops/voice/voice.logic";
import type { VoiceSplit } from "~/zerops/voice/voiceUsage.logic";

import { VoicePick } from "./voiceFields";
import { organizationVoiceLink, voiceUsagePage, YOUR_VOICE } from "./voicePlaces";
import { OrganizationVoice, YourVoice } from "./VoiceSettings";
import { VoiceUsage } from "./VoiceUsage";

const ReadingPage = () => (
  <SettingsPageContainer>
    <Loading height={176} label="Voice" shape="area" />
  </SettingsPageContainer>
);

type Chief = NonNullable<ReturnType<typeof useYourVoice>["chief"]>;

function ChiefVoice({ chief }: { readonly chief: Chief }) {
  const voice = useMateSound(chief);
  return voice === null ? null : (
    <SettingsRow
      control={
        <VoicePick
          choices={VOICE_SOUNDS}
          name="Your Chief Mate’s voice"
          onPick={voice.pick}
          value={voice.sound}
        />
      }
      description="Each of your Mates sets its own on its page."
      title="Your Chief Mate’s voice"
    />
  );
}

/** You › Voice. */
export function YourVoicePage() {
  const { at, presses, elsewhere, several, chief } = useYourVoice();
  if (at === null) return <ReadingPage />;
  const { voice, standing, ask, language } = at;
  return (
    <YourVoice
      ask={ask}
      chief={chief === undefined ? undefined : <ChiefVoice chief={chief} />}
      elsewhere={elsewhere}
      language={language}
      onAsk={presses.ask}
      onLanguage={presses.speak}
      onRemove={() => presses.removeOwn(voice.own)}
      onSave={(key) => presses.saveOwn(key, language, voice.own)}
      onTakeBack={presses.takeBack}
      organizationPage={standing.admin ? organizationVoiceLink : undefined}
      several={several}
      standing={standing}
    />
  );
}

/** Organization › Voice, offered to its Owners and Admins: an address typed by hand reads nothing. */
export function OrganizationVoicePage() {
  const organization = useVoiceOrganization();
  if (organization?.admin === true) return <EveryonesVoice />;
  return (
    <SettingsPageContainer>
      <Card>
        {organization === null ? (
          <EmptyState title="No organization chosen">
            Voice for everyone belongs to an organization. Choose one in the menu.
          </EmptyState>
        ) : (
          <EmptyState title="Voice for everyone is for owners and admins">
            {organization.name}’s owners and admins set it. Your own is on{" "}
            <InlineButton render={<Link to={YOUR_VOICE} />}>your Voice page</InlineButton>.
          </EmptyState>
        )}
      </Card>
    </SettingsPageContainer>
  );
}

function EveryonesVoice() {
  const { standing, shared, presses, month, waiting } = useOrganizationVoice();
  if (standing === null) return <ReadingPage />;
  return (
    <OrganizationVoice
      month={month}
      onRemove={() => presses.removeShared(shared)}
      onSave={(key) => presses.saveShared(key, shared)}
      standing={standing}
      usagePage={voiceUsagePage}
      waiting={waiting}
    />
  );
}

/** Usage › Voice. */
export function VoiceMonthUsage({
  month: { shown, name, days, refresh, picture, face },
}: {
  readonly month: ReturnType<typeof useVoiceUsage>;
}) {
  if (shown.state === "reading")
    return (
      <Card>
        <Loading height={298} label="Voice" shape="area" />
      </Card>
    );
  if (shown.state === "failed")
    return (
      <Card>
        <EmptyState action={<InlineButton onClick={refresh}>Try again</InlineButton>} size="list">
          {shown.words}
        </EmptyState>
      </Card>
    );
  const lead = (who: string, by: VoiceSplit, key: string): ReactNode => {
    if (by === "project") return undefined;
    if (by === "person") return <PersonAvatar name={who} picture={picture(key)} size={24} />;
    return <MateFace {...face(key)} size={24} state="idle" />;
  };
  return <VoiceUsage {...shown.month} days={days} lead={lead} month={name} />;
}
