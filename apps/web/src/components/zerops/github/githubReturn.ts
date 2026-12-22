/**
 * GitHub's way back to this page, as its address carries it: the marker the trip left with — the
 * origin sheet's asked address (`keep-on-github=`), the picker's installations seen before
 * (`connect-seen=`) — and what HQ adds from GitHub's answer (`github=`). It is read once per page
 * load, and the address is cleaned of it, so a reload or a later card never acts on it again.
 * Nothing is stored: the trip's own address is the only copy.
 */
import { SEEN_PARAM } from "./githubConnect.logic";

/** The origin sheet's marker: the asked address, `github.com/owner/name` lowercased. */
export const ORIGIN_PARAM = "keep-on-github";

/** What HQ added from GitHub's answer: installed, asked an owner to approve, or waiting for an OK. */
export type GithubAnswer = "connected" | "requested" | "waiting";

export interface GithubBack {
  readonly seen: string | null;
  readonly origin: string | null;
  readonly github: GithubAnswer | null;
}

const ANSWERS: ReadonlySet<string> = new Set(["connected", "requested", "waiting"]);

/**
 * The return an address carries, and the address without it (`null`: nothing to clean). HQ's
 * `github=` is ours only beside a marker: Settings › Automation reads its own.
 */
export function readGithubReturn(href: string): {
  readonly back: GithubBack;
  readonly cleaned: string | null;
} {
  const url = new URL(href);
  const params = url.searchParams;
  const seen = params.get(SEEN_PARAM);
  const origin = params.get(ORIGIN_PARAM);
  if (seen === null && origin === null)
    return { back: { seen: null, origin: null, github: null }, cleaned: null };
  const github = params.get("github");
  params.delete(SEEN_PARAM);
  params.delete(ORIGIN_PARAM);
  params.delete("github");
  return {
    back: {
      seen,
      origin,
      github: github !== null && ANSWERS.has(github) ? (github as GithubAnswer) : null,
    },
    cleaned: `${url.pathname}${url.search}${url.hash}`,
  };
}

let taken: GithubBack | undefined;

/** This page load's return from GitHub, read from the address on the first call and cleaned from it. */
export function githubReturn(): GithubBack {
  if (taken !== undefined) return taken;
  const { back, cleaned } = readGithubReturn(window.location.href);
  taken = back;
  if (cleaned !== null) window.history.replaceState(window.history.state, "", cleaned);
  return back;
}

let originShown = false;

/**
 * Whether these words name the address this page load's return went to GitHub for, while its sheet
 * has not opened: the row that asks about it opens by itself, and its card draws the sheet.
 */
export function namesOriginReturn(words: string): boolean {
  const { origin } = githubReturn();
  return !originShown && origin !== null && words.toLowerCase().includes(origin);
}

/**
 * Whether the origin sheet of `address` (`originAddress`, lowercased) opens on this page load's
 * return, and what GitHub answered: once, for the first card that asks.
 */
export function takeOriginReturn(address: string): { readonly github: GithubAnswer | null } | null {
  const back = githubReturn();
  if (originShown || back.origin === null || back.origin !== address) return null;
  originShown = true;
  return { github: back.github };
}
