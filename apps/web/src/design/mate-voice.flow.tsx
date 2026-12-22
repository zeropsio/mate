import {
  MateVoicePageView,
  type MateVoicePageViewProps,
} from "~/components/settingsNext/mates/MateVoicePage";
import { SettingsSubPage } from "~/components/settingsNext/SettingsSubPage";
import { Page } from "~/components/ui/page";

import states from "./mate-voice.states";
import { defineFlow } from "./mount";

/** The Voice page as Mate Settings draws it: under the Mate's trail, in the page's column. */
function MateSettingsVoice(props: MateVoicePageViewProps) {
  return (
    <Page>
      <SettingsSubPage trail={[{ label: props.mateName }, { label: "Voice" }]}>
        <MateVoicePageView key={props.initialEditing ? "adding" : "shown"} {...props} />
      </SettingsSubPage>
    </Page>
  );
}

const answer = async () => null;
const base = {
  mateName: "Nova",
  writable: true,
  onSave: answer,
  onRemove: answer,
  onLanguage: answer,
} as const;
const key = (mine: boolean, extra: object = {}) => ({
  key: { mine, hint: "x7Qa", addedAt: "2026-12-21T19:00:00.000Z", ...extra },
  calling: false,
});

export default defineFlow<(typeof states.states)[number], MateVoicePageViewProps>(states, {
  view: MateSettingsVoice,
  frame: "page",
  states: {
    "no-key": { ...base, state: { key: null, calling: false } },
    adding: { ...base, state: { key: null, calling: false }, initialEditing: true },
    mine: { ...base, state: key(true, { language: "cs" }) },
    other: { ...base, state: key(false) },
    refused: { ...base, state: key(true, { refused: "key-refused" }) },
    reader: { ...base, writable: false, state: key(false) },
  },
});
