/**
 * A new Mate's ask for its persona where it stands (`matePersonaAsked`): what the Mate works as
 * now, and the press that changes it. One press on a choice writes it to the Mate's settings, as
 * the Persona page does; what is lit is always what the Mate holds, so a press reads as saving
 * until the Mate shows it. Asked on this screen, it stays to say how it was answered until the
 * screen goes.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import { useState } from "react";

import { matePersonaAsked } from "~/components/zerops/matePersonaAsk.logic";
import { useRightPanelStore } from "~/rightPanelStore";
import {
  useEnvironmentConversationsRead,
  useServerConfigs,
  useThreadShells,
} from "~/state/entities";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { zeropsMateAt } from "~/zerops/mateIdentities";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { personaFromTemplate } from "./PersonaPanel.logic";

/** When the Mate asks: while it sets its project up, or before its person's first message. */
export type PersonaAskMoment = "setup" | "start";

/** How long a saved persona may take to show on the Mate before the ask says it has not. */
const SHOWN_WAIT_MS = 10_000;

export interface MatePersonaAskView {
  readonly mateName: string;
  readonly project: string;
  readonly moment: PersonaAskMoment;
  /**
   * What the Mate works as now: its persona's name, and which of the ask's choices it is
   * (`PERSONA_CHOICES`), `null` for one written by hand or taken from elsewhere. `null`: none yet.
   */
  readonly persona: { readonly name: string; readonly choice: string | null } | null;
  /** The choice pressed, until the Mate shows it. */
  readonly saving: string | null;
  /** Why the last press did not take, and the choice it was for. */
  readonly failure: { readonly choice: string; readonly words: string } | null;
  /** Saves the choice as the Mate's persona. */
  readonly onPick: (key: string) => void;
  readonly onOpenPersonaPage: () => void;
}

export function useMatePersonaAsk(input: {
  readonly environmentId: EnvironmentId;
  /** The conversation it stands in, a draft's included: where the Persona page opens. */
  readonly threadRef: ScopedThreadRef | null;
  readonly moment: PersonaAskMoment;
  /** The place can hold the ask: the setup's ask is on screen, or the Mate's first draft is. */
  readonly here: boolean;
  /** Its person has written to it where the ask stands. */
  readonly written: boolean;
}): MatePersonaAskView | null {
  const { environmentId, threadRef } = input;
  const found = zeropsMateAt(useZeropsMateDirectory(), environmentId);
  const mate = found?.kind === "mate" ? found.mate : undefined;
  const viewer = useZeropsSessionOptional()?.user?.id;
  const config = useServerConfigs().get(environmentId);
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
    reportDefect: false,
  });
  const persona = settings === null ? undefined : settings.persona;
  const asked =
    input.here &&
    mate !== undefined &&
    matePersonaAsked({
      takesPersona:
        config === undefined ? null : config.environment.capabilities.matePersona === true,
      persona,
      madeBy: mate.madeBy ?? mate.standUp?.by,
      viewer,
      written: input.written,
    });
  const [seen, setSeen] = useState(false);
  if (asked && !seen) setSeen(true);
  // The choice pressed here, and why it did not take; what is shown is the Mate's persona.
  const [press, setPress] = useState<{
    readonly key: string;
    readonly failure: string | null;
  } | null>(null);

  if (
    mate === undefined ||
    threadRef === null ||
    !input.here ||
    !(asked || (seen && persona != null))
  )
    return null;
  const mateName = mate.name;
  const shown =
    persona == null
      ? null
      : {
          name: persona.name,
          choice: persona.template?.source === "premade" ? persona.template.id : null,
        };
  // A press stands until the Mate shows what it asked for.
  const open = press !== null && shown?.choice !== press.key ? press : null;
  const saving = open !== null && open.failure === null ? open.key : null;
  const onPick = (key: string) => {
    if (saving !== null || shown?.choice === key) return;
    const template = PREMADE_PERSONA_TEMPLATES.find((candidate) => candidate.id === key);
    if (template === undefined) return;
    // This press alone: an earlier one's late word never lands on a later one.
    const mine = { key, failure: null };
    const failed = (words: string) =>
      setPress((current) => (current === mine ? { key, failure: words } : current));
    setPress(mine);
    void updateSettings({
      environmentId,
      input: { patch: { persona: personaFromTemplate("premade", template) } },
    }).then((result) => {
      if (result._tag === "Failure") {
        if (isAtomCommandInterrupted(result))
          return setPress((current) => (current === mine ? null : current));
        const failure = squashAtomCommandFailure(result);
        return failed(
          `Couldn't save it: ${failure instanceof Error ? failure.message : `${mateName} did not take it.`}`,
        );
      }
      // Saved: the press ends once the Mate shows it, which outranks this.
      window.setTimeout(() => failed(`${mateName} has not shown it yet.`), SHOWN_WAIT_MS);
    });
  };
  return {
    mateName,
    project: mate.project ?? "this project",
    moment: input.moment,
    persona: shown,
    saving,
    failure:
      open === null || open.failure === null ? null : { choice: open.key, words: open.failure },
    onPick,
    onOpenPersonaPage: () => useRightPanelStore.getState().open(threadRef, "persona"),
  };
}

/** The Mate is read to hold no conversation yet: a draft on screen is its first. */
export function useMateHoldsNoConversation(environmentId: EnvironmentId): boolean {
  const read = useEnvironmentConversationsRead(environmentId);
  const threads = useThreadShells();
  return read && !threads.some((thread) => thread.environmentId === environmentId);
}
