/**
 * What the composer gets when the person asks for the design and the app to meet: a page drawn as a
 * screen, a screen built as a page, a page fixed to match its screen. Each is a finished ask the
 * person reads and sends; nothing is sent by itself.
 */
import type { LiveScreen } from "@t3tools/shared/design/model";

const readFirst = (guide: string | null) =>
  guide === null ? "" : ` Read ${guide} first if you have not.`;

const pageWords = (page: Pick<LiveScreen, "service" | "path">) =>
  `the ${page.service} page at ${page.path}`;

/** A live page drawn as a new screen of the design, with its components. */
export function drawPageAsk(input: {
  readonly design: string;
  readonly page: Pick<LiveScreen, "service" | "path" | "width">;
  readonly guide: string | null;
}): string {
  return (
    `Draw ${pageWords(input.page)} as a new screen of the design in ${input.design}, ` +
    `${String(input.page.width)} wide, with the design's own components and variables. ` +
    `Look at the page with zerops_browser and at your screen beside it until they match.` +
    readFirst(input.guide)
  );
}

/**
 * A screen (or what is pointed at in it) built as a page of the app. The Mate pairs the page with
 * its screen in `design.json`, so the two stand side by side once its Draft serves it.
 */
export function buildAsk(input: {
  readonly design: string;
  readonly screen: { readonly file: string; readonly title: string; readonly width: number };
  /** Only part of the screen is pointed at: build that part into the page. */
  readonly part: boolean;
  readonly guide: string | null;
}): string {
  const { screen } = input;
  const what = input.part
    ? `the part I point at in the screen ${screen.title}`
    : `the screen ${screen.title}`;
  return [
    `Build ${what} (${input.design}/${screen.file}) as a page of the app.`,
    `Use the app's own components and its variables, not the design's classes copied over.`,
    `When it serves, add it to the live pages in ${input.design}/design.json as`,
    `{"id": "built-${screen.file.replace(/\.html$/u, "")}", "service": "<service>", "path": "<path>", "screen": "${screen.file}", "width": ${String(screen.width)}},`,
    `and link each of the design's components you build as one of the app's in its "links": "parts/<name>.html": {"app": "<its file>"};`,
    `then take a picture of the page with zerops_browser and one of the screen, compare them and fix the differences.${readFirst(input.guide)}`,
  ].join(" ");
}

/** A page brought back to its screen, the differences the person saw named. */
export function fixDifferencesAsk(input: {
  readonly design: string;
  readonly page: Pick<LiveScreen, "service" | "path">;
  readonly screen: { readonly file: string; readonly title: string };
}): string {
  return (
    `The ${input.page.service} page at ${input.page.path} differs from the screen ` +
    `${input.screen.title} (${input.design}/${input.screen.file}). Take a picture of both with ` +
    `zerops_browser, list what differs, and change the page until it matches the screen.`
  );
}

/** An id for a page added by hand, one the design does not use yet. */
export function liveId(taken: ReadonlyArray<string>): string {
  for (let n = 1; ; n += 1) {
    const id = `page-${String(n)}`;
    if (!taken.includes(id)) return id;
  }
}

/** The screens a turn drew drawn again for a phone, each beside its own. */
export function phoneTooAsk(input: { readonly guide: string | null }): string {
  return (
    `Draw each of these screens for a phone too, 390 wide, as <name>-phone.html beside its own, ` +
    `titled with the screen's name and ", phone", with the same components and variables.` +
    readFirst(input.guide)
  );
}
