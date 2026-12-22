/**
 * The names a dictation may say, sent with it so that they are written as they are spelled here:
 * the Mate and its project first, then its services and crew, then what the conversation's last
 * messages name. A credential in a message is spelled like a name and is none: it is masked first.
 */
import { VOICE_NAME_MAX_CHARS, VOICE_NAMES_MAX } from "@t3tools/contracts";
import { maskSecrets } from "@t3tools/shared/messagePreview";

/** `src/feeds.ts`, `useMateVoice`, `TODO_LIST`, `plant-shop`, `v2.1`: what no dictionary spells. */
const CODE_WORD =
  /(?:[\w-]+\/)*[\w-]*(?:[a-z\d][A-Z]|[A-Za-z][._]\w|\w-\w)[\w-]*(?:\.\w+)*|\b[A-Z][A-Z\d]{2,}\b/gu;
/** OpenAI refuses a request whose names hold these. */
const REFUSED = /[<>\r\n]/u;

const MESSAGES_READ = 8;

export function dictationNames({
  first,
  messages,
}: {
  /** The names known here, the likeliest first; what is not known is left out. */
  readonly first: ReadonlyArray<string | null | undefined>;
  /** The conversation's messages, oldest first. */
  readonly messages: ReadonlyArray<string>;
}): ReadonlyArray<string> {
  const names = new Map<string, string>();
  const add = (given: string | null | undefined) => {
    const name = given?.trim() ?? "";
    const key = name.toLowerCase();
    if (name.length < 2 || name.length > VOICE_NAME_MAX_CHARS || REFUSED.test(name)) return;
    if (names.size < VOICE_NAMES_MAX && !names.has(key)) names.set(key, name);
  };
  for (const name of first) add(name);
  for (const text of messages.slice(-MESSAGES_READ).toReversed()) {
    for (const [word] of maskSecrets(text).matchAll(CODE_WORD)) add(word);
  }
  return [...names.values()];
}
