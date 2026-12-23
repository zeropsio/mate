/**
 * An application's public links as the web shows them: a page's link in its popover in the
 * conversation. What it shows and offers, from the account's read of the links (`appLinks`) and the
 * reader's verb rule. Pure.
 */
import type { AppLinksRead, LinkPressed, LinkVerb } from "@t3tools/client-runtime/data";
import { pageLinkOf, type PageLinkMade } from "@t3tools/client-runtime/zerops/publishedPage";
import { dayWords } from "@t3tools/shared/dateWords";

/** Until when a link opens, in words. */
export const linkOpensUntil = (expiresAt: string): string =>
  `Opens until ${dayWords(expiresAt, "dayYear")}`;

/** What anyone who holds a link may do with it, said before one is made. */
export const LINK_OPENS_FOR_ANYONE = "Anyone with the link can open this page, without signing in.";

/** Why a reader who only reads the project is offered no link to make. */
export const LINK_MADE_BY_DEVELOPERS = "People who work on this project can make one.";

/** The press under way on a link, and what the last one said where it did not go as asked. */
interface LinkPress {
  /** The press whose spinner turns: every other press on the link waits. */
  readonly busy: LinkVerb | null;
  readonly alert: string | null;
}

/**
 * Where this account's latest press on a link stands. A lost answer is said only while the links as
 * read again do not say how it ended (`settled`, by the press's verb).
 */
function linkPress(
  pressed: LinkPressed | undefined,
  settled: (verb: LinkVerb) => boolean,
): LinkPress {
  const action = pressed?.action;
  if (pressed === undefined || action === undefined) return { busy: null, alert: null };
  if (action.kind === "working") return { busy: pressed.verb, alert: null };
  if (action.kind === "failed") return { busy: null, alert: action.words };
  if (action.kind === "unresolved")
    return { busy: null, alert: settled(pressed.verb) ? null : action.words };
  return { busy: null, alert: null };
}

/** What a page's link popover shows. */
export type PageLinkView =
  | { readonly kind: "reading" }
  | { readonly kind: "failed"; readonly words: string }
  | ({
      readonly kind: "none";
      /** The reader may make one; `undefined` while that is not read: the press waits. */
      readonly may: boolean | undefined;
    } & LinkPress)
  | ({
      readonly kind: "made";
      readonly id: string;
      readonly url: string;
      readonly until: string;
      /** The page changed since the link was made: Update puts it there. */
      readonly changed: boolean;
      readonly may: boolean | undefined;
    } & LinkPress);

/** The page's link (`pageLinkOf`) and what its popover offers the reader. */
export function pageLinkView(read: AppLinksRead, made: PageLinkMade): PageLinkView {
  const { links } = read;
  if (links.state === "failed") return { kind: "failed", words: links.words };
  if (links.state === "withheld")
    return { kind: "failed", words: "You can no longer see this project's links." };
  if (links.state !== "known") return { kind: "reading" };
  const found = pageLinkOf(links.links, made);
  const action = read.actions[made.source];
  // The page's link found after a lost publish, gone after a lost turn-off, or holding the page
  // after a lost update says how it ended.
  const press = linkPress(action, (verb) =>
    verb === "publish"
      ? found !== null
      : verb === "withdraw"
        ? found === null
        : verb === "update" && found !== null && !found.changed,
  );
  if (found === null) return { kind: "none", may: read.writes, ...press };
  return {
    kind: "made",
    id: found.link.id,
    url: found.link.url,
    until: linkOpensUntil(found.link.expiresAt),
    changed: found.changed,
    may: read.writes,
    ...press,
  };
}
