/**
 * What happened over a conversation that the person may still act on, each read from its record
 * into the quiet row at the conversation's end that says it (`NoticeLine`) — where the composer's
 * strips once stacked (the owner's pick, S6 on the "Composer Strips" board, 2026-10-12).
 */
import { CircleAlertIcon, HourglassIcon, RefreshCwIcon, Undo2Icon } from "lucide-react";

import type { MateSetupFailure, MateSetupHandOver } from "../../zerops/mateStandUp";
import type { CrewChatNotices } from "../zerops/crew/crewChatNotices";
import type { TimelineEntry } from "../../session-logic";
import type { ConversationNotice } from "./ConversationRows";

/** What the Mate answered a hand-over that did not reach its agent, under the failure. */
function handOverWords(name: string, answer: MateSetupHandOver | undefined): string | null {
  switch (answer?.kind) {
    case "refused":
      return `${name} has no agent of yours signed in to take it.`;
    case "unreachable":
      return `${name} didn't answer. Try again.`;
    case "failed":
      return answer.words;
    default:
      return null;
  }
}

/**
 * A Mate's setup that did not finish — zcp's failed stand-up, ended — said in its main conversation,
 * where the person who runs it lands and where its one way on runs: the failure handed to an agent
 * turn, which works on it in this conversation. Not dismissed: it stands until a new stand-up does.
 */
export function setupFailedNotice(input: {
  readonly name: string;
  readonly key: string;
  readonly failure: MateSetupFailure;
  readonly answer: MateSetupHandOver | undefined;
  readonly working: boolean;
  readonly onHandOver: () => void;
}): ConversationNotice {
  const { name, failure, answer } = input;
  const title = `${name}'s setup didn't finish`;
  const detail = [...failure.causes, handOverWords(name, answer)].filter(
    (line): line is string => line !== null,
  );
  const notice: ConversationNotice = {
    id: `setup-failed:${input.key}`,
    icon: <CircleAlertIcon />,
    words: (
      <>
        <strong>{title}</strong>
        {failure.what === null ? null : ` · ${failure.what}`}
      </>
    ),
    ...(detail.length === 0
      ? {}
      : { detail: <p className="whitespace-pre-wrap wrap-break-word">{detail.join("\n")}</p> }),
    failed: true,
    announce: failure.what === null ? title : `${title}: ${failure.what}`,
  };
  if (input.working) return notice;
  return {
    ...notice,
    action:
      answer?.kind === "sending"
        ? { label: `Asking ${name}…`, onAction: () => {}, unavailable: `Asking ${name}` }
        : { label: `Ask ${name} to fix it`, onAction: input.onHandOver },
  };
}

/**
 * A crewmate's job or the crew's goal changed since its session began: its next message starts a
 * fresh conversation. Said where the conversation ends — the change carries no time of its own,
 * and nothing happens in this conversation after it but what still runs.
 */
export function crewNextConversationNotice(
  notices: CrewChatNotices | null,
): ConversationNotice | null {
  const words = notices?.pending ?? null;
  if (words === null) return null;
  const [what, ...next] = words.split(/(?<=\.) /u);
  return {
    id: `crew-next:${words}`,
    icon: <RefreshCwIcon />,
    words: (
      <>
        <strong>{what}</strong>
        {next.length > 0 ? ` ${next.join(" ")}` : null}
      </>
    ),
  };
}

/**
 * The wait's own line (`ConversationWait`), said on at the conversation's end where its words came
 * before the answer about the last message did.
 */
export function checkingSendNotice(words: string | null): ConversationNotice | null {
  return words === null
    ? null
    : {
        id: "checking-send",
        icon: <HourglassIcon />,
        words,
        wraps: true,
      };
}

/**
 * Messages that came back to their author and no composer has yet (`wordsBackOffer`), offered on
 * every device of theirs. `stopper`: who stopped them, "you" for the reader, null where unknown.
 */
export function wordsBackNotice(input: {
  readonly count: number;
  readonly mate: string;
  readonly stopper: string | null;
  readonly why: string | null;
  readonly onPut: () => void;
}): ConversationNotice {
  const one = input.count === 1;
  const said = one ? "Your message came back" : "Your messages came back";
  const why = input.stopper === null ? input.why : `${input.stopper} stopped ${input.mate}`;
  return {
    id: "words-back",
    icon: <Undo2Icon />,
    words: (
      <>
        <strong>{said}</strong>
        {why === null ? null : `: ${why}`}
      </>
    ),
    wraps: true,
    announce: why === null ? said : `${said}: ${why}`,
    action: { label: one ? "Put it in the box" : "Put them in the box", onAction: input.onPut },
  };
}

/**
 * The person asked for a message's words and the Mate does not answer (`takeBacks.silent`): the
 * message stays as it was, and its words come once the Mate does.
 */
export function takeBackSilentNotice(mate: string): ConversationNotice {
  const words = `${mate} doesn't answer yet. Your message stays here, and its words come to the box once ${mate} does.`;
  return { id: "take-back-silent", icon: <HourglassIcon />, words, wraps: true, announce: words };
}

/**
 * Where a conversation's notices stand: its last rows while it holds any; just above the composer,
 * within its empty state, while there is no conversation to hold them — a fresh draft's hero, an
 * empty conversation, a crewmate's with only its seams — so the empty state stays drawn and no
 * list of one row replaces it.
 */
export function noticesHome(input: {
  readonly heroDraft: boolean;
  readonly entries: ReadonlyArray<TimelineEntry>;
  readonly isWorking: boolean;
  readonly queued: number;
}): "conversation" | "composer" {
  if (input.heroDraft) return "composer";
  if (input.isWorking || input.queued > 0) return "conversation";
  return input.entries.every((entry) => entry.kind === "work" && entry.entry.crewSeam != null)
    ? "composer"
    : "conversation";
}

/**
 * A notice the person's own action brought — the /usage-limits answer, the branch advice on their
 * keystroke — that was not there before: it brings the conversation to its end, as a send does.
 * What arrives on its own follows the list's usual end-following.
 */
export function personNoticeArrived(
  before: ReadonlySet<string>,
  notices: ReadonlyArray<ConversationNotice>,
): boolean {
  return notices.some((notice) => notice.byPerson === true && !before.has(notice.id));
}
