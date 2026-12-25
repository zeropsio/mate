/**
 * The files of the page's address, asked for beside the app's start-up script and never after it ran.
 * The build lists them (`pageFilesBuild.logic.ts`): every address's code beyond the start-up script's.
 * It is code alone, the same for everyone.
 */

export interface PageFiles {
  /** Names under `/assets/`, without `.js`. */
  readonly files: ReadonlyArray<string>;
  /** An address with `$` for any one segment and `*` for the rest, and its files; the closest first. */
  readonly pages: ReadonlyArray<readonly [address: string, files: ReadonlyArray<number>]>;
}

declare global {
  interface Window {
    /** Put into the built page ahead of its boot entry; a dev server's page has none. */
    __pageFiles?: PageFiles;
  }
}

const segmentsOf = (address: string) => address.split("/").filter((segment) => segment !== "");

function reaches(address: string, path: ReadonlyArray<string>): boolean {
  const wanted = segmentsOf(address);
  const rest = wanted.at(-1) === "*";
  if (rest ? path.length < wanted.length - 1 : path.length !== wanted.length) return false;
  return wanted.every((segment, at) => segment === "*" || segment === "$" || segment === path[at]);
}

/** The files the address opens with. */
export function filesOfPage({ files, pages }: PageFiles, pathname: string): ReadonlyArray<string> {
  const path = segmentsOf(pathname);
  const page = pages.find(([address]) => reaches(address, path));
  return (page?.[1] ?? []).flatMap((at) => files[at] ?? []);
}

/** One file asked for ahead: a failure is left to the app, which asks again as it opens the page. */
function askAhead(href: string): HTMLLinkElement {
  const link = document.createElement("link");
  link.rel = "modulepreload";
  link.crossOrigin = "";
  link.dataset.ahead = "";
  link.href = href;
  document.head.append(link);
  return link;
}

/**
 * Asks for them once the start-up script has arrived: they come while the browser reads and runs it, and take
 * none of the line it comes on, which would put off the first picture.
 */
export function askPageFiles(): void {
  const startup = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  if (window.__pageFiles === undefined || startup === null) return;
  const files = filesOfPage(window.__pageFiles, window.location.pathname);
  if (files.length === 0) return;
  askAhead(startup.src).addEventListener("load", () => {
    for (const file of files) askAhead(`/assets/${file}.js`);
  });
}
