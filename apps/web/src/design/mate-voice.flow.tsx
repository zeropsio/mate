import {
  MateVoicePageView,
  type MateVoicePageViewProps,
} from "~/components/settingsNext/mates/MateVoicePage";
import { MateVoiceDialog } from "~/components/settingsNext/mates/MateVoiceDialog";
import { SettingsSubPage } from "~/components/settingsNext/SettingsSubPage";
import { Page } from "~/components/ui/page";

import states from "./mate-voice.states";
import { defineFlow } from "./mount";

type VoiceState = MateVoicePageViewProps & { readonly overChat?: boolean };

/** The Voice page as Mate Settings draws it: under the Mate's trail, in the page's column. */
function MateSettingsVoice({ overChat = false, ...props }: VoiceState) {
  return overChat ? (
    <MateVoiceDialog mateName={props.mateName} onOpenChange={() => undefined} open>
      <MateVoicePageView {...props} />
    </MateVoiceDialog>
  ) : (
    <Page>
      <SettingsSubPage trail={[{ label: props.mateName }, { label: "Voice" }]}>
        <MateVoicePageView {...props} />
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
  onSpeech: answer,
} as const;
const none = { key: null };
const key = (mine: boolean, extra: object = {}) => ({
  key: {
    mine,
    ...(mine ? { hint: "x7Qa" } : {}),
    sound: "vesper" as const,
    addedAt: "2026-12-21T19:00:00.000Z",
    ...extra,
  },
});
const typed = "sk-design-state";

export default defineFlow<(typeof states.states)[number], VoiceState>(states, {
  view: MateSettingsVoice,
  frame: "page",
  states: {
    "no-key": { ...base, state: none },
    checking: { ...base, state: none, initialForm: { typed, checking: true } },
    refused: {
      ...base,
      state: none,
      initialForm: {
        typed,
        refused: { text: "OpenAI refused this key. Check that you copied all of it." },
      },
    },
    weak: {
      ...base,
      state: none,
      initialForm: {
        typed,
        refused: {
          text: "This key may not use the voice model. Allow it at ",
          link: { label: "OpenAI ↗", href: "https://platform.openai.com/api-keys" },
          rest: ", or use another key.",
        },
      },
    },
    mine: { ...base, state: key(true, { language: "cs" }) },
    "no-language": { ...base, state: key(true) },
    "refused-later": { ...base, state: key(true, { language: "cs", refused: "key-refused" }) },
    "limit-later": {
      ...base,
      state: key(true, { language: "cs", refused: "no-credit", limit: "key" }),
    },
    chief: {
      ...base,
      mateName: "Chief",
      overChat: true,
      state: key(true, { language: "cs", refused: "key-refused" }),
    },
    other: { ...base, keyOwner: "Theo", state: key(false) },
    reader: { ...base, writable: false, state: none },
    ownerless: { ...base, writable: false, ownerless: true, state: none },
  },
});
