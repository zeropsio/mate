/**
 * A press of Take it back, or Send again, on a message a Stop left unread. The Mate gives its
 * words to one composer and closes the message, so the page remembers the press before it asks
 * (`mate:taking-back:v1`), and forgets it only as the Mate answers. A press whose answer never came
 * is asked again under its own id, which the Mate answers as it did then: so after a reload the
 * words neither vanish nor come twice, and another device's take never reads as this page's.
 *
 * @module composerTakeBack
 */
import { ForwardCompatibleRecord } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { takenBackIn } from "./composerWordsBack";
import type { WordsTaken } from "./composerWordsKept";
import { storedValue, withNewest } from "./lib/storedState";
import { newCommandId } from "./lib/utils";
import { captureAccountLifetime, onAccountLifetimeClose } from "./zerops/accountLifetime";

const Press = Schema.Struct({
  messageId: Schema.String,
  runId: Schema.String,
  itemId: Schema.String,
  commandId: Schema.String,
});
export type TakeBackPress = typeof Press.Type;
type AskMate = (press: TakeBackPress) => Promise<WordsTaken>;

/** The presses of one window; the browser's windows share what is remembered. */
export function takeBackPresses() {
  const stored = storedValue(
    "mate:taking-back:v1",
    ForwardCompatibleRecord(Schema.Array(Press)),
    {},
  );
  /** This window's to ask about: what it found as the conversation opened, and its own presses. */
  const ours = new Map<string, ReadonlyArray<TakeBackPress>>();
  /** The browser had no room for it: this window's alone. */
  const unstored = new Set<string>();
  const asking = new Map<string, Promise<WordsTaken>>();
  onAccountLifetimeClose(() => {
    ours.clear();
    unstored.clear();
    asking.clear();
  });

  const read = (key: string) => stored.read()[key] ?? [];
  const keep = (key: string, presses: ReadonlyArray<TakeBackPress>) =>
    stored.write(
      withNewest<ReadonlyArray<TakeBackPress>>(stored.read(), key, presses.slice(-40), 60),
    );
  const oursIn = (key: string) => {
    const known = ours.get(key) ?? read(key);
    ours.set(key, known);
    return known;
  };
  /** Whether this window is the one to forget it: of two with one answer, the first has the words. */
  const forget = (key: string, { commandId }: TakeBackPress): boolean => {
    const others = (press: TakeBackPress) => press.commandId !== commandId;
    ours.set(key, oursIn(key).filter(others));
    const held = read(key);
    if (held.every(others)) return unstored.delete(commandId);
    keep(key, held.filter(others));
    return true;
  };
  const ask = (key: string, press: TakeBackPress, askMate: AskMate): Promise<WordsTaken> => {
    const under = asking.get(press.commandId);
    if (under !== undefined) return under;
    const current = captureAccountLifetime();
    const unheard = (): WordsTaken => "unanswered";
    const answer = askMate(press)
      .catch(unheard)
      .then((said): WordsTaken => {
        if (!current()) return "unanswered";
        asking.delete(press.commandId);
        if (said === "unanswered") return said;
        const first = forget(key, press);
        if (said !== "taken" || !first) return "refused";
        takenBackIn(key).add(press.messageId);
        return said;
      });
    asking.set(press.commandId, answer);
    return answer;
  };

  return {
    /** The person presses: `taken` once the words are this window's, to come back to its box. */
    press: (
      key: string,
      message: Omit<TakeBackPress, "commandId">,
      askMate: AskMate,
    ): Promise<WordsTaken> => {
      const before = oursIn(key).find(({ itemId }) => itemId === message.itemId);
      if (before !== undefined) return ask(key, before, askMate);
      const press = { ...message, commandId: newCommandId() };
      ours.set(key, [...oursIn(key), press]);
      if (!keep(key, [...read(key), press])) unstored.add(press.commandId);
      return ask(key, press, askMate);
    },
    /** Asks what became of the presses no answer came to; `onTaken` for each whose words come here. */
    settle: (key: string, askMate: AskMate, onTaken: (messageId: string) => void): void => {
      const current = captureAccountLifetime();
      const settled = (press: TakeBackPress) => (said: WordsTaken) => {
        if (said === "taken") onTaken(press.messageId);
      };
      for (const press of oursIn(key)) {
        const under = asking.get(press.commandId);
        if (under === undefined) void ask(key, press, askMate).then(settled(press));
        // Lost on its way after this was called: nothing else would ask again.
        else
          void under.then((said) => {
            if (said === "unanswered" && current())
              void ask(key, press, askMate).then(settled(press));
          });
      }
    },
  };
}

export const takeBacks = takeBackPresses();
