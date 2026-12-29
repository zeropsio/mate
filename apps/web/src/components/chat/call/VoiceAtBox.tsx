/**
 * Voice set up at the message box: the card at the phone for what is missing before a call, and the
 * line over the box that says that voice came or that its key broke.
 */
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

import {
  askForShared,
  VoiceCard,
  type VoiceCardProps,
  VoiceCardSurface,
  VoiceLine,
} from "~/components/voice/VoiceSetUp";
import {
  adminNames,
  adminsTold,
  voicePayer,
  voiceTrouble,
  voiceTroubleWords,
} from "~/zerops/voice/voiceStanding";
import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import {
  checkEnds,
  keptThenCall,
  type SpokenLanguage,
  voiceMend,
} from "~/zerops/voice/voice.logic";
import { useVoicePresses, useVoiceStanding } from "~/zerops/voice/useVoice";

export interface VoiceAtBoxProps {
  /** The conversation of the box, by its key. */
  readonly place: string;
  readonly mateName: string;
  readonly chief: boolean;
  /** The Mate builds a call for HQ; one from before has to update first. */
  readonly builds: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly phone: RefObject<HTMLElement | null>;
  /** The room over the box while no call's own line stands there. */
  readonly lane: HTMLElement | null;
  readonly language: SpokenLanguage;
  readonly onLanguage: (language: SpokenLanguage) => void;
  readonly onCall: () => void;
  readonly onSettings: () => void;
}

export function VoiceAtBox({
  place,
  mateName,
  chief,
  builds,
  open,
  onOpenChange,
  phone,
  lane,
  language,
  onLanguage,
  onCall,
  onSettings,
}: VoiceAtBoxProps) {
  const at = useVoiceStanding();
  const { saveOwn, saveShared, removeOwn, ask, takeBack, checkAgain } = useVoicePresses();
  const troubled = at !== null && checkEnds(voiceTrouble(at.standing));
  useEffect(() => {
    if (open && troubled) checkAgain();
  }, [checkAgain, troubled, open]);
  // The card as it stands open now: closed or in another conversation, it is another one.
  const card = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    card.current = open ? Symbol(place) : null;
    return () => {
      card.current = null;
    };
  }, [open, place]);
  if (at === null) return null;
  const { voice, standing } = at;
  const onSave: VoiceCardProps["onSave"] = (key, who) => {
    const typedIn = card.current;
    return keptThenCall(
      who === "me"
        ? saveOwn(key, language, at?.voice.own ?? null)
        : saveShared(key, at?.voice.shared ?? null, language),
      () => typedIn !== null && card.current === typedIn,
      onCall,
    );
  };
  const trouble = voiceTrouble(standing);
  const names = adminNames(standing);
  const mends = standing.own !== null || standing.admin;
  const press = (words: string) => (
    <InlineButton onClick={() => onOpenChange(true)}>{words}</InlineButton>
  );
  const line =
    trouble !== undefined ? (
      <VoiceLine
        failed
        press={press(mends ? (voiceMend(trouble)?.does ?? "Replace it") : "Use your own key")}
      >
        {`${voiceTroubleWords(standing, trouble)}${mends ? "" : ` ${adminsTold(standing)}`}`}
      </VoiceLine>
    ) : at.ask !== null && !standing.admin && voicePayer(standing) === "shared" ? (
      <VoiceLine press={press(`Call ${mateName}`)}>
        {`${standing.shared?.by ?? names} turned on voice for everyone in ${standing.organization}.`}
      </VoiceLine>
    ) : null;
  return (
    <>
      {lane === null || line === null
        ? null
        : createPortal(<div className="relative z-20 mx-auto w-full max-w-3xl">{line}</div>, lane)}
      <VoiceCardSurface
        anchor={phone}
        label={`Talk with ${mateName}`}
        onOpenChange={onOpenChange}
        open={open}
      >
        {builds ? (
          <VoiceCard
            ask={at.ask}
            chief={chief}
            language={language}
            mateName={mateName}
            onAsk={ask}
            onCall={onCall}
            onLanguage={onLanguage}
            onSave={onSave}
            onSettings={onSettings}
            onTakeBack={takeBack}
            onUseShared={() => {
              onOpenChange(false);
              void askForShared(standing.organization).then((yes) => {
                if (yes) removeOwn(voice.own);
              });
            }}
            standing={standing}
          />
        ) : (
          <Text render={<p />} variant="description">
            {mateName} needs an update before you can talk.
          </Text>
        )}
      </VoiceCardSurface>
    </>
  );
}
