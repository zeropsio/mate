/**
 * How a Mate works with its person, as a sentence says it and changes it: what the Mate holds now,
 * and the press that picks another way. One press writes it to the Mate's settings, as the Persona
 * page does; what is said is always what the Mate holds, so a press reads as saving until the Mate
 * shows it. `useMatePersona` is that sentence wherever it may stand (a Mate's empty
 * conversation); `useMatePersonaAsk` is it as the Mate's ask while it sets its project up
 * (`matePersonaAsked`), which stays to say how it was answered until the screen goes.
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
import { useServerConfigs } from "~/state/entities";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { zeropsMateAt } from "~/zerops/mateIdentities";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { personaFromTemplate } from "./PersonaPanel.logic";

/** The way that is no persona: the Mate works as its agent does. Never a template's id. */
export const PERSONA_OWN_WAY = "own-way";

/** How long a saved persona may take to show on the Mate before the sentence says it has not. */
const SHOWN_WAIT_MS = 10_000;

export interface MatePersonaView {
  readonly mateName: string;
  /**
   * What the Mate works as now: its persona's name, and which of the sentence's ways it is
   * (`PERSONA_CHOICES`), `null` for one written by hand or taken from elsewhere. `null`: none, its
   * own way.
   */
  readonly persona: { readonly name: string; readonly choice: string | null } | null;
  /** The way pressed (`PERSONA_OWN_WAY` or a choice), until the Mate shows it. */
  readonly saving: string | null;
  /** Why the last press did not take, and the way it was for. */
  readonly failure: { readonly choice: string; readonly words: string } | null;
  /** Saves the way pressed: a choice as the Mate's persona, `PERSONA_OWN_WAY` as none. */
  readonly onPick: (key: string) => void;
  readonly onOpenPersonaPage: () => void;
}

/**
 * The Mate's persona where its sentence may stand; `null` while its server's word or its settings
 * are unread, where its server takes no persona, and where the place cannot hold it (`here`).
 */
export function useMatePersona(input: {
  readonly environmentId: EnvironmentId;
  /** The conversation it stands in, a draft's included: where the Persona page opens. */
  readonly threadRef: ScopedThreadRef | null;
  readonly here: boolean;
}): MatePersonaView | null {
  const { environmentId, threadRef } = input;
  const found = zeropsMateAt(useZeropsMateDirectory(), environmentId);
  const mate = found?.kind === "mate" ? found.mate : undefined;
  const config = useServerConfigs().get(environmentId);
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
    reportDefect: false,
  });
  // The way pressed here, and why it did not take; what is said is the Mate's persona.
  const [press, setPress] = useState<{
    readonly key: string;
    readonly failure: string | null;
  } | null>(null);
  if (
    mate === undefined ||
    threadRef === null ||
    !input.here ||
    settings === null ||
    config?.environment.capabilities.matePersona !== true
  )
    return null;
  const mateName = mate.name;
  const { persona } = settings;
  const shown =
    persona === null
      ? null
      : {
          name: persona.name,
          choice: persona.template?.source === "premade" ? persona.template.id : null,
        };
  const shownKey = shown === null ? PERSONA_OWN_WAY : shown.choice;
  // A press stands until the Mate shows what it asked for.
  const open = press !== null && shownKey !== press.key ? press : null;
  const saving = open !== null && open.failure === null ? open.key : null;
  const onPick = (key: string) => {
    if (saving !== null || shownKey === key) return;
    const template = PREMADE_PERSONA_TEMPLATES.find((candidate) => candidate.id === key);
    if (template === undefined && key !== PERSONA_OWN_WAY) return;
    // This press alone: an earlier one's late word never lands on a later one.
    const mine = { key, failure: null };
    const failed = (words: string) =>
      setPress((current) => (current === mine ? { key, failure: words } : current));
    setPress(mine);
    void updateSettings({
      environmentId,
      input: {
        patch: {
          persona: template === undefined ? null : personaFromTemplate("premade", template),
        },
      },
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
    persona: shown,
    saving,
    failure:
      open === null || open.failure === null ? null : { choice: open.key, words: open.failure },
    onPick,
    onOpenPersonaPage: () => useRightPanelStore.getState().open(threadRef, "persona"),
  };
}

/**
 * The sentence as the Mate's ask while it sets its project up: only of the person who made it,
 * while it holds no persona and until that person writes to it (`matePersonaAsked`); answered on
 * this screen, it stays to say how.
 */
export function useMatePersonaAsk(input: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  /** The setup's ask is on screen. */
  readonly here: boolean;
  /** Its person has written to it where the ask stands. */
  readonly written: boolean;
}): MatePersonaView | null {
  const view = useMatePersona(input);
  const found = zeropsMateAt(useZeropsMateDirectory(), input.environmentId);
  const mate = found?.kind === "mate" ? found.mate : undefined;
  const viewer = useZeropsSessionOptional()?.user?.id;
  const config = useServerConfigs().get(input.environmentId);
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(input.environmentId));
  const asked =
    view !== null &&
    mate !== undefined &&
    matePersonaAsked({
      takesPersona:
        config === undefined ? null : config.environment.capabilities.matePersona === true,
      persona: settings === null ? undefined : settings.persona,
      madeBy: mate.madeBy ?? mate.standUp?.by,
      viewer,
      written: input.written,
    });
  const [seen, setSeen] = useState(false);
  if (asked && !seen) setSeen(true);
  return view !== null && (asked || seen) ? view : null;
}
