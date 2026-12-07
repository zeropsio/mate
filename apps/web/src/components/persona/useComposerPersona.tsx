import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { MatePersona, ScopedThreadRef } from "@t3tools/contracts";
import { useCallback, useState } from "react";

import { Text } from "../ui/text";
import { ConnectedPersonaPicker } from "./PersonaPicker";
import { NO_PERSONA, type WrittenPersona } from "./PersonaPanel.logic";
import { composerPersonaPresentation } from "./PersonaPicker.logic";
import { openConversationPersonaSheet } from "./PersonaSheet";
import { useWriteMatePersona } from "./useWriteMatePersona";

export interface ComposerPersonaInput {
  readonly mate: string;
  readonly automated: boolean;
  readonly mayChange: boolean;
  readonly available: boolean;
  readonly persona: MatePersona | null | undefined;
  readonly written: WrittenPersona;
}

export function useComposerPersona(
  thread: ScopedThreadRef,
  input: ComposerPersonaInput | undefined,
) {
  const threadKey = scopedThreadKey(thread);
  const write = useWriteMatePersona(thread.environmentId, input?.mate ?? null);
  const [press, setPress] = useState<{
    readonly threadKey: string;
    readonly persona: MatePersona | null;
    readonly failure: string | null;
  } | null>(null);
  const current = press?.threadKey === threadKey ? press : null;
  const pending = current?.failure === null ? current : undefined;
  const failure = current?.failure ?? null;
  const clearFailure = useCallback(() => {
    setPress((live) => (live?.threadKey === threadKey && live.failure !== null ? null : live));
  }, [threadKey]);
  if (input === undefined) return { control: null, failure: null, clearFailure };

  const presentation = composerPersonaPresentation(input);
  const control =
    presentation === "control" ? (
      <ConnectedPersonaPicker
        key={threadKey}
        mate={input.mate}
        automated={input.automated}
        persona={input.persona}
        written={input.written}
        available={input.available}
        pending={pending}
        onOpenSheet={(group) =>
          openConversationPersonaSheet({ threadKey, ...(group && { group }) })
        }
        onPick={(persona) => {
          if (pending !== undefined) return;
          const mine = { threadKey, persona, failure: null };
          setPress(mine);
          void write(persona).then((reason) => {
            setPress((live) => {
              if (live !== mine) return live;
              if (reason === null) return null;
              return {
                ...mine,
                failure: `Couldn't switch to ${persona?.name ?? NO_PERSONA}. ${reason}`,
              };
            });
          });
        }}
      />
    ) : presentation === "words" ? (
      <ComposerPersonaWords name={input.persona?.name} />
    ) : null;
  return { control, failure, clearFailure };
}

export function ComposerPersonaWords({ name }: { readonly name: string | undefined }) {
  return name === undefined ? null : (
    <Text className="min-w-[6ch]" data-composer-persona-words="" truncate variant="remark">
      {name}
    </Text>
  );
}
