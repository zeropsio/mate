/**
 * A person's act on a Mate's conversation from outside it (design-system §9): a send from the jump
 * box, an answer or an approval on a card, an ask on a crew card. The press makes the engine command
 * id at once, before the Mate is held connected (a lease can wait seconds): the attempt exists from
 * the press. Its state is the engine operation's record (`mateActState`) once the engine recorded
 * it; before that it is working since the press, or failed with what stopped it on the way (not
 * connected, an update needed). A lost answer is unconfirmed: the same intent pressed again goes
 * under the same id, which the engine applies once, and another intent (an edited message) is a
 * new command under its own id (`mateCommandIdFor`). Every surface pressing the same subject draws the same
 * state; none keeps a flag or words of its own.
 *
 * @module zerops/mateAct
 */
import { mateActState, mateEngineHostAtom, type ActState } from "@t3tools/client-runtime/data";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";
import { create } from "zustand";

import { newMessageId } from "~/lib/utils";

import { actView, type ActView, type ActWords } from "./act";
import { mateCommandIdFor } from "./mateAct.logic";
import { onAccountLifetimeClose } from "./accountLifetime";
import { useSecondsNowMs } from "./useNowMs";

/** One press of a subject's act: its command id, what it sent, which press it was, and what stopped it early. */
interface MatePress {
  readonly commandId: string;
  /** The command it sent, as `press` was given it: a second press of it after a lost answer is a retry. */
  readonly intent: string;
  readonly which: string;
  readonly pressedAt: number;
  /** It never reached the engine (nothing was recorded), and why where it was said; null while it may still. */
  readonly early: { readonly reason: string | null } | null;
}

const useMatePresses = create<{ readonly presses: Readonly<Record<string, MatePress>> }>(() => ({
  presses: {},
}));

const setPress = (subject: string, press: MatePress | null) =>
  useMatePresses.setState((state) => {
    const { [subject]: _gone, ...rest } = state.presses;
    return { presses: press === null ? rest : { ...rest, [subject]: press } };
  });

onAccountLifetimeClose(() => {
  useMatePresses.setState({ presses: {} });
});

const NO_RECORD = Atom.make<ActState | null>(null);

/** Where a press stands: the engine's record, else working since the press or failed on the way. */
function matePressState(press: MatePress | null, recorded: ActState | null): ActState | null {
  if (press === null) return null;
  if (recorded !== null)
    return recorded.stage === "working" ? { ...recorded, sinceMs: press.pressedAt } : recorded;
  return press.early === null
    ? { stage: "working", sinceMs: press.pressedAt }
    : { stage: "failed", code: null, reason: press.early.reason, taken: false };
}

/**
 * The act on `subject` (a conversation's key and what is done there). `which` names the press
 * that drew it (a card offers several choices), so only that press says the working word; every
 * press of the subject holds while it is under way. `intent` is the command's content (the words
 * sent, the answer, the decision): only the same intent reuses a lost answer's id. `send` sends the command under the press's
 * command id (through `useMateCommand`), or answers `undefined` where nothing can be sent.
 */
export function useMateAct(
  subject: string | null,
  words: ActWords,
): {
  readonly view: ActView;
  readonly which: string | null;
  readonly press: (
    which: string,
    intent: string,
    send: (commandId: string) => Promise<AtomCommandResult<unknown, unknown>> | undefined,
    onDone?: () => void,
    onFailed?: (words: string) => void,
    /** The id its command goes under, where the caller has one for it. */
    under?: string,
  ) => boolean;
} {
  const press = useMatePresses((state) =>
    subject === null ? null : (state.presses[subject] ?? null),
  );
  const host = useAtomValue(mateEngineHostAtom);
  const commandId = press?.commandId;
  const atom = useMemo(
    () =>
      host === null || commandId === undefined
        ? NO_RECORD
        : host.store.data.project(mateActState, commandId),
    [host, commandId],
  );
  const state = matePressState(press, useAtomValue(atom));
  const nowMs = useSecondsNowMs(state?.stage === "working");
  const view = actView(words, state, nowMs);
  return {
    view,
    which: press?.which ?? null,
    press: (which, intent, send, onDone, onFailed, under) => {
      if (subject === null || view.busy) return false;
      const id = mateCommandIdFor(
        press,
        state?.stage === "unconfirmed",
        intent,
        () => under ?? newMessageId(),
      );
      const sent = send(id);
      if (sent === undefined) return false;
      const pressed: MatePress = {
        commandId: id,
        intent,
        which,
        pressedAt: Date.now(),
        early: null,
      };
      setPress(subject, pressed);
      void sent.then((result) => {
        if (useMatePresses.getState().presses[subject]?.commandId !== id) return;
        if (result._tag === "Success") return onDone?.();
        if (isAtomCommandInterrupted(result)) return setPress(subject, null);
        // Recorded, the engine's record says it; stopped before, this is all there is to say.
        const failure = squashAtomCommandFailure(result);
        const reason =
          failure instanceof Error && failure.message.trim() !== "" ? failure.message : null;
        setPress(subject, { ...pressed, early: { reason } });
        onFailed?.(words.failed({ code: null, reason }));
      });
      return true;
    },
  };
}
