import { InlineButton } from "~/components/ui/button";

import type { VoiceWords } from "~/zerops/voice/voice.logic";

/** One of voice's sentences, with the link it may hold. */
export function VoiceSentence({ words }: { readonly words: VoiceWords }) {
  return (
    <>
      {words.text}
      {words.link === undefined ? null : (
        <InlineButton render={<a href={words.link.href} rel="noreferrer" target="_blank" />}>
          {words.link.label}
        </InlineButton>
      )}
      {words.rest}
    </>
  );
}
