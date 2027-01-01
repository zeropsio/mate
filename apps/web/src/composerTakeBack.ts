/**
 * Words that come back from a Mate to this box, whoever asked for them: Take it back, Put it in the
 * box, Send again, or the conversation itself for a message this page sent or stopped. One record
 * per message (`mate:taking-back:v1`) and one order. The page remembers the take, asks the Mate,
 * puts the words in the box on its yes, and forgets the take once the browser has the whole draft,
 * pictures and files too, or the person sent or emptied that box. The Mate gives a message's words
 * to one composer and answers an ask made again under its own id as it did then, so a page that
 * closed at any point in between asks again, and the words neither vanish nor come twice.
 *
 * A take is one window's. Another takes it over only once that window's page is gone.
 *
 * @module composerTakeBack
 */
import { ForwardCompatibleRecord, type EnvironmentId } from "@t3tools/contracts";
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import { fileLabel, pictureLabel } from "@t3tools/shared/composerPictures";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import { commonAim } from "./components/ChatView.logic";
import {
  type ComposerThreadTarget,
  saveComposerDrafts,
  useComposerDraftStore,
} from "./composerDraftStore";
import {
  draftWordsBack,
  type LabelCount,
  labelsIn,
  putWordsBack,
  readAttachmentsBack,
  resumeReturnedBatch,
  standBefore,
  useWordsBackReadStore,
  wordsBackReading,
} from "./composerWordsBack";
import { storedValue } from "./lib/storedState";
import { newCommandId, randomUUID } from "./lib/utils";
import { captureAccountLifetime, onAccountLifetimeClose } from "./zerops/accountLifetime";
import { webLocks } from "./zerops/keptSessions";

const Press = Schema.Struct({
  messageId: Schema.String,
  commandId: Schema.String,
  /** The page whose take it is (`pageLock`). */
  page: Schema.String,
  /** What the Mate keeps the message as; absent where it keeps none, so there is nobody to ask. */
  runId: Schema.optionalKey(Schema.String),
  itemId: Schema.optionalKey(Schema.String),
  /** How many labels of its kind stood before its own in the box: which picture a label means. */
  labels: Schema.optionalKey(Schema.Struct({ pictures: Schema.Number, files: Schema.Number })),
});
export type TakeBackPress = typeof Press.Type;
export type TakenMessage = Pick<TakeBackPress, "messageId"> &
  Partial<Pick<TakeBackPress, "runId" | "itemId">>;

/** What a Mate said to a composer that asked for words: they are its, or not, or no answer. */
export type WordsTaken = "taken" | "refused" | "unanswered";
/** What a press came to. `unstored`: the browser has no room to remember it, so nobody was asked. */
export type PressEnd = WordsTaken | "unstored";
export type AskForWords = (
  press: TakeBackPress & { readonly runId: string; readonly itemId: string },
) => Promise<WordsTaken>;

export interface PressedAs {
  /** The person sends them again: sent as they land, if the box holds nothing else. */
  readonly again?: boolean;
  /** Nobody pressed: the conversation brings a message of this page's own. */
  readonly byItself?: boolean;
  /** Aims the box where the newest was aimed, whatever it held (Take it back). */
  readonly aims?: boolean;
}

interface Take extends PressedAs {
  press: TakeBackPress;
  /** `silent`: no answer, so far; `box`: its words stand in the draft of `target`. */
  state: "asking" | "silent" | "taken" | "box";
  again: boolean;
  /** What was pressed together lands together. */
  batch: number;
  answer?: Promise<WordsTaken>;
  target?: ComposerThreadTarget;
  /** In the box since before a reload: what storage never had of it is still to be read again. */
  toReread?: boolean;
}

/** How long a press works on its button before the page says that the Mate does not answer. */
export const PRESS_ANSWER_MS = 10_000;
/** The draft store writes 300 ms after the last change; the wait is no shorter. */
const SETTLE_AFTER_MS = 300;

/** Moves with every change of any take, for a view that reads them. */
export const useTakeBackMoves = create<{ readonly moves: number }>(() => ({ moves: 0 }));
const moved = () => useTakeBackMoves.setState(({ moves }) => ({ moves: moves + 1 }));

