/**
 * You › Voice and pictures, the calls' half: the language a person speaks and how their Chief
 * sounds. The keys their calls run on stand with every media key (`MediaKeys`).
 */
import type { ReactNode } from "react";

import { SettingsGroup, SettingsRow } from "~/components/settings/settingsLayout";
import { type SpokenLanguage, SPOKEN_LANGUAGES } from "~/zerops/voice/voice.logic";

import { VoicePick } from "./voiceFields";
import { VoiceLeaves } from "./VoiceSetUp";

export interface YourVoiceProps {
  readonly organization: string;
  readonly language: SpokenLanguage;
  readonly onLanguage: (language: SpokenLanguage) => void;
  /** Several organizations: what they speak is said for this one. */
  readonly several?: boolean | undefined;
  /** How the person's Chief Mate sounds, whose own page has no settings. */
  readonly chief?: ReactNode;
}

/** You › Voice and pictures, the calls' own half: what the person speaks, how their Chief sounds. */
export function YourVoice({
  organization,
  language,
  onLanguage,
  several = false,
  chief,
}: YourVoiceProps) {
  return (
    <div className="grid gap-3">
      <SettingsGroup
        line="Talk with your Mate out loud: press its face beside Send."
        title={`Your calls in ${organization}`}
      >
        <SettingsRow
          control={
            <VoicePick
              choices={SPOKEN_LANGUAGES}
              name="Language you speak"
              onPick={onLanguage}
              value={language}
            />
          }
          description={
            several ? `Your Mates in ${organization} speak it too.` : "Your Mates speak it too."
          }
          title="Language you speak"
        />
        {chief}
      </SettingsGroup>
      <div className="px-3">
        <VoiceLeaves />
      </div>
    </div>
  );
}
