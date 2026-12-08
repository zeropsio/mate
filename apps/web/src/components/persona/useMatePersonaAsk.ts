import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import { useState } from "react";

import { matePersonaAsked } from "~/components/zerops/matePersonaAsk.logic";
import { serverEnvironment } from "~/state/server";
import { zeropsMateAt } from "~/zerops/mateIdentities";
import { useMateReach } from "~/zerops/useMateReadOnly";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { personaFromTemplate } from "./PersonaPanel.logic";
import { openConversationPersonaSheet } from "./PersonaSheet";
import { useWriteMatePersona } from "./useWriteMatePersona";

/** The Mate works as its agent does. Never a template's id. */
export const PERSONA_OWN_WAY = "own-way";

export interface MatePersonaView {
  readonly mateName: string;
  readonly saving: string | null;
  readonly failure: { readonly choice: string; readonly words: string } | null;
  readonly onPick: (key: string) => void;
  readonly onOpenPersonaSheet: () => void;
}

/**
 * The first-pass sentence leaves once the Mate's settings show a persona; only someone who may
 * write those settings is offered it.
 */
export function useMatePersona(input: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  readonly here: boolean;
  readonly setup?: { readonly written: boolean };
}): MatePersonaView | null {
  const { environmentId, threadRef } = input;
  const found = zeropsMateAt(useZeropsMateDirectory(), environmentId);
  const mate = found.kind === "mate" ? found.mate : null;
  const viewer = useZeropsSessionOptional()?.user?.id;
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const mayChange = useMateReach(environmentId).operate;
  const write = useWriteMatePersona(environmentId, mate?.name ?? null);
  const [press, setPress] = useState<{
    readonly environmentId: EnvironmentId;
    readonly choice: string;
    readonly words: string | null;
  } | null>(null);
  if (
    !input.here ||
    !mayChange ||
    threadRef === null ||
    mate === null ||
    mate.chief === true ||
    settings?.persona !== null
  ) {
    return null;
  }
  if (
    input.setup !== undefined &&
    !matePersonaAsked({
      persona: settings.persona,
      madeBy: mate.madeBy ?? mate.standUp?.by,
      viewer,
      written: input.setup.written,
    })
  ) {
    return null;
  }
  const current = press?.environmentId === environmentId ? press : null;
  const saving = current?.words === null ? current.choice : null;
  return {
    mateName: mate.name,
    saving,
    failure: current?.words == null ? null : { choice: current.choice, words: current.words },
    onOpenPersonaSheet: () =>
      openConversationPersonaSheet({ threadKey: scopedThreadKey(threadRef) }),
    onPick(choice) {
      if (saving !== null) return;
      const template = PREMADE_PERSONA_TEMPLATES.find(
        (candidate) => candidate.about === "you" && candidate.id === choice,
      );
      if (template === undefined) return;
      const mine = { environmentId, choice, words: null };
      setPress(mine);
      void write(personaFromTemplate("premade", template)).then((failure) => {
        setPress((live) =>
          live === mine
            ? failure === null
              ? null
              : { ...mine, words: `Couldn't save it. ${failure}` }
            : live,
        );
      });
    },
  };
}

export function useMatePersonaAsk(input: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  readonly here: boolean;
  readonly written: boolean;
}): MatePersonaView | null {
  return useMatePersona({ ...input, setup: { written: input.written } });
}