const NO_LABELS: LabelCount = { pictures: 0, files: 0 };

/** Held for as long as a page lives. */
const pageLock = (page: string) => `mate:page:${page}`;

/** A returned message as its Mate is asked for it; one it does not keep is asked of nobody. */
export const takenMessage = ({ messageId, runId, itemId }: EngineWordsBack): TakenMessage => ({
  messageId,
  ...(runId === undefined || itemId === undefined ? {} : { runId, itemId }),
});

/** How many labels stand before each message's own, going one after another after `from`. */
function labelsBefore(
  messages: ReadonlyArray<EngineWordsBack>,
  from: LabelCount,
): ReadonlyArray<LabelCount> {
  let labels = from;
  return messages.map((message) => {
    const before = labels;
    const { attachments } = draftWordsBack([message], before);
    const pictures = attachments.filter(({ kind }) => kind === "picture").length;
    labels = {
      pictures: before.pictures + pictures,
      files: before.files + attachments.length - pictures,
    };
    return before;
  });
}

const standsIn = (target: ComposerThreadTarget, messageId: string): boolean =>
  useComposerDraftStore.getState().getComposerDraft(target)?.wordsBack?.includes(messageId) ===
  true;

/** Whether the draft holds nothing that only this page has: no read under way, nothing unstored. */
function storable(target: ComposerThreadTarget): boolean {
  if (wordsBackReading(useWordsBackReadStore.getState().reads, target)) return false;
  const draft = useComposerDraftStore.getState().getComposerDraft(target);
  if (draft === null) return false;
  // A picture or file that could not be read: only its name stands in the draft.
  if (/^\[(Picture|File) \d+\]$/m.test(draft.prompt)) return false;
  const stored = new Set(draft.persistedAttachments.map(({ id }) => id));
  return (
    draft.images.every(({ id }) => stored.has(id) && !draft.nonPersistedImageIds.includes(id)) &&
    draft.files.every(({ uploaded }) => uploaded !== null)
  );
}

const pageTimer = (run: () => void, ms: number) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

