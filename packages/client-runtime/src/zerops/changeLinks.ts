/**
 * The changes a text links or names by number, read back as the changes they are.
 *
 * A Mate writes its change's address at HQ into its conversation — the address HQ redirects into
 * the app — and the app draws that change in place of the bare address, places its landing on the
 * timeline, and finds the run that made it. Only the organization's official HQ is recognised
 * (`parseChangeUrl`): an address anywhere else is somebody else's and stays the link it is, and
 * while the official HQ is not known nothing is claimed.
 *
 * A bare `#N` names the change that carries the number: HQ numbers changes per application, so a
 * number names one change of it.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module changeLinks
 */
import { parseChangeUrl, type ChangeLink } from "@t3tools/shared/hqChanges";
import { standsAsWord } from "@t3tools/shared/proseWord";

/** A url as prose and markdown carry it: up to whitespace, a bracket or a quote. */
const URL_IN_TEXT = /https?:\/\/[^\s<>()[\]"'`]+/gu;
/** What ends a sentence around a url rather than the url itself. */
const TRAILING_PUNCTUATION = /[.,;:!?]+$/u;

/** Every change of the official HQ at `hqAddress` that `text` links, in the order it links them. */
export function linkedChanges(
  text: string,
  hqAddress: string | undefined,
): ReadonlyArray<ChangeLink> {
  if (hqAddress === undefined) return [];
  const links: Array<ChangeLink> = [];
  for (const [url] of text.matchAll(URL_IN_TEXT)) {
    const link = parseChangeUrl(url.replace(TRAILING_PUNCTUATION, ""), hqAddress);
    if (link !== null) links.push(link);
  }
  return links;
}

/** One application's changes by number: the change a number means. */
export type ChangesByNumber<C> = ReadonlyMap<string, C>;

/** Index one application's `changes` by number; of two records of one change the later stands. */
export function changesByNumber<C extends { readonly number: number }>(
  changes: Iterable<C>,
): ChangesByNumber<C> {
  const indexed = new Map<string, C>();
  for (const change of changes) indexed.set(String(change.number), change);
  return indexed;
}

const CHANGE_NUMBER = /#([1-9][0-9]*)/gu;

export interface BareChangeNumber {
  readonly number: string;
  /** Where its `#` stands in the prose. */
  readonly start: number;
  readonly end: number;
}

/** Every bare `#N` of `prose` that stands as a word, in the order it names them. */
export function bareChangeNumbers(prose: string): ReadonlyArray<BareChangeNumber> {
  return Array.from(prose.matchAll(CHANGE_NUMBER), (match) => ({
    number: match[1] ?? "",
    start: match.index,
    end: match.index + match[0].length,
  })).filter(({ start, end }) => standsAsWord(prose, start, end));
}

/** Code, an open fence included, and links: a number there is not bare. */
const CODE_OR_LINK =
  /(`{3,}|~{3,})[\s\S]*?(?:\1|$)|`[^`\n]*`|\[[^\]\n]*\]\([^)\n]*\)|https?:\/\/[^\s<>()[\]"'`]+/gu;

/** Every number the markdown `text` names a change by, as its prose draws them. */
export function namedChangeNumbers(text: string): ReadonlyArray<string> {
  if (!text.includes("#")) return [];
  return bareChangeNumbers(text.replace(CODE_OR_LINK, " ")).map(({ number }) => number);
}

/** Whether `text` links the change `link` names. */
export function linksChange(
  text: string,
  link: ChangeLink,
  hqAddress: string | undefined,
): boolean {
  return linkedChanges(text, hqAddress).some(
    (linked) => linked.appId === link.appId && linked.number === link.number,
  );
}

/** The newest of a Mate's answers that links the change at the official HQ: the run that made it. */
export function changeRunMessage<M extends { readonly role: string; readonly text: string }>(
  messages: ReadonlyArray<M>,
  change: ChangeLink,
  hqAddress: string,
): M | undefined {
  return messages.findLast(
    (message) => message.role === "assistant" && linksChange(message.text, change, hqAddress),
  );
}
