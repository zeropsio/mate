/**
 * An application's public links as the web shows them: a page's link in its popover in the
 * conversation, and every link on the project's Links page. What each shows and offers, from the
 * account's read of the links (`appLinks`) and the reader's verb rule. Pure.
 */
import {
  linkSubject,
  type AppLinksRead,
  type LinkPressed,
  type LinkVerb,
} from "@t3tools/client-runtime/data";
import { pageLinkOf, type PageLinkMade } from "@t3tools/client-runtime/zerops/publishedPage";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { dayWords } from "@t3tools/shared/dateWords";
import { countWords } from "@t3tools/shared/listWords";
import type { HqArtifact } from "@t3tools/shared/hqArtifacts";

/** Until when a link opens, in words. */
export const linkOpensUntil = (expiresAt: string): string =>
  `Opens until ${dayWords(expiresAt, "dayYear")}`;

/** What anyone who holds a link may do with it, said before one is made. */
export const LINK_OPENS_FOR_ANYONE = "Anyone with the link can open this page, without signing in.";

/** How long a link lives (HQ ends it 90 days after it was made or last updated). */
export const LINK_LIVES = "It stays open for 90 days after it is made or last updated.";

/** What anyone who holds a design's link may do with it, said before one is made. */
export const DESIGN_LINK_OPENS =
  "Anyone with the link can open this design and click through its screens, without signing in.";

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

/** Who made a link, as its row draws them. */
export type LinkMaker =
  | {
      readonly kind: "mate";
      readonly name: string;
      readonly tint: MateTintId;
      readonly shape: MateShapeId | undefined;
    }
  | { readonly kind: "person"; readonly name: string; readonly picture: string | null }
  /** Somebody the reader's lists do not name (yet): a Mate not in them, a person they do not hold. */
  | { readonly kind: "unnamed"; readonly mate: boolean };

/** One link on the project's Links page. */
export interface LinkRowView extends LinkPress {
  readonly id: string;
  /** What its presses are recorded under (`linkSubject`). */
  readonly subject: string;
  readonly title: string;
  readonly url: string;
  readonly until: string;
  readonly maker: LinkMaker;
}

export type LinksPageView =
  | { readonly kind: "reading" }
  | { readonly kind: "failed"; readonly words: string }
  | {
      readonly kind: "known";
      readonly rows: ReadonlyArray<LinkRowView>;
      readonly may: boolean | undefined;
      /** Its last read failed: these are what HQ said before. */
      readonly stale: boolean;
    };

/** Who made a link, by the reader's own lists of Mates and people. */
export interface LinkMakers {
  readonly mate: (
    projectId: string,
  ) =>
    | { readonly name: string; readonly tint: MateTintId; readonly shape: MateShapeId | undefined }
    | undefined;
  readonly person: (
    userId: string,
  ) => { readonly name: string; readonly picture: string | null } | undefined;
}

function makerOf(link: HqArtifact, makers: LinkMakers): LinkMaker {
  if (link.mateProjectId !== null) {
    const mate = makers.mate(link.mateProjectId);
    return mate === undefined ? { kind: "unnamed", mate: true } : { kind: "mate", ...mate };
  }
  const person = link.createdBy === null ? undefined : makers.person(link.createdBy);
  return person === undefined ? { kind: "unnamed", mate: false } : { kind: "person", ...person };
}

/** Every link of the application, newest first, as its Links page lists them. */
export function linksPageView(read: AppLinksRead, makers: LinkMakers): LinksPageView {
  const { links } = read;
  if (links.state === "failed") return { kind: "failed", words: links.words };
  if (links.state === "withheld")
    return { kind: "failed", words: "You can no longer see this project's links." };
  if (links.state !== "known") return { kind: "reading" };
  return {
    kind: "known",
    stale: links.stale,
    may: read.writes,
    rows: links.links.map((link) => {
      const subject = linkSubject(link);
      const action = read.actions[subject];
      return {
        id: link.id,
        subject,
        title: link.title,
        url: link.url,
        until: linkOpensUntil(link.expiresAt),
        maker: makerOf(link, makers),
        // A row stands while its link does: a lost publish is settled; a lost turn-off,
        // update or extension is not, as the row cannot tell.
        ...linkPress(action, (verb) => verb === "publish"),
      };
    }),
  };
}

/** Who made a link, in the words of its row. */
export function linkMakerWords(maker: LinkMaker): string {
  if (maker.kind !== "unnamed") return `Made by ${maker.name}`;
  return maker.mate ? "Made by a Mate" : "Made by a member";
}

/** The project page's Links row: how many links are open. */
export function linksCountWords(count: number): string {
  return count === 0 ? "None" : `${countWords(count, "link")} open`;
}
