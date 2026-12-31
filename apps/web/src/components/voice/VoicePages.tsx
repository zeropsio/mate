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
  type useMadeUsage,
  type useVoiceUsage,
  useYourVoice,
} from "~/zerops/voice/useVoicePages";
import { VOICE_SOUNDS } from "~/zerops/voice/voice.logic";
import type { VoiceSplit } from "~/zerops/voice/voiceUsage.logic";

import { picturesAskWords } from "~/zerops/made/madeStanding";
import { useHqMediaKeys, useMediaKeys } from "~/zerops/voice/useMediaKeys";
import { voiceAskWords } from "~/zerops/voice/voiceStanding";

import { VoicePick } from "./voiceFields";
import { YOUR_VOICE } from "./voicePlaces";
import { MadeUsage } from "./MadeUsage";
import { MediaKeys, ownKeyFirstWords } from "./MediaKeys";
import { YourVoice } from "./VoiceSettings";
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

/** You › Voice and pictures: how the person's calls sound, then the keys of their own. */
export function YourVoicePage() {
  const { at, presses, several, chief } = useYourVoice();
  const keys = useMediaKeys("own");
  const shared = useHqMediaKeys()?.shared ?? [];
  if (at === null || keys === null) return <ReadingPage />;
  return (
    <SettingsPageContainer>
      <YourVoice
        chief={chief === undefined ? undefined : <ChiefVoice chief={chief} />}
        language={at.language}
        onLanguage={presses.speak}
        organization={at.standing.organization}
        several={several}
      />
      <MediaKeys
        {...keys}
        line={shared.length === 0 ? undefined : ownKeyFirstWords(keys.organization)}
      />
    </SettingsPageContainer>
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
            Voice and pictures for everyone belong to an organization. Choose one in the menu.
          </EmptyState>
        ) : (
          <EmptyState title="Voice and pictures for everyone are for owners and admins">
            {organization.name}’s owners and admins set it. Your own is on{" "}
            <InlineButton render={<Link to={YOUR_VOICE} />}>
              your Voice and pictures page
            </InlineButton>
            .
          </EmptyState>
        )}
      </Card>
    </SettingsPageContainer>
  );
}

/** Organization › Voice and pictures: the organization's keys, and who asks for one. */
function EveryonesVoice() {
  const { voice, pictures } = useOrganizationVoice();
  const asking = [
    ...(voice.length === 0 ? [] : [voiceAskWords(voice)]),
    ...(pictures.length === 0 ? [] : [picturesAskWords(pictures)]),
  ];
  const keys = useMediaKeys("organization");
  if (keys === null) return <ReadingPage />;
  return (
    <SettingsPageContainer>
      <MediaKeys {...keys} line={asking.length === 0 ? undefined : asking.join(" ")} />
    </SettingsPageContainer>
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

/** Usage › Pictures and videos. */
export function MadeMonthUsage({
  month: { shown, name, days, refresh, organization },
}: {
  readonly month: ReturnType<typeof useMadeUsage>;
}) {
  if (shown.state === "reading")
    return (
      <Card>
        <Loading height={298} label="Pictures and videos" shape="area" />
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
  return (
    <MadeUsage
      days={days}
      lead={() => undefined}
      month={name}
      organization={shown.whole ? undefined : organization}
      rows={shown.rows}
    />
  );
}
