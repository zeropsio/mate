/**
 * The pages an agent looks at through `zerops_browser`: one screen as the canvas draws it, and the
 * sheet, every screen of a design on one page with its title. Both are `composeScreen`'s page, so
 * what the agent sees is what the person sees.
 */
import {
  composeScreen,
  designPageFiles,
  type ComposeLibrary,
} from "@t3tools/shared/design/compose";
import { designFileKind, UNMEASURED_SCREEN_HEIGHT } from "@t3tools/shared/design/format";
import { rejoinedText } from "@t3tools/shared/design/joinedPath";
import { readScreen } from "@t3tools/shared/design/tree";

import { DESIGN_ROUTE_PREFIX, fileAddress } from "./designFiles.ts";
import type { DesignState } from "./designRead.ts";

/** Where the screen and the sheet load Tailwind's browser build from: the Mate itself. */
export const TAILWIND_PATH = `${DESIGN_ROUTE_PREFIX}tailwind.js`;

/** The width the sheet draws a screen at most; a wider one is scaled down to it. */
const SHEET_COLUMN = 720;

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

/** A design as its pages read it: its files and where they load from. */
export interface DesignPageRead {
  readonly state: DesignState;
  readonly prefix: string;
}

/** A design's page files as compose reads them: its theme, components and code. */
const pageFilesOf = (state: DesignState) =>
  designPageFiles([...state.files.values()].map((file) => [file.file, file.text] as const));

const addressIn =
  ({ state, prefix }: DesignPageRead) =>
  (file: string) => {
    const revision = state.assets.get(file) ?? state.files.get(file)?.revision;
    return revision === undefined ? null : fileAddress(prefix, file, revision);
  };

/** The library a design uses, as compose reads it; null for none, or one that is gone. */
const libraryOf = (library: DesignPageRead | null): ComposeLibrary | null =>
  library === null ? null : { ...pageFilesOf(library.state), assetUrl: addressIn(library) };

const composeIn = (
  design: DesignPageRead,
  library: DesignPageRead | null,
  text: string,
  showTheme: string | null,
  script?: string,
) =>
  composeScreen({
    // A joined shape whose parts a Mate changed with no canvas open draws what they make now:
    // the agent sees the outline its parts give, though the file says it only once a canvas opens.
    text: rejoinedText(text),
    design: pageFilesOf(design.state),
    library: libraryOf(library),
    assetUrl: addressIn(design),
    tailwind: { url: TAILWIND_PATH },
    marked: false,
    showTheme,
    ...(script === undefined ? {} : { script }),
  });

/** One screen's page, or a component's card; null when the design has no such file. */
export const screenPage = (input: {
  readonly state: DesignState;
  readonly prefix: string;
  /** The design it uses as its library, as it stands; null for none or one that is gone. */
  readonly library: DesignPageRead | null;
  readonly screen: string;
  readonly showTheme: string | null;
}): string | null => {
  const file = input.state.files.get(input.screen);
  // A component's file draws as its card, so a component can be looked at beside the app's page.
  const kind = file === undefined ? null : designFileKind(file.file);
  if (file === undefined || (kind !== "screen" && kind !== "part")) return null;
  return composeIn(input, input.library, file.text, input.showTheme).document;
};

/** Each screen tells the sheet how tall it is drawn, from inside its sandboxed frame. */
const TELL_HEIGHT = `(() => {
  const tell = () => parent.postMessage({ designSheetHeight: document.documentElement.scrollHeight, name: window.name }, "*");
  new ResizeObserver(tell).observe(document.documentElement);
  addEventListener("load", tell);
})();`;

const SIZE_FRAMES = `addEventListener("message", (event) => {
  const height = event.data && event.data.designSheetHeight;
  if (typeof height !== "number") return;
  const frame = document.querySelector('iframe[name="' + CSS.escape(String(event.data.name)) + '"]');
  if (!frame || frame.dataset.fixed) return;
  frame.style.height = height + "px";
  frame.parentElement.style.height = height * Number(frame.dataset.scale) + "px";
});`;

/** Every screen of the design on one page, each under its title, scaled to one column's width. */
export const sheetPage = (input: {
  readonly path: string;
  readonly state: DesignState;
  readonly prefix: string;
  readonly library: DesignPageRead | null;
  readonly showTheme: string | null;
}): string => {
  const screens = [...input.state.files.values()]
    .filter((file) => designFileKind(file.file) === "screen")
    .toSorted((a, b) => a.file.localeCompare(b.file));
  const figures = screens.map((file, index) => {
    const { head } = readScreen(file.text);
    const { width, height } = head;
    const scale = Math.min(1, SHEET_COLUMN / width);
    const drawn = composeIn(input, input.library, file.text, input.showTheme, TELL_HEIGHT);
    const shownHeight = height ?? UNMEASURED_SCREEN_HEIGHT;
    return `<figure>
  <figcaption>${escapeHtml(head.title || file.file)} <span>${escapeHtml(file.file)} · ${width}${height === null ? "" : ` × ${height}`}</span></figcaption>
  <div class="screen" style="width:${width * scale}px;height:${shownHeight * scale}px">
    <iframe name="s${index}" sandbox="allow-scripts" data-scale="${scale}"${height === null ? "" : " data-fixed"} style="width:${width}px;height:${shownHeight}px;transform:scale(${scale})" srcdoc="${escapeHtml(drawn.document)}"></iframe>
  </div>
</figure>`;
  });
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${escapeHtml(input.path)}</title>
<style>
  body { margin: 0; padding: 48px; background: #e9e9ec; font: 14px/1.4 system-ui, sans-serif; color: #222; }
  h1 { margin: 0 0 32px; font-size: 18px; font-weight: 600; }
  main { display: flex; flex-wrap: wrap; gap: 48px; align-items: flex-start; }
  figure { margin: 0; }
  figcaption { margin-bottom: 10px; font-weight: 600; }
  figcaption span { margin-left: 8px; font-weight: 400; color: #777; }
  .screen { overflow: hidden; background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / 0.15); }
  iframe { border: 0; display: block; transform-origin: 0 0; background: #fff; }
</style></head>
<body><h1>${escapeHtml(input.path)}</h1>
<main>${figures.length === 0 ? "<p>No screens yet.</p>" : figures.join("\n")}</main>
<script>${SIZE_FRAMES}</script>
</body></html>`;
};