/** The takes of one window; the browser's windows share what is remembered. */
export function takeBackPresses(
  locks: () => Pick<LockManager, "request"> | undefined = webLocks,
  later: (run: () => void, ms: number) => () => void = pageTimer,
) {
  const stored = storedValue(
    "mate:taking-back:v1",
    ForwardCompatibleRecord(Schema.Array(Press)),
    {},
  );
  const takes = new Map<string, Take[]>();
  /** Words the page before this record put in a box whose draft storage did not have whole yet. */
  const putBefore = storedValue(
    "mate:words-in-box:v1",
    ForwardCompatibleRecord(Schema.Array(Schema.String)),
    {},
  );
  const askers = new Map<string, AskForWords | null>();
  let saving = false;
  /** Another page's takes this one waits to take over. */
  const following = new Set<string>();
  let batches = 0;
  let page: { readonly id: string; readonly leave: () => void } | undefined;
  let timer: (() => void) | undefined;
  let unwatch: (() => void) | undefined;
  const stopWatching = () => {
    timer?.();
    timer = undefined;
    unwatch?.();
    unwatch = undefined;
  };
  onAccountLifetimeClose(() => {
    stopWatching();
    takes.clear();
    askers.clear();
    following.clear();
    page?.leave();
    page = undefined;
  });
  const thisPage = (): string => {
    if (page !== undefined) return page.id;
    const id = randomUUID();
    let leave = () => {};
    const open = new Promise<void>((resolve) => (leave = resolve));
    void locks()
      ?.request(pageLock(id), () => open)
      .catch(() => {});
    page = { id, leave };
    return id;
  };

  const read = (key: string) => stored.read()[key] ?? [];
  // None is let go for a newer one: it is the only trace of words their Mate gave away.
  const keep = (key: string, presses: ReadonlyArray<TakeBackPress>) => {
    const { [key]: _replaced, ...others } = stored.read();
    return stored.write(presses.length === 0 ? others : { ...others, [key]: presses });
  };
  const othersIn = (key: string, { commandId }: TakeBackPress) =>
    read(key).filter((press) => press.commandId !== commandId);
  const remember = (key: string, press: TakeBackPress) =>
    keep(key, [...othersIn(key, press), press]);
  const takesIn = (key: string) => takes.get(key) ?? [];
  const forget = (key: string, take: Take) => {
    takes.set(
      key,
      takesIn(key).filter((other) => other !== take),
    );
    const others = othersIn(key, take.press);
    if (others.length !== read(key).length) keep(key, others);
    moved();
  };
  const keepTake = (key: string, take: Take) => {
    takes.set(key, [...takesIn(key), take]);
    moved();
  };

  /** Asks the Mate, or hears the ask under way; `unanswered` after `PRESS_ANSWER_MS`. */
  const ask = (key: string, take: Take, askMate: AskForWords): Promise<WordsTaken> => {
    const { runId, itemId } = take.press;
    if (runId === undefined || itemId === undefined) return Promise.resolve("taken");
    const current = captureAccountLifetime();
    const answer = (take.answer ??= askMate({ ...take.press, runId, itemId })
      .catch((): WordsTaken => "unanswered")
      .then((said): WordsTaken => {
        if (!current()) return "unanswered";
        delete take.answer;
        if (said === "refused") forget(key, take);
        else if (said === "taken") take.state = "taken";
        else take.state = "silent";
        // With no answer as they were pressed they come to the box, and are never sent unasked.
        if (said === "unanswered") take.again = false;
        moved();
        return said;
      }));
    take.state = "asking";
    moved();
    return new Promise((resolve) => {
      const answered = later(() => {
        if (!current() || take.answer !== answer) return;
        take.state = "silent";
        take.again = false;
        moved();
        resolve("unanswered");
      }, PRESS_ANSWER_MS);
      void answer.then((said) => {
        answered();
        resolve(said);
      });
    });
  };
  const askAgain = (key: string) => {
    const askMate = askers.get(key);
    if (!askMate) return;
    for (const take of takesIn(key)) {
      if (take.state !== "silent" && take.state !== "asking") continue;
      const { answer } = take;
      if (answer === undefined) void ask(key, take, askMate);
      // Lost on its way after this was called: nothing else would ask again.
      else
        void answer.then((said) => {
          if (said === "unanswered" && take.answer === undefined && takesIn(key).includes(take))
            void ask(key, take, askMate);
        });
    }
  };
  /** Takes over another page's take once that page is gone, as it stands remembered then. */
  const takeOver = (key: string, target: ComposerThreadTarget, press: TakeBackPress): void => {
    const of = `${press.commandId} ${press.page}`;
    if (following.has(of)) return;
    following.add(of);
    const current = captureAccountLifetime();
    const mine = (): void => {
      if (!current()) return;
      following.delete(of);
      const now = read(key).find(({ commandId }) => commandId === press.commandId);
      if (now === undefined) return;
      if (now.page !== press.page) return takeOver(key, target, now);
      const own = { ...now, page: thisPage() };
      remember(key, own);
      batches += 1;
      // Only the Mate's yes put them there: nobody is asked again, and sent from there they are gone.
      const inBox = standsIn(target, own.messageId);
      keepTake(key, {
        press: own,
        state: inBox ? "box" : own.itemId === undefined ? "taken" : "silent",
        again: false,
        byItself: true,
        batch: batches,
        ...(inBox ? { target, toReread: true } : {}),
      });
      if (inBox) watch();
      else askAgain(key);
    };
    const manager = locks();
    if (manager === undefined) return mine();
    void manager.request(pageLock(press.page), mine).catch(() => {});
  };

  /** Takes what `putBefore` names: its Mate was not told of it yet, so it is asked now. */
  const takeUpBefore = (
    key: string,
    target: ComposerThreadTarget,
    back: ReadonlyArray<EngineWordsBack>,
  ): void => {
    const { [key]: ids = [], ...others } = putBefore.read();
    const left = back.filter(
      ({ messageId, taken, saidAgain }) =>
        ids.includes(messageId) &&
        taken !== true &&
        saidAgain !== true &&
        !takesIn(key).some(({ press }) => press.messageId === messageId),
    );
    if (left.length === 0) return;
    const inBox = standBefore(target, left);
    const before = labelsBefore(left, NO_LABELS);
    const page = thisPage();
    batches += 1;
    for (const [index, message] of left.entries()) {
      const press: TakeBackPress = {
        ...takenMessage(message),
        commandId: newCommandId(),
        page,
        labels: before[index] ?? NO_LABELS,
      };
      // Not remembered, its old mark stays for the next page.
      if (!remember(key, press)) return;
      keepTake(key, {
        press,
        state: press.itemId === undefined ? "taken" : "silent",
        again: false,
        byItself: true,
        batch: batches,
        ...(inBox ? { target, toReread: true } : {}),
      });
    }
    const later = ids.filter((id) => !left.some(({ messageId }) => messageId === id));
    putBefore.write(later.length === 0 ? others : { ...others, [key]: later });
    askAgain(key);
  };

  const inBoxes = () =>
    [...takes].flatMap(([key, all]) =>
      all.flatMap((take) =>
        take.state === "box" && take.target !== undefined
          ? [{ key, take, target: take.target }]
          : [],
      ),
    );
  /** Sent or thrown away, the words are no take's any more: a reload would bring them again. */
  const letGone = () => {
    for (const { key, take, target } of inBoxes())
      if (!standsIn(target, take.press.messageId)) forget(key, take);
  };
  const saved = () => {
    const ready = inBoxes().filter(({ target }) => storable(target));
    if (ready.length > 0) {
      saving = true;
      const landed = saveComposerDrafts();
      saving = false;
      // With no room for the draft the next change of it tries again.
      if (landed) for (const { key, take } of ready) forget(key, take);
    }
    if (inBoxes().length === 0) stopWatching();
  };
  const saveSoon = () => {
    timer ??= later(() => {
      timer = undefined;
      saved();
    }, SETTLE_AFTER_MS);
  };
  const watch = () => {
    letGone();
    if (inBoxes().length === 0) return stopWatching();
    if (unwatch === undefined) {
      const current = captureAccountLifetime();
      const unwatchDrafts = useComposerDraftStore.subscribe(() => {
        if (saving || !current()) return;
        letGone();
        saveSoon();
      });
      const unwatchReads = useWordsBackReadStore.subscribe(saveSoon);
      unwatch = () => {
        unwatchDrafts();
        unwatchReads();
      };
    }
    saveSoon();
  };

  return {
    /**
     * Takes `messages` for this box. Its promise says what became of them: `taken` once all are
     * this box's, and where a Mate keeps no returned words that is at once.
     */
    press: async (
      key: string,
      messages: ReadonlyArray<TakenMessage>,
      askMate: AskForWords,
      { again = false, ...as }: PressedAs = {},
    ): Promise<PressEnd> => {
      batches += 1;
      const batch = batches;
      const pressed = messages.map((message): Promise<PressEnd> => {
        const before = takesIn(key).find(({ press }) => press.messageId === message.messageId);
        if (before !== undefined) {
          if (before.state === "taken" || before.state === "box") return Promise.resolve("taken");
          Object.assign(before, { byItself: false, aims: false, ...as, again, batch });
          return ask(key, before, askMate);
        }
        const press: TakeBackPress = { ...message, commandId: newCommandId(), page: thisPage() };
        const asks = message.itemId !== undefined && message.runId !== undefined;
        if (!remember(key, press) && asks) return Promise.resolve("unstored");
        const take: Take = { ...as, press, again, batch, state: asks ? "asking" : "taken" };
        keepTake(key, take);
        return ask(key, take, askMate);
      });
      const ends = await Promise.all(pressed);
      return (
        (["unstored", "unanswered", "refused"] as const).find((end) => ends.includes(end)) ??
        "taken"
      );
    },
    /**
     * The conversation is open, and its Mate there to ask (`askMate`, null while it is not): asks
     * what became of the takes no answer came to, its own and those of pages that are gone.
     */
    follow: (key: string, target: ComposerThreadTarget, askMate: AskForWords | null): void => {
      askers.set(key, askMate);
      askAgain(key);
      const own = new Set(takesIn(key).map(({ press }) => press.commandId));
      for (const press of read(key)) if (!own.has(press.commandId)) takeOver(key, target, press);
    },
    /**
     * Puts the words the Mate gave this page into `target`'s box, after what it holds. Words that
     * stand there from before a reload stay as they are, and only what storage never had of them is
     * read again. Returns what the box says now, null where nothing came.
     */
    bring: (input: {
      readonly key: string;
      readonly target: ComposerThreadTarget;
      readonly environmentId: EnvironmentId;
      readonly back: ReadonlyArray<EngineWordsBack>;
      readonly boxHolds: boolean;
      readonly boxAimed: boolean;
    }): { readonly prompt: string; readonly again: boolean } | null => {
      const { key, target, environmentId } = input;
      takeUpBefore(key, target, input.back);
      const all = takesIn(key);
      const stand = input.back.filter(({ messageId }) => standsIn(target, messageId));
      resumeReturnedBatch(target, stand.length > 0 ? stand : input.back);
      for (const back of input.back) {
        const take = all.find(
          ({ press, toReread }) => toReread === true && press.messageId === back.messageId,
        );
        if (take === undefined) continue;
        take.toReread = false;
        const lines = new Set(
          useComposerDraftStore.getState().getComposerDraft(target)?.prompt.split("\n"),
        );
        const { attachments } = draftWordsBack([back], take.press.labels ?? NO_LABELS);
        readAttachmentsBack(
          target,
          environmentId,
          attachments.filter(({ kind, n }) =>
            lines.has(kind === "picture" ? pictureLabel(n) : fileLabel(n)),
          ),
        );
      }
      for (const take of all) {
        if (take.state !== "taken" || take.target === undefined) continue;
        // Its Mate's yes came to words that stood there already; sent since, they are no take's.
        if (!standsIn(take.target, take.press.messageId)) forget(key, take);
        else {
          take.state = "box";
          watch();
        }
      }
      const ready = input.back.flatMap((back) => {
        const take = takesIn(key).find(
          ({ press, state }) => state === "taken" && press.messageId === back.messageId,
        );
        if (
          take === undefined ||
          all.some((other) => other.batch === take.batch && other.state === "asking")
        )
          return [];
        // A Try again says them: they are no box's.
        if (back.saidAgain === true) {
          forget(key, take);
          return [];
        }
        return [{ take, back }];
      });
      if (ready.length === 0) return null;
      const messages = ready.map(({ back }) => back);
      const again = !input.boxHolds && ready.every(({ take }) => take.again);
      const aim = ready.some(({ take }) => take.aims)
        ? (messages.at(-1)?.about ?? null)
        : again
          ? (commonAim(messages) ?? null)
          : input.boxHolds || input.boxAimed
            ? undefined
            : commonAim(messages);
      const before = labelsBefore(messages, labelsIn(target));
      for (const [index, { take }] of ready.entries()) {
        take.press = { ...take.press, labels: before[index] ?? NO_LABELS };
        // Before the words: a page closed between the two finds them in no box and brings them whole.
        remember(key, take.press);
      }
      const prompt = putWordsBack({
        target,
        environmentId,
        messages,
        ...(aim === undefined ? {} : { aim }),
      });
      for (const { take } of ready) Object.assign(take, { state: "box", target });
      watch();
      moved();
      return { prompt, again };
    },
    /** Whether the Mate does not answer a press of the person's (`PRESS_ANSWER_MS`). */
    silent: (key: string): boolean =>
      takesIn(key).some(({ byItself, state }) => byItself !== true && state === "silent"),
    /** The messages on their way to the box with nobody's press: their offer would only flash. */
    onTheirWay: (key: string): ReadonlyArray<string> =>
      takesIn(key)
        .filter(({ byItself, state }) => byItself === true && state !== "silent" && state !== "box")
        .map(({ press }) => press.messageId),
    /** Saves the drafts now and forgets what they keep, as the page does by itself soon after. */
    saved,
  };
}

export const takeBacks = takeBackPresses();
